// Aba "Dicas da semana": contagens regressivas, resumo e fechamento da semana (automáticos)
// e o mini-blog com as dicas postadas pelo admin. Usado em app.html (e o md() também no admin).
(function () {
const dois = n => String(n).padStart(2, "0");
const bolas = ds => ds.map(d => `<span class="bola p">${dois(d)}</span>`).join("");
const CATS = { virada: "Mega da Virada", estrategia: "Estratégia", fechamento: "Fechamento", resumo: "Resumo da semana", aviso: "Aviso" };
const HORA = 3600e3, DIA = 24 * HORA;

// Markdown simples e seguro: ## título, - lista, 1. lista, **negrito**, [texto](#aba ou https://...)
function inline(t) {
  return t
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((#[a-z-]+|https:\/\/[^\s)]+)\)/g, (_, txt, url) =>
      url.startsWith("#") ? `<a href="${url}" data-ir="${url.slice(1)}">${txt}</a>` : `<a href="${url}" target="_blank" rel="noopener">${txt}</a>`);
}
function md(txt) {
  const out = []; let lista = null, par = [];
  const fechaPar = () => { if (par.length) { out.push(`<p>${inline(par.join(" "))}</p>`); par = []; } };
  const fechaLista = () => { if (lista) { out.push(`</${lista}>`); lista = null; } };
  for (const bruta of esc(txt).split(/\r?\n/)) {
    const l = bruta.trim();
    let m;
    if (!l) { fechaPar(); fechaLista(); }
    else if ((m = l.match(/^#{2,3}\s+(.*)/))) { fechaPar(); fechaLista(); out.push(`<h3>${inline(m[1])}</h3>`); }
    else if ((m = l.match(/^[-*]\s+(.*)/)) || (m = l.match(/^\d+[.)]\s+(.*)/))) {
      fechaPar();
      const tipo = /^\d/.test(l) ? "ol" : "ul";
      if (lista !== tipo) { fechaLista(); out.push(`<${tipo}>`); lista = tipo; }
      out.push(`<li>${inline(m[1])}</li>`);
    } else { fechaLista(); par.push(l); }
  }
  fechaPar(); fechaLista();
  return out.join("");
}

// "24/11/2026" -> data do sorteio às 21h de Brasília
const dataSorteio = (txt, hora = "21:00") => {
  const m = String(txt || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T${hora}:00-03:00`) : null;
};
const quandoBR = d => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function falta(ms) {
  if (ms <= 0) return "É agora!";
  const d = Math.floor(ms / DIA), h = Math.floor(ms % DIA / HORA), mi = Math.floor(ms % HORA / 6e4);
  return d ? `${d}d ${dois(h)}h ${dois(mi)}min` : `${h}h ${dois(mi)}min`;
}
// Segunda-feira 00h (Brasília) da semana atual
function inicioSemana(agora = new Date()) {
  const b = new Date(agora.getTime() - 3 * HORA);
  const volta = (b.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - volta) + 3 * HORA);
}

// 12 dezenas da semana: 6 que mais saíram nos últimos 50 concursos + 6 mais atrasadas, contando só
// os sorteios até domingo, para o jogo ficar o mesmo a semana toda.
function fechamentoDaSemana(hist) {
  const seg = inicioSemana();
  let base = hist.filter(s => { const d = dataSorteio(s.data); return d && d < seg; });
  if (base.length < 20) base = hist;
  const f = Array(61).fill(0);
  base.slice(0, 50).forEach(s => s.dezenas.forEach(d => f[d]++));
  const nums = Array.from({ length: 60 }, (_, i) => i + 1);
  const quentes = [...nums].sort((a, b) => f[b] - f[a] || a - b).slice(0, 6);
  const atraso = n => { const i = base.findIndex(s => s.dezenas.includes(n)); return i < 0 ? base.length : i; };
  const frias = nums.filter(n => !quentes.includes(n)).sort((a, b) => atraso(b) - atraso(a) || a - b).slice(0, 6);
  return { seg, quentes: quentes.sort((a, b) => a - b), frias: frias.sort((a, b) => a - b), base: base.length };
}

let timer = null, contagens = [], posts = [], filtro = "";

function desenharContagens() {
  const el = document.getElementById("dcContagens");
  const agora = Date.now();
  const vivos = contagens.filter(c => c.quando.getTime() > agora - 6 * HORA).sort((a, b) => a.quando - b.quando);
  el.closest(".card").hidden = !vivos.length;
  el.innerHTML = vivos.map(c => `<div class="cont${c.destaque ? " destaque" : ""}">
    <span class="cont-t">${esc(c.titulo)}</span>
    <b>${falta(c.quando.getTime() - agora)}</b>
    <small>${esc(quandoBR(c.quando))}</small>
    ${c.descricao ? `<p>${esc(c.descricao)}</p>` : ""}</div>`).join("");
}

function desenharResumo(hist, extras) {
  const el = document.getElementById("dcResumo");
  const ex = Object.fromEntries((extras || []).map(r => [r.concurso, r]));
  const corte = Date.now() - 7 * DIA;
  let semana = hist.filter(s => { const d = dataSorteio(s.data); return d && d.getTime() >= corte; });
  const semSorteio = !semana.length;
  if (semSorteio) semana = hist.slice(0, 1);
  if (!semana.length) { el.innerHTML = '<p class="m">Os resultados ainda não foram carregados.</p>'; return; }
  const cont = Array(61).fill(0);
  semana.forEach(s => s.dezenas.forEach(d => cont[d]++));
  const repetidas = cont.map((v, n) => [n, v]).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const ult = ex[hist[0].concurso] || {};
  const premio = (r, faixa) => (r?.ganhadores || []).find(g => Number(g.faixa) === faixa);
  const linha = s => {
    const r = ex[s.concurso], sena = premio(r, 1), quina = premio(r, 2), quadra = premio(r, 3);
    let info = "";
    if (sena) info = sena.ganhadores ? `<b class="ok">${sena.ganhadores} ganhador${sena.ganhadores > 1 ? "es" : ""} da sena, ${brl(sena.premio)} cada</b>` : '<b class="acum">Acumulou</b>';
    else if (r?.acumulou === true) info = '<b class="acum">Acumulou</b>';
    const menores = [quina && `quina: ${quina.ganhadores.toLocaleString("pt-BR")} × ${brl(quina.premio)}`, quadra && `quadra: ${quadra.ganhadores.toLocaleString("pt-BR")} × ${brl(quadra.premio)}`].filter(Boolean).join(" · ");
    return `<div class="jogo"><b><span>Concurso ${s.concurso} · ${esc(s.data)}</span>${info ? `<small>${info}</small>` : ""}</b>${bolas([...s.dezenas].sort((a, b) => a - b))}${menores ? `<small style="width:100%">${menores}</small>` : ""}</div>`;
  };
  const kpis = [
    [semana.length, semSorteio ? "último concurso (sem sorteios nos últimos 7 dias)" : "sorteios nos últimos 7 dias"],
    repetidas.length ? [`<span class="row" style="gap:4px">${bolas(repetidas.slice(0, 4).map(([n]) => n))}</span>`, repetidas.length > 1 ? "dezenas que repetiram na semana" : "dezena que repetiu na semana"] : ["nenhuma", "dezena repetida na semana"],
    ult.proximo_estimado ? [brl(ult.proximo_estimado), `estimativa do próximo concurso${ult.proximo_data ? " (" + esc(ult.proximo_data) + ")" : ""}`] : null,
    ult.acumulado_virada ? [brl(ult.acumulado_virada), "já guardado para a Mega da Virada"] : null,
  ].filter(Boolean);
  el.innerHTML = `<div class="kpis mini">${kpis.map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("")}</div>
    <div class="jogos">${semana.map(linha).join("")}</div>`;
}

function desenharFechamento(hist, usarFechamento) {
  const el = document.getElementById("dcFech");
  if (hist.length < 10) { el.innerHTML = '<p class="m">Precisa de mais resultados carregados para montar o fechamento da semana.</p>'; return; }
  const fx = fechamentoDaSemana(hist), nums = [...fx.quentes, ...fx.frias].sort((a, b) => a - b);
  el.innerHTML = `<p class="desc">Semana de ${fx.seg.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Mistura as 6 dezenas que mais saíram nos últimos 50 concursos com as 6 mais atrasadas. É só um jeito organizado de escolher as 12; nenhuma das duas listas tem mais chance de sair.</p>
    <div class="fx"><div><span class="m">Mais saíram</span><div class="row">${bolas(fx.quentes)}</div></div><div><span class="m">Mais atrasadas</span><div class="row">${bolas(fx.frias)}</div></div></div>
    <p class="m" style="margin:12px 0">No Fechamento, a opção de 19 jogos (quadra garantida se 5 das 6 sorteadas estiverem entre as 12) custa R$ 114,00, ou R$ 11,40 por pessoa num bolão de 10.</p>
    <div class="row"><button id="dcUsarFech">Montar os jogos no Fechamento</button><button id="dcCopiarFech" class="sec">Copiar as 12 dezenas</button><span id="dcFechMsg" class="m"></span></div>`;
  document.getElementById("dcUsarFech").onclick = () => usarFechamento(nums);
  document.getElementById("dcCopiarFech").onclick = async () => {
    const msg = document.getElementById("dcFechMsg");
    try { await navigator.clipboard.writeText(nums.map(dois).join(" ")); msg.textContent = "Dezenas copiadas."; } catch (e) { msg.textContent = nums.map(dois).join(" "); }
  };
}

function cartaoPost(p, aberto) {
  const novo = Date.now() - new Date(p.publicado_em).getTime() < 7 * DIA;
  return `<article class="post${p.fixado ? " fixo" : ""}">
    <div class="post-meta"><span class="cat ${esc(p.categoria)}">${esc(CATS[p.categoria] || p.categoria)}</span>${p.gratis ? '<span class="cat gratis">Grátis</span>' : ""}${novo ? '<span class="cat novo">Novo</span>' : ""}<span class="m">${new Date(p.publicado_em).toLocaleDateString("pt-BR")}</span></div>
    <h3>${esc(p.titulo)}</h3>
    ${p.resumo ? `<p class="post-resumo">${esc(p.resumo)}</p>` : ""}
    <details${aberto ? " open" : ""}><summary>Ler a dica</summary><div class="post-corpo">${md(p.corpo)}</div></details>
  </article>`;
}
function desenharFeed() {
  const lista = posts.filter(p => !filtro || p.categoria === filtro);
  const cats = [...new Set(posts.map(p => p.categoria))];
  document.getElementById("dcFiltros").innerHTML = cats.length > 1 ? [["", "Todas"], ...cats.map(c => [c, CATS[c] || c])]
    .map(([c, t]) => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === filtro}">${esc(t)}</button>`).join("") : "";
  document.getElementById("dcFeed").innerHTML = lista.length ? lista.map((p, i) => cartaoPost(p, i === 0 && !filtro)).join("") : '<p class="m">Nenhuma dica publicada ainda. Volte em breve.</p>';
}

async function iniciar({ ativo, hist = [], irPara, usarFechamento }) {
  const aba = document.getElementById("aba-dicas");
  aba.onclick = e => {
    const a = e.target.closest("[data-ir]"); if (a) { e.preventDefault(); irPara(a.dataset.ir); return; }
    const c = e.target.closest("[data-cat]"); if (c) { filtro = c.dataset.cat; desenharFeed(); }
  };
  for (const id of ["dcResumoCard", "dcFechCard"]) document.getElementById(id).hidden = !ativo;
  document.getElementById("dcAssine").hidden = ativo;

  const [cRes, pRes, xRes, vRes] = await Promise.all([
    sb.from("contagens").select("titulo,descricao,quando").order("quando"),
    sb.from("dicas").select("id,titulo,categoria,resumo,corpo,gratis,fixado,publicado_em").order("fixado", { ascending: false }).order("publicado_em", { ascending: false }).limit(60),
    ativo ? sb.from("resultados").select("concurso,ganhadores,acumulou,proximo_estimado,proximo_data,acumulado_virada").order("concurso", { ascending: false }).limit(12) : Promise.resolve({ data: [] }),
    ativo ? Promise.resolve({ data: [] }) : sb.rpc("dicas_vitrine"),
  ]);

  contagens = (cRes.data || []).map(c => ({ ...c, quando: new Date(c.quando), destaque: /virada/i.test(c.titulo) && !/dia|venda/i.test(c.titulo) }));
  // Próximo sorteio regular, pela data que a Caixa informa no último resultado
  const ult = (xRes.data || [])[0];
  const prox = ult && dataSorteio(ult.proximo_data);
  if (prox && !contagens.some(c => Math.abs(c.quando - prox) < 12 * HORA))
    contagens.push({ titulo: "Próximo sorteio da Mega-Sena", descricao: `Concurso ${ult.concurso + 1}${ult.proximo_estimado ? ", prêmio estimado em " + brl(ult.proximo_estimado) : ""}.`, quando: prox });
  desenharContagens();
  clearInterval(timer); timer = setInterval(desenharContagens, 30e3);

  posts = pRes.data || [];
  if (pRes.error) document.getElementById("dcFeed").innerHTML = '<p class="m">As dicas estarão disponíveis em breve.</p>';
  else desenharFeed();

  if (ativo) {
    desenharResumo(hist, xRes.error ? [] : xRes.data);
    desenharFechamento(hist, usarFechamento);
  } else {
    const v = vRes.data || [];
    document.getElementById("dcVitrine").innerHTML = v.length
      ? `<p class="m" style="margin:0 0 8px">Já publicadas para assinantes:</p><ul class="trancadas">${v.map(x => `<li><span aria-hidden="true">🔒</span> ${esc(x.titulo)} <small class="m">· ${esc(CATS[x.categoria] || x.categoria)}</small></li>`).join("")}</ul>` : "";
  }
}

window.Dicas = { iniciar, md, CATS, fechamentoDaSemana };
})();
