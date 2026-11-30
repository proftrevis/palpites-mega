// DESATIVADA: o site agora vende só planos de pagamento único (mp-pix e mp-checkout).
// Fica no repositório como referência; quem já tinha assinatura segue sendo atualizado pelo mp-webhook.
// Cria a assinatura mensal no Mercado Pago para o usuário logado e devolve o link de pagamento.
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
  return json({ erro: "A assinatura mensal foi substituída pelos planos de 3 meses e anual." }, 410);

  const { data: cfg } = await admin.from("config").select("chave,valor");
  const valor = (k: string, padrao: string) => Number(cfg?.find((c) => c.chave === k)?.valor || padrao);
  const { data: perfil } = await admin.from("perfis").select("compartilhou_em").eq("id", user.id).maybeSingle();
  const preco = perfil?.compartilhou_em ? valor("preco_compartilhado", "12.90") : valor("preco_mensal", "19.90");
  const voltar = Deno.env.get("SITE_URL") ?? "https://example.com";

  const r = await fetch("https://api.mercadopago.com/preapproval", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      reason: "Palpites Mega-Sena: assinatura mensal",
      external_reference: user.id,
      payer_email: user.email,
      back_url: `${voltar}/app.html#assinatura`,
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: preco, currency_id: "BRL" },
      status: "pending",
    }),
  });
  const mp = await r.json();
  if (!r.ok || !mp?.init_point) {
    console.error("mp-assinar recusado", r.status, JSON.stringify(mp));
    return json({ erro: "Mercado Pago recusou", detalhe: mp?.message ?? mp }, 502);
  }
  // Guarda o id da assinatura, mas não marca "pendente" só por ter clicado: quem desiste no meio
  // continuaria vendo "Aguardando confirmação". O status muda quando o webhook confirmar.
  await admin.from("assinaturas").update({ mp_preapproval_id: mp.id, atualizado_em: new Date().toISOString() })
    .eq("user_id", user.id).neq("status", "ativa");
  return json({ link: mp.init_point });
});
