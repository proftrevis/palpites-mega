// Pagamento avulso pelo Checkout Pro do Mercado Pago: cartão de crédito/débito, Pix ou saldo,
// sem exigir conta no Mercado Pago e sem exigir que o e-mail seja o mesmo do site.
// Pagamento único, sem renovação: plano de 3 meses ou anual (corpo {"plano":"anual"}). A confirmação chega pelo mp-webhook.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ erro: "faça login" }, 401);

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
  const voltar = Deno.env.get("SITE_URL") ?? "https://palpitesmega.com.br";

  const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ id: "acesso", title: `Palpites Mega: ${nomePlano} (${dias} dias)`, quantity: 1, unit_price: preco, currency_id: "BRL" }],
      external_reference: user.id,
      metadata: { origem: "checkout", user_id: user.id, plano },
      notification_url: `${url}/functions/v1/mp-webhook`,
      back_urls: { success: `${voltar}/app.html#assinatura`, pending: `${voltar}/app.html#assinatura`, failure: `${voltar}/app.html#assinatura` },
      auto_return: "approved",
      statement_descriptor: "PALPITESMEGA",
    }),
  });
  const mp = await r.json();
  if (!r.ok || !mp?.init_point) {
    console.error("mp-checkout recusado", r.status, JSON.stringify(mp));
    return json({ erro: "Mercado Pago recusou", detalhe: mp?.message ?? mp }, 502);
  }
  return json({ link: mp.init_point });
});
