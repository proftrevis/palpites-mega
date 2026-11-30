// Funções compartilhadas pelas páginas
window.sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
window.configurado = !CONFIG.SUPABASE_ANON_KEY.includes("COLE_AQUI_A_CHAVE");
window.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.brl = v => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
window.dataBR = d => d ? new Date(d).toLocaleDateString("pt-BR") : "—";
window.lerConfig = async () => {
  const { data } = await sb.from("config").select("chave,valor");
  return Object.fromEntries((data || []).map(c => [c.chave, c.valor]));
};
window.sessao = async () => (await sb.auth.getSession()).data.session;
// Planos de pagamento único (sem renovação automática). O desconto de compartilhamento vale no plano de 3 meses.
window.planos = (cfg, comp = false) => {
  const cheio = Number(cfg.preco_trimestral || 19.9), anual = Number(cfg.preco_anual || 59.9);
  const tri = comp ? Number(cfg.preco_compartilhado || cheio) : cheio;
  const diasTri = Number(cfg.dias_trimestral || 90), diasAno = Number(cfg.dias_anual || 365);
  const porMes = (v, dias) => v / Math.max(1, Math.round(dias / 30));
  return {
    trimestral: { nome: "3 meses", preco: tri, cheio, dias: diasTri, mes: porMes(tri, diasTri) },
    anual: { nome: "1 ano", preco: anual, dias: diasAno, mes: porMes(anual, diasAno),
      economia: Math.max(0, Math.round((1 - anual / (cheio * diasAno / diasTri)) * 100)) },
  };
};
