/* =====================================================
   offline.js — aviso de "sem internet" e registro do sw.js
   (item D). O horário continua aparecendo com a última
   cópia guardada no aparelho.
===================================================== */
(function () {
    const CHAVE = "saga-ultima-atualizacao";

    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
        navigator.serviceWorker.register("sw.js").catch(e => console.warn("Sem modo offline:", e));
    }

    function quando() {
        const t = Number(localStorage.getItem(CHAVE) || 0);
        if (!t) return "";
        const d = new Date(t);
        return ` salvo em ${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    }

    function faixa() {
        let el = document.getElementById("avisoOffline");
        if (!el) {
            el = document.createElement("div");
            el.id = "avisoOffline";
            el.className = "aviso-offline";
            el.setAttribute("role", "status");
            el.hidden = true;
            document.body.prepend(el);
        }
        return el;
    }

    function atualizarFaixa() {
        const el = faixa();
        if (navigator.onLine) { el.hidden = true; return; }
        el.textContent = `Sem internet — mostrando o horário${quando() || " guardado no aparelho"}. Ele se atualiza sozinho quando a conexão voltar.`;
        el.hidden = false;
    }

    window.addEventListener("online", () => { atualizarFaixa(); window.verificarAlteracoesAgora?.(); });
    window.addEventListener("offline", atualizarFaixa);

    // marca a hora da última carga completa com internet
    const origInit = window.init;
    if (typeof origInit === "function") {
        window.init = async function (...a) {
            const r = await origInit.apply(this, a);
            if (navigator.onLine) { try { localStorage.setItem(CHAVE, String(Date.now())); } catch (e) {} }
            atualizarFaixa();
            return r;
        };
    }
    document.addEventListener("DOMContentLoaded", atualizarFaixa);
})();
