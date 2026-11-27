// Desconto por compartilhamento: quem divulga o site paga o preço com desconto.
// Não há como confirmar a postagem nas redes; vale o clique em compartilhar.
const SITE = "https://proftrevis.github.io/palpites-mega/";
const TEXTO = "Conheci o Lucky, o coelho dos palpites da Mega-Sena: palpites, fechamentos e conferidor num só lugar.";
const ARTE = "img/compartilhar.jpg";

window.jaCompartilhou = () => localStorage.getItem("compartilhou") === "1";

async function registrarCompartilhamento() {
  localStorage.setItem("compartilhou", "1");
  const s = await sessao();
  if (s) await sb.from("perfis").update({ compartilhou_em: new Date().toISOString() }).eq("id", s.user.id).is("compartilhou_em", null);
  document.dispatchEvent(new Event("compartilhou"));
}
window.registrarCompartilhamento = registrarCompartilhamento;

// Usuário que compartilhou antes de criar a conta: grava no perfil assim que entra.
window.sincronizarCompartilhamento = async (perfil) => {
  if (perfil?.compartilhou_em) { localStorage.setItem("compartilhou", "1"); return true; }
  if (jaCompartilhou()) { await registrarCompartilhamento(); return true; }
  return false;
};

window.montarCompartilhar = (el) => {
  const t = encodeURIComponent(TEXTO + " " + SITE), u = encodeURIComponent(SITE);
  const redes = [
    ["WhatsApp", `https://wa.me/?text=${t}`, "wa"],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`, "fb"],
    ["X", `https://twitter.com/intent/tweet?text=${t}`, "x"],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${encodeURIComponent(TEXTO)}`, "tg"],
  ];
  el.innerHTML = `<div class="redes">
    ${navigator.share ? `<button type="button" class="rede ig" data-nativo>Instagram e outros</button>` : ""}
    ${redes.map(([n, h, c]) => `<a class="rede ${c}" href="${h}" target="_blank" rel="noopener">${n}</a>`).join("")}
    <a class="rede arte" href="${ARTE}" download="lucky-palpites-mega.jpg">Baixar a arte</a>
  </div>`;
  el.querySelectorAll("a.rede").forEach(a => a.addEventListener("click", registrarCompartilhamento));
  const nat = el.querySelector("[data-nativo]");
  if (nat) nat.onclick = async () => {
    try {
      const blob = await fetch(ARTE).then(r => r.blob());
      const arq = new File([blob], "lucky-palpites-mega.jpg", { type: blob.type });
      const dados = { title: "Palpites Mega", text: TEXTO, url: SITE };
      await navigator.share(navigator.canShare?.({ files: [arq] }) ? { ...dados, files: [arq] } : dados);
      registrarCompartilhamento();
    } catch (e) { if (e.name !== "AbortError") registrarCompartilhamento(); }
  };
};
