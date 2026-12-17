/* =====================================================
   instalar.js — v26 (item W, pedidos nº 173–174)
   Botão "Instalar" na barra de cima:
   • Android e computador (Chrome, Edge): usa a instalação do
     próprio navegador (ícone na tela inicial / área de trabalho);
   • iPhone e iPad: mostra o passo a passo do Safari;
   • some quando o SAGA já está instalado ou aberto como aplicativo.
   ===================================================== */
(function () {
    const btn = () => document.getElementById("btnInstalar");
    const instalado = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const ehIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    let pedido = null;

    function mostrar(sim) { const b = btn(); if (b) b.hidden = !sim || instalado(); }

    window.addEventListener("beforeinstallprompt", e => {
        e.preventDefault();          // o SAGA mostra o próprio botão
        pedido = e;
        mostrar(true);
    });
    window.addEventListener("appinstalled", () => { pedido = null; mostrar(false); window.avisarLeitor?.("SAGA instalado."); });

    document.addEventListener("DOMContentLoaded", () => {
        const b = btn();
        if (!b) return;
        if (ehIOS() && !instalado()) mostrar(true);
        b.addEventListener("click", async () => {
            if (pedido) {
                pedido.prompt();
                const r = await pedido.userChoice.catch(() => null);
                if (r && r.outcome === "accepted") mostrar(false);
                pedido = null;
                return;
            }
            const d = document.getElementById("dialogoInstalar");
            if (d && typeof d.showModal === "function") d.showModal();
        });
        document.querySelector("[data-instalar='fechar']")?.addEventListener("click", () => document.getElementById("dialogoInstalar")?.close());
    });
})();
