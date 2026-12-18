/* =====================================================
   carregamento.js — ABERTURA MAIS RÁPIDA (v25, pedidos nº 121 e 122)

   Foco: a primeira abertura do ano corrente.
   • E0  última cópia guardada neste aparelho: o horário aparece na
         hora, e os dados novos chegam por trás ("atualizando…")
   • E1  todas as planilhas do ano são pedidas AO MESMO TEMPO
         (antes eram uma de cada vez) e cada uma é baixada uma vez só
         (a planilha da modalidade era baixada duas vezes)
   • E2  o horário da semana é desenhado assim que a planilha da
         modalidade chega; relatórios, laboratórios e listas são
         montados logo depois, sem segurar a tela (js/base.js)
   • DESIGNACAO, MATRIZ e área restrita só quando alguém abrir
   • aviso discreto de progresso (lido pelo leitor de tela)
   • tempo de cada etapa medido (SAGA_TEMPOS; aparece no Diagnóstico)

   Só mexe em leituras de planilha do Google (export CSV).
   Nada de estudante passa por aqui; a cópia fica só neste aparelho.
===================================================== */

const SAGA_CARGA = {
    mem: new Map(),          // url → { texto, quando, rede: Promise|null }
    servidosDoCache: new Map(), // url → texto entregue da cópia guardada
    forcarRede: false,       // "Atualizar" pede tudo de novo ao Google
    pendentes: 0, prontos: 0,
    VALIDADE_MS: 5 * 60 * 1000,
    CACHE: "saga-dados-v1"
};
const SAGA_TEMPOS = { inicio: performance.now() };
function saga_marcar(nome) {
    if (SAGA_TEMPOS[nome] == null) SAGA_TEMPOS[nome] = Math.round(performance.now() - SAGA_TEMPOS.inicio);
}

(function instalarCarregamento() {
    const fetchOriginal = window.fetch.bind(window);
    const ehPlanilha = url => /docs\.google\.com\/spreadsheets\/.+(export\?|gviz\/tq\?).*(format=csv|out:csv)/.test(url);
    const temCache = () => typeof caches !== "undefined" && window.isSecureContext;

    async function lerCache(url) {
        if (!temCache()) return null;
        try { const r = await (await caches.open(SAGA_CARGA.CACHE)).match(url); return r ? await r.text() : null; }
        catch (e) { return null; }
    }
    async function gravarCache(url, texto) {
        if (!temCache()) return;
        try { await (await caches.open(SAGA_CARGA.CACHE)).put(url, new Response(texto, { headers: { "content-type": "text/csv", "x-saga-quando": String(Date.now()) } })); }
        catch (e) { /* cota cheia ou navegador sem suporte: segue sem cópia */ }
    }
    const pareceErro = t => /^\s*<(!doctype|html)/i.test(t || "");

    function baixar(url, init) {
        SAGA_CARGA.pendentes++; saga_progresso();
        // v26: planilha que não responde em 30 s não segura o aviso de carga (usa a cópia guardada, se houver)
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const limite = ctrl ? setTimeout(() => ctrl.abort(), 30000) : 0;
        const p = fetchOriginal(url, ctrl ? { ...(init || {}), signal: ctrl.signal } : init).then(async res => {
            const texto = await res.text();
            if (res.ok && !pareceErro(texto)) gravarCache(url, texto);
            return { texto, status: res.status, ok: res.ok };
        }).finally(() => { clearTimeout(limite); SAGA_CARGA.prontos++; saga_progresso(); });
        return p;
    }

    window.fetch = async function (recurso, init) {
        const url = typeof recurso === "string" ? recurso : recurso?.url;
        if (!url || !ehPlanilha(url) || (init && init.method && init.method !== "GET")) return fetchOriginal(recurso, init);
        // v27.7 (item J): a conferência de alterações (30 s / 1 min) vai sempre à rede, sem a cópia de 5 min
        if (init && init.__monitor) return fetchOriginal(recurso, { cache: "no-store" });

        const agora = Date.now();
        let item = SAGA_CARGA.mem.get(url);
        const valido = item && !SAGA_CARGA.forcarRede && (item.rede || agora - item.quando < SAGA_CARGA.VALIDADE_MS);
        if (!valido) {
            const promessa = baixar(url, init);
            item = { quando: agora, rede: promessa, promessa, texto: null };
            SAGA_CARGA.mem.set(url, item);
            item.rede.then(r => { item.texto = r; item.rede = null; }, () => { SAGA_CARGA.mem.delete(url); });
        }
        if (item.texto) return new Response(item.texto.texto, { status: item.texto.status });

        // E0: primeira abertura com cópia guardada → entrega a cópia e deixa a rede chegando por trás
        if (!SAGA_CARGA.forcarRede && !SAGA_CARGA.jaAbriu) {
            const guardado = await lerCache(url);
            if (guardado != null && item.rede) {
                SAGA_CARGA.servidosDoCache.set(url, guardado);
                return new Response(guardado, { status: 200 });
            }
        }
        try {
            const r = await item.promessa;
            return new Response(r.texto, { status: r.status });
        } catch (e) {
            // sem internet: usa a cópia guardada, se houver
            const guardado = await lerCache(url);
            if (guardado != null) { saga_avisoCarga("Sem conexão: mostrando a última cópia guardada neste aparelho.", true); return new Response(guardado, { status: 200 }); }
            throw e;
        }
    };

    // pede de uma vez todas as planilhas que a abertura usa
    window.saga_preaquecer = function () {
        if (typeof SHEETS === "undefined") return;
        // v26 (item AE): todas as planilhas do ano (qualquer modalidade)
        const usar = Object.keys(SHEETS);
        usar.forEach(k => {
            const s = SHEETS[k];
            if (s) window.fetch(`https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}`).catch(() => {});
        });
    };
})();

