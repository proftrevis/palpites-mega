// Recebe os avisos do Mercado Pago: pagamentos únicos (Pix e Checkout) e as assinaturas mensais antigas,
// que continuam valendo para quem já assinou até a pessoa cancelar.
// Publicar com: supabase functions deploy mp-webhook --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const MP = "https://api.mercadopago.com";
const tok = () => ({ Authorization: `Bearer ${Deno.env.get("MP_ACCESS_TOKEN")}` });

async function assinaturaValida(req: Request, dataId: string): Promise<boolean> {
  const segredo = Deno.env.get("MP_WEBHOOK_SECRET");
  if (!segredo) return true; // sem segredo configurado, aceita (configure para produção!)
  const sig = req.headers.get("x-signature") ?? "", rid = req.headers.get("x-request-id") ?? "";
  const partes = Object.fromEntries(sig.split(",").map((p) => p.trim().split("=")));
  const manifesto = `id:${dataId.toLowerCase()};request-id:${rid};ts:${partes.ts};`;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(manifesto)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === partes.v1;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  let corpo: any = {};
  try { corpo = await req.json(); } catch { /* alguns avisos vêm só na URL */ }
  const tipo = corpo.type ?? u.searchParams.get("type") ?? u.searchParams.get("topic");
  const dataId = String(corpo?.data?.id ?? u.searchParams.get("data.id") ?? u.searchParams.get("id") ?? "");
  if (!dataId) return new Response("sem id", { status: 200 });
  const valida = await assinaturaValida(req, dataId);

  // Pix avulso: a fonte da verdade é a consulta ao Mercado Pago com o nosso token.
  if (tipo === "payment") {
    const pg = await (await fetch(`${MP}/v1/payments/${dataId}`, { headers: tok() })).json();
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if (pg.status === "approved" && pg.metadata?.origem === "checkout" && pg.external_reference) {
      // Pagamento avulso do Checkout Pro (mp-checkout): registra o pedido e libera os dias, uma vez só.
      await sb.from("pedidos_pix").upsert(
        {
          user_id: pg.external_reference, valor: pg.transaction_amount, mp_payment_id: String(pg.id),
          plano: pg.metadata?.plano === "anual" ? "anual" : "trimestral",
          observacao: `Checkout Mercado Pago (${pg.payment_method_id}), ${pg.metadata?.plano === "anual" ? "anual" : "3 meses"}`,
        },
        { onConflict: "mp_payment_id", ignoreDuplicates: true },
      );
      await sb.rpc("pix_confirmado", { pagamento: String(pg.id) });
    } else if (pg.status === "approved" && pg.payment_method_id === "pix") {
      await sb.rpc("pix_confirmado", { pagamento: String(pg.id) });
    }
    return new Response("ok", { status: 200 });
  }
  if (!valida) return new Response("assinatura inválida", { status: 401 });

  let preId = dataId;
  if (tipo === "subscription_authorized_payment") {
    const pg = await (await fetch(`${MP}/authorized_payments/${dataId}`, { headers: tok() })).json();
    preId = pg.preapproval_id;
  } else if (tipo !== "subscription_preapproval" && tipo !== "preapproval") {
    return new Response("ignorado", { status: 200 });
  }
  const pre = await (await fetch(`${MP}/preapproval/${preId}`, { headers: tok() })).json();
  const userId = pre.external_reference;
  if (!userId) return new Response("sem usuário", { status: 200 });

  const mapa: Record<string, string> = { authorized: "ativa", pending: "pendente", paused: "cancelada", cancelled: "cancelada" };
  const status = mapa[pre.status] ?? "pendente";
  const prox = pre.next_payment_date ? new Date(pre.next_payment_date) : null;
  if (prox) prox.setDate(prox.getDate() + 3); // 3 dias de tolerância
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const upd: Record<string, unknown> = { status, metodo: "mercadopago", mp_preapproval_id: pre.id, atualizado_em: new Date().toISOString() };
  if (status === "ativa" && prox) upd.expira_em = prox.toISOString();
  await sb.from("assinaturas").update(upd).eq("user_id", userId).neq("status", "bloqueada");
  return new Response("ok", { status: 200 });
});
