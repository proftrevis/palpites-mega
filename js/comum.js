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