/* ---------- aviso discreto ---------- */
function saga_avisoCarga(texto, ficar) {
    let el = document.getElementById("cargaStatus");
    if (!el) {
        el = document.createElement("div");
        el.id = "cargaStatus";
        el.className = "carga-status";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
    }
    clearTimeout(el.__t);
    if (!texto) { el.classList.remove("visivel"); el.textContent = ""; return; }
    el.textContent = texto;
    el.classList.add("visivel");
    if (!ficar) el.__t = setTimeout(() => el.classList.remove("visivel"), 3500);
}
function saga_progresso() {
    const { pendentes, prontos } = SAGA_CARGA;
    if (!SAGA_CARGA.mostrarProgresso) return;
    if (prontos < pendentes) saga_avisoCarga(`Carregando dados (${prontos} de ${pendentes})…`, true);
    else {
        // v26: o aviso ficava parado em "10 de 11" porque a última planilha a chegar não o apagava
        const el = document.getElementById("cargaStatus");
        if (el && /^Carregando dados/.test(el.textContent)) saga_avisoCarga("");
    }
}

/* ---------- depois de abrir com a cópia: confere a rede e atualiza em silêncio ---------- */
async function saga_conferirAtualizacao() {
    if (!SAGA_CARGA.servidosDoCache.size) return;
    saga_avisoCarga("Atualizando com os dados mais recentes…", true);
    const mudou = [];
    await Promise.all([...SAGA_CARGA.servidosDoCache.entries()].map(async ([url, antigo]) => {
        const item = SAGA_CARGA.mem.get(url);
        try {
            const r = item?.promessa ? await item.promessa : item?.texto;
            if (r && r.ok && r.texto !== antigo) mudou.push(url);
        } catch (e) { /* sem rede: fica a cópia */ }
    }));
    SAGA_CARGA.servidosDoCache.clear();
    if (!mudou.length) { saga_avisoCarga("Horário em dia.", false); return; }
    // guarda o que a pessoa estava vendo e refaz com os dados novos
    const $ = id => document.getElementById(id);
    const estado = { semana: $("selectSemana")?.value, busca: $("searchProf")?.value, aba: document.querySelector(".tab-content.active")?.id };
    try {
        await init();
        if (estado.semana && $("selectSemana")?.querySelector(`option[value="${CSS.escape(estado.semana)}"]`)) { $("selectSemana").value = estado.semana; }
        if (estado.busca) $("searchProf").value = estado.busca;
        if (typeof renderizarTabela === "function") renderizarTabela();
        if (estado.busca && typeof filtrarProfessor === "function") filtrarProfessor();
        saga_avisoCarga("Horário atualizado.", false);
    } catch (e) { console.warn("Atualização em segundo plano:", e); saga_avisoCarga("", false); }
}

/* ---------- ligações com o resto do sistema ---------- */
document.addEventListener("DOMContentLoaded", () => {
    // monta SHEETS do ano → já pede todas as planilhas ao mesmo tempo
    const origSheets = window.montarSheetsDoAno;
    if (typeof origSheets === "function") {
        window.montarSheetsDoAno = function (...a) { const r = origSheets.apply(this, a); window.saga_preaquecer(); return r; };
    }
    const origRender = window.renderizarTabela;
    if (typeof origRender === "function") {
        window.renderizarTabela = function (...a) { const r = origRender.apply(this, a); saga_marcar("horarioNaTela"); return r; };
    }
    // "Atualizar" e troca de ano pedem tudo de novo ao Google
    ["atualizarTudo", "trocarAno"].forEach(n => {
        const f = window[n];
        if (typeof f === "function") window[n] = async function (...a) {
            SAGA_CARGA.forcarRede = n === "atualizarTudo";
            try { return await f.apply(this, a); } finally { SAGA_CARGA.forcarRede = false; }
        };
    });
    const origInit = window.init;
    if (typeof origInit === "function") {
        window.init = async function (...a) {
            const primeira = !SAGA_CARGA.jaAbriu;
            SAGA_CARGA.mostrarProgresso = primeira && !SAGA_CARGA.servidosDoCache.size;
            try { return await origInit.apply(this, a); }
            finally {
                SAGA_CARGA.mostrarProgresso = false;
                if (primeira) {
                    SAGA_CARGA.jaAbriu = true;
                    saga_marcar("aberturaCompleta");
                    console.info("SAGA — tempos de abertura (ms):", SAGA_TEMPOS);
                    if (SAGA_CARGA.servidosDoCache.size) setTimeout(saga_conferirAtualizacao, 50);
                    else saga_avisoCarga("", false);
                }
            }
        };
    }
});
