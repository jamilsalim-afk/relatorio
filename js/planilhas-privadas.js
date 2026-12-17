/* =====================================================
   planilhas-privadas.js — item G

   Com PLANILHAS_PRIVADAS = true (config.js), toda leitura de
   planilha do Google (export CSV) passa pelo Apps Script:
     site → Apps Script (conta do DAPE) → planilha fechada
   O resto do sistema continua pedindo os mesmos endereços;
   este arquivo só troca o caminho por baixo. Por isso ele é
   carregado logo depois do config.js, antes de todos.

   O script responde só as planilhas cadastradas na planilha
   mestra. Designação, matriz e similares exigem login.
===================================================== */
(function () {
    if (typeof PLANILHAS_PRIVADAS === "undefined" || !PLANILHAS_PRIVADAS) return;
    const apiOk = () => typeof API_AREA_RESTRITA === "string" && /^https:\/\/script\.google\.com\//.test(API_AREA_RESTRITA);

    const original = window.fetch.bind(window);
    const RE = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)\/(?:export|gviz)[^#]*?gid=(\d+)/;

    function token() {
        try { return JSON.parse(sessionStorage.getItem("saga-sessao") || "null")?.token || ""; }
        catch (e) { return ""; }
    }

    window.fetch = async function (recurso, opcoes) {
        const url = typeof recurso === "string" ? recurso : recurso?.url;
        const m = url && RE.exec(url);
        if (!m || !apiOk()) return original(recurso, opcoes);   // sem script configurado: lê direto

        // até 2 tentativas (o script pode estar ocupado num pico de acessos)
        for (let tentativa = 0; tentativa < 2; tentativa++) {
            try {
                const r = await original(API_AREA_RESTRITA, {
                    method: "POST",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify({ acao: "csv", id: m[1], gid: m[2], token: token() }),
                    redirect: "follow",
                    cache: "no-store"
                });
                const j = await r.json();
                if (j && j.ok) {
                    try { localStorage.setItem(`saga-csv-${m[1]}-${m[2]}`, j.csv); } catch (e) {}
                    return new Response(j.csv, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8" } });
                }
                if (j && j.restrito) return new Response("", { status: 403 });
                if (j && j.ocupado && tentativa === 0) { await new Promise(res => setTimeout(res, 1200 + Math.random() * 1500)); continue; }
                return new Response("", { status: 503 });
            } catch (e) {
                if (tentativa === 0) { await new Promise(res => setTimeout(res, 1500)); continue; }
                // sem internet: última cópia guardada no aparelho
                const guardada = localStorage.getItem(`saga-csv-${m[1]}-${m[2]}`);
                if (guardada !== null) return new Response(guardada, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8" } });
                throw e;
            }
        }
        return new Response("", { status: 503 });
    };
})();
