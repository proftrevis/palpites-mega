// Gera um Pix (QR Code) no Mercado Pago para o usuário logado, ou confere um Pix já gerado (?id=...).
// Corpo opcional {"plano":"anual"}; sem plano, é o de 3 meses.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const MP = "https://api.mercadopago.com";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const tok = () => ({ Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}` });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ erro: "faça login" }, 401);

  // Conferir um Pix já gerado (caso o aviso do Mercado Pago demore)
  const conferir = new URL(req.url).searchParams.get("id");
  if (conferir) {
    const { data: ped } = await admin.from("pedidos_pix").select("status").eq("mp_payment_id", conferir).eq("user_id", user.id).maybeSingle();
    if (!ped) return json({ erro: "Pix não encontrado" }, 404);
    if (ped.status === "aguardando") {
      const pg = await (await fetch(`${MP}/v1/payments/${conferir}`, { headers: tok() })).json();
      if (pg.status === "approved") await admin.rpc("pix_confirmado", { pagamento: conferir });
      return json({ status: pg.status === "approved" ? "aprovado" : "aguardando" });
    }
    return json({ status: ped.status });
  }

  const { data: cfg } = await admin.from("config").select("chave,valor");
  const valor = (k: string, padrao: string) => Number(cfg?.find((c) => c.chave === k)?.valor || padrao);
  const { data: perfil } = await admin.from("perfis").select("compartilhou_em").eq("id", user.id).maybeSingle();
  let pedido: { plano?: string } = {};
  try { pedido = await req.json(); } catch { /* sem corpo: plano de 3 meses */ }
  const plano = pedido?.plano === "anual" ? "anual" : "trimestral";
  const preco = plano === "anual" ? valor("preco_anual", "59.90")
    : perfil?.compartilhou_em ? valor("preco_compartilhado", "12.90") : valor("preco_trimestral", "19.90");
  const dias = plano === "anual" ? valor("dias_anual", "365") : valor("dias_trimestral", "90");
  const nomePlano = plano === "anual" ? "acesso anual" : "3 meses de acesso";

  const r = await fetch(`${MP}/v1/payments`, {
    method: "POST",
    headers: { ...tok(), "Content-Type": "application/json", "X-Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      transaction_amount: preco,
      description: `Palpites Mega: ${nomePlano} (${dias} dias)`,
      payment_method_id: "pix",
      payer: { email: user.email },
      external_reference: user.id,
      notification_url: `${url}/functions/v1/mp-webhook`,
      date_of_expiration: new Date(Date.now() + 60 * 60 * 1000).toISOString().replace("Z", "-00:00"),
    }),
  });
  const pg = await r.json();
  const qr = pg?.point_of_interaction?.transaction_data;
  if (!r.ok || !qr?.qr_code) return json({ erro: "Mercado Pago recusou", detalhe: pg?.message ?? pg }, 502);
  await admin.from("pedidos_pix").insert({ user_id: user.id, valor: preco, observacao: `Pix automático (Mercado Pago), ${nomePlano}`, mp_payment_id: String(pg.id), plano });
  return json({ id: String(pg.id), valor: preco, plano, dias, copia_cola: qr.qr_code, qr_base64: qr.qr_code_base64 });
});
