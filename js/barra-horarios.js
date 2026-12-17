/* =====================================================
   barra-horarios.js — BARRA COMPACTA DA ABA HORÁRIOS
   (v24, pedidos nº 103 a 105)

   • Integrado / Superior em botões (a lista #selectModalidade
     continua por trás: o resto do sistema lê dela)
   • semana com setas ‹ › (anterior / próxima)
   • no celular, a busca abre pelo botão "Buscar"
   • atalho "Abrir Libras" no painel de Acessibilidade
===================================================== */
(function barraHorarios() {
    const $ = id => document.getElementById(id);

    function sincronizarModalidade() {
        const v = $("selectModalidade")?.value || "";
        document.querySelectorAll(".seg-modalidade [data-mod]").forEach(b =>
            b.setAttribute("aria-pressed", String(b.dataset.mod === v)));
    }

    function iniciar() {
        // modalidade
        // v26 (item AE): os botões são montados das modalidades do ano → evento no grupo
        document.querySelector(".seg-modalidade")?.addEventListener("click", e => {
            const b = e.target.closest("[data-mod]");
            const sel = $("selectModalidade");
            if (!b || !sel || sel.value === b.dataset.mod) return;
            sel.value = b.dataset.mod;
            sincronizarModalidade();
            if (typeof trocarModalidade === "function") trocarModalidade();
            else sel.dispatchEvent(new Event("change"));
        });
        const sel = $("selectModalidade");
        if (sel) {
            sel.addEventListener("change", sincronizarModalidade);
            // outras partes do sistema trocam o valor por código: confere de tempos em tempos
            let ultimo = sel.value;
            setInterval(() => { if (sel.value !== ultimo) { ultimo = sel.value; sincronizarModalidade(); } }, 700);
        }
        sincronizarModalidade();

        // semana anterior / próxima
        const mover = passo => {
            const s = $("selectSemana");
            if (!s || !s.options.length) return;
            const i = Math.min(s.options.length - 1, Math.max(0, s.selectedIndex + passo));
            if (i === s.selectedIndex) return;
            s.selectedIndex = i;
            if (typeof trocarSemana === "function") trocarSemana(); else s.dispatchEvent(new Event("change"));
            window.avisarLeitor?.(s.options[i].textContent);
        };
        $("semanaAnterior")?.addEventListener("click", () => mover(-1));
        $("semanaProxima")?.addEventListener("click", () => mover(1));

        // busca no celular
        const botao = $("abrirBusca"), barra = $("barraHorarios");
        botao?.addEventListener("click", () => {
            const aberta = !barra.classList.contains("busca-aberta");
            barra.classList.toggle("busca-aberta", aberta);
            botao.setAttribute("aria-expanded", String(aberta));
            if (aberta) setTimeout(() => $("searchProf")?.focus(), 30);
        });
        // se já houver texto buscado, a busca fica aberta
        if ($("searchProf")?.value) { barra?.classList.add("busca-aberta"); botao?.setAttribute("aria-expanded", "true"); }

        // atalho para abrir o VLibras
        $("abrirLibras")?.addEventListener("click", () => {
            const vw = document.querySelector("[vw-access-button]");
            if (vw) { vw.click(); return; }
            alert("O tradutor de Libras (VLibras) ainda está carregando ou está sem internet. Tente de novo em alguns segundos.");
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();
