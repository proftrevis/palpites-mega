// Busca os resultados da Mega-Sena e guarda na tabela 'resultados'.
// Roda agendada (cron) ou chamada pelo painel admin. Usa a chave de serviço do próprio Supabase.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CAIXA = "https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/";
const ALT = "https://loteriascaixa-api.herokuapp.com/api/megasena";
const H = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36", Accept: "application/json" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info" };

type R = { concurso: number; data: string; dezenas: number[]; [extra: string]: unknown };
const num = (v: unknown) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
// Prêmios e ganhadores (Caixa: listaRateioPremio; API alternativa: premiacoes). Usados no resumo da semana.
const premios = (d: any) => {
  const l = d.listaRateioPremio ?? d.premiacoes;
  if (!Array.isArray(l) || !l.length) return null;
  return l.map((p: any) => ({
    faixa: Number(p.faixa),
    acertos: String(p.descricaoFaixa ?? p.descricao ?? ""),
    ganhadores: Number(p.numeroDeGanhadores ?? p.ganhadores ?? 0),
    premio: num(p.valorPremio) ?? 0,
  }));
};
const conv = (d: any): R => ({
  concurso: Number(d.numero ?? d.concurso),
  data: d.dataApuracao ?? d.data ?? "",
  dezenas: (d.listaDezenas ?? d.dezenas).map(Number),
  ganhadores: premios(d),
  acumulou: typeof (d.acumulado ?? d.acumulou) === "boolean" ? (d.acumulado ?? d.acumulou) : null,
  proximo_estimado: num(d.valorEstimadoProximoConcurso),
  proximo_data: d.dataProximoConcurso ?? null,
  acumulado_virada: num(d.valorAcumuladoConcursoEspecial),
});
// Sem a migração das dicas (colunas novas), grava só o básico.
const basico = ({ concurso, data, dezenas }: R) => ({ concurso, data, dezenas });
const get = async (u: string) => { const r = await fetch(u, { headers: H }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const quantos = Math.min(3000, Number(new URL(req.url).searchParams.get("quantos") ?? 300));
  const { data: ult } = await sb.from("resultados").select("concurso").order("concurso", { ascending: false }).limit(1);
  const temAte = ult?.[0]?.concurso ?? 0;
  let novos: R[] = [];
  const viaAlt = async () => {
    const todos: R[] = (await get(ALT)).map(conv);
    const maior = Math.max(...todos.map((t) => t.concurso));
    // regrava também os últimos 10 já salvos, para completar prêmios e ganhadores
    return todos.filter((t) => t.concurso > temAte - 10 && t.concurso > maior - quantos);
  };
  const viaCaixa = async (limite: number) => {
    const ultimo = conv(await get(CAIXA));
    const desde = Math.max(temAte + 1, ultimo.concurso - Math.min(quantos, limite) + 1);
    const lista: number[] = [];
    for (let c = desde; c < ultimo.concurso; c++) lista.push(c);
    const out: R[] = [];
    for (let i = 0; i < lista.length; i += 8) out.push(...(await Promise.all(lista.slice(i, i + 8).map((c) => get(CAIXA + c).then(conv)))));
    // o último concurso é regravado mesmo se já existir: a Caixa às vezes publica o rateio depois do sorteio
    if (ultimo.concurso >= temAte) out.push(ultimo);
    return out;
  };
  // Carga inicial grande: a API alternativa entrega tudo de uma vez. No dia a dia: Caixa.
  const grande = temAte === 0 && quantos > 200;
  try { novos = grande ? await viaAlt() : await viaCaixa(400); }
  catch (_e) { novos = grande ? await viaCaixa(400) : await viaAlt(); }
  if (novos.length) {
    let { error } = await sb.from("resultados").upsert(novos);
    if (error && /column/i.test(error.message)) ({ error } = await sb.from("resultados").upsert(novos.map(basico)));
    if (error) return new Response(JSON.stringify({ erro: error.message }), { status: 500, headers: cors });
  }
  return new Response(JSON.stringify({ inseridos: novos.filter((n) => n.concurso > temAte).length }), { headers: { ...cors, "Content-Type": "application/json" } });
});
