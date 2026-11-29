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

// ---------- Feed vertical (estilo rede social): vídeos com som e legenda, e posts de texto
let urls = {}, somLigado = false, obs = null, vitrine = [];
const icone = { som: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
  mudo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.6 3 2.7-2.7-1.3-1.3-2.7 2.7-2.7-2.7-1.3 1.3 2.7 2.7-2.7 2.7 1.3 1.3 2.7-2.7 2.7 2.7 1.3-1.3z"/></svg>',
  ler: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v2H4zm0 6h16v2H4zm0 6h10v2H4z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' };

function metaPost(p) {
  const novo = Date.now() - new Date(p.publicado_em).getTime() < 7 * DIA;
  return `<div class="post-meta"><span class="cat ${esc(p.categoria)}">${esc(CATS[p.categoria] || p.categoria)}</span>${p.gratis ? '<span class="cat gratis">Grátis</span>' : ""}${novo ? '<span class="cat novo">Novo</span>' : ""}<span class="data">${new Date(p.publicado_em).toLocaleDateString("pt-BR")}</span></div>`;
}
function reel(p) {
  const v = p.video && urls[p.video], capa = p.capa && urls[p.capa];
  const folha = `<div class="reel-folha" hidden><div class="folha-in"><button type="button" class="folha-x" data-fechar aria-label="Fechar">×</button><h3>${esc(p.titulo)}</h3><div class="post-corpo">${md(p.corpo)}</div></div></div>`;
  if (v) return `<article class="reel video" data-id="${p.id}">
    <video playsinline loop muted preload="none" data-src="${esc(v)}"${capa ? ` poster="${esc(capa)}"` : ""} aria-label="${esc(p.titulo)}"></video>
    <span class="reel-play" aria-hidden="true">${icone.play}</span>
    <div class="reel-acoes"><button type="button" class="redondo" data-som aria-label="Ligar o som">${somLigado ? icone.som : icone.mudo}</button><button type="button" class="redondo" data-ler aria-label="Ler o texto da dica">${icone.ler}</button></div>
    <div class="reel-info"><button type="button" class="ative-som" data-som${somLigado ? " hidden" : ""}>Toque para ouvir a locução</button>${metaPost(p)}<h3>${esc(p.titulo)}</h3></div>
    <div class="reel-barra"><i></i></div>${folha}</article>`;
  return `<article class="reel texto ${esc(p.categoria)}" data-id="${p.id}">
    <div class="reel-texto">${metaPost(p)}<h3>${esc(p.titulo)}</h3>${p.resumo ? `<p>${esc(p.resumo)}</p>` : ""}<button type="button" class="claro" data-ler>Ler a dica</button></div>${folha}</article>`;
}
function reelTrancado(x) {
  return `<article class="reel trancado"><div class="reel-texto"><span class="cadeado" aria-hidden="true">🔒</span>
    <div class="post-meta"><span class="cat ${esc(x.categoria)}">${esc(CATS[x.categoria] || x.categoria)}</span><span class="cat">Assinantes</span></div>
    <h3>${esc(x.titulo)}</h3><p>Dica exclusiva para assinantes. Toda semana entram vídeos e dicas novas.</p>
    <button type="button" class="destaque" data-ir="assinatura">Assinar e liberar</button></div></article>`;
}
function desenharFeed() {
  // Vídeos primeiro (como numa rede social), depois os posts de texto
  const lista = posts.filter(p => !filtro || p.categoria === filtro)
    .sort((a, b) => !!(b.video && urls[b.video]) - !!(a.video && urls[a.video]) || b.fixado - a.fixado || new Date(b.publicado_em) - new Date(a.publicado_em));
  const cats = [...new Set(posts.map(p => p.categoria))];
  document.getElementById("dcFiltros").innerHTML = cats.length > 1 ? [["", "Todas"], ...cats.map(c => [c, CATS[c] || c])]
    .map(([c, t]) => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === filtro}">${esc(t)}</button>`).join("") : "";
  const feed = document.getElementById("dcFeed");
  const trancados = filtro ? vitrine.filter(x => x.categoria === filtro) : vitrine;
  feed.innerHTML = lista.length || trancados.length ? lista.map(reel).join("") + trancados.map(reelTrancado).join("") : '<p class="m vazio">Nenhuma dica publicada ainda. Volte em breve.</p>';
  feed.scrollTop = 0;
  observar();
}
// Toca o vídeo que está na tela e pausa os outros
function observar() {
  obs?.disconnect();
  obs = new IntersectionObserver(es => es.forEach(e => {
    const vd = e.target.querySelector("video"); if (!vd) return;
    if (e.isIntersecting && e.intersectionRatio >= .5) {
      if (!vd.src) vd.src = vd.dataset.src;
      vd.muted = !somLigado;
      vd.play().then(() => e.target.classList.remove("pausado")).catch(() => e.target.classList.add("pausado"));
    } else if (!vd.paused) vd.pause();
  }), { threshold: [0, .5] });
  document.querySelectorAll("#dcFeed .reel.video").forEach(r => {
    const vd = r.querySelector("video"), barra = r.querySelector(".reel-barra i");
    vd.ontimeupdate = () => { barra.style.width = (vd.currentTime / (vd.duration || 1) * 100) + "%"; };
    obs.observe(r);
  });
}
function cliqueFeed(e) {
  const r = e.target.closest(".reel"); if (!r) return false;
  const vd = r.querySelector("video");
  if (e.target.closest("[data-fechar]") || e.target.classList.contains("reel-folha")) { r.querySelector(".reel-folha").hidden = true; if (vd) vd.play().catch(() => {}); return true; }
  if (e.target.closest(".folha-in")) return false;
  if (e.target.closest("[data-ler]")) { r.querySelector(".reel-folha").hidden = false; if (vd) vd.pause(); return true; }
  if (e.target.closest("[data-som]")) {
    somLigado = !somLigado;
    document.querySelectorAll("#dcFeed .redondo[data-som]").forEach(b => { b.innerHTML = somLigado ? icone.som : icone.mudo; b.setAttribute("aria-label", somLigado ? "Desligar o som" : "Ligar o som"); });
    document.querySelectorAll("#dcFeed video").forEach(v => v.muted = !somLigado);
    document.querySelectorAll("#dcFeed .ative-som").forEach(b => b.hidden = somLigado);
    if (vd && vd.paused) vd.play().catch(() => {});
    return true;
  }
  if (vd && !e.target.closest("button,a")) {
    if (vd.paused) { if (!vd.src) vd.src = vd.dataset.src; vd.play().then(() => r.classList.remove("pausado")).catch(() => {}); }
    else { vd.pause(); r.classList.add("pausado"); }
    return true;
  }
  return false;
}
async function assinarUrls(lista) {
  const caminhos = [...new Set(lista.flatMap(p => [p.video, p.capa]).filter(Boolean))];
  if (!caminhos.length) return;
  const { data } = await sb.storage.from("videos").createSignedUrls(caminhos, 6 * 3600);
  (data || []).forEach(x => { if (x.signedUrl && !x.error) urls[x.path] = x.signedUrl; });
}
function pausarTudo() { document.querySelectorAll("#dcFeed video").forEach(v => v.pause()); }

async function iniciar({ ativo, hist = [], irPara, usarFechamento }) {
  const aba = document.getElementById("aba-dicas");
  aba.onclick = e => {
    const a = e.target.closest("[data-ir]"); if (a) { e.preventDefault(); irPara(a.dataset.ir); return; }
    const c = e.target.closest("[data-cat]"); if (c) { filtro = c.dataset.cat; desenharFeed(); return; }
    cliqueFeed(e);
  };
  for (const id of ["dcResumoCard", "dcFechCard"]) document.getElementById(id).hidden = !ativo;
  document.getElementById("dcAssine").hidden = ativo;

  const [cRes, pRes, xRes, vRes] = await Promise.all([
    sb.from("contagens").select("titulo,descricao,quando").order("quando"),
    sb.from("dicas").select("*").order("fixado", { ascending: false }).order("publicado_em", { ascending: false }).limit(60),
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
  vitrine = ativo ? [] : (vRes.data || []);
  await assinarUrls(posts);
  if (pRes.error) document.getElementById("dcFeed").innerHTML = '<p class="m">As dicas estarão disponíveis em breve.</p>';
  else desenharFeed();

  if (ativo) {
    desenharResumo(hist, xRes.error ? [] : xRes.data);
    desenharFechamento(hist, usarFechamento);
  }
}

window.Dicas = { iniciar, md, CATS, fechamentoDaSemana, pausarTudo };
})();
