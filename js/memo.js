/* =====================================================
   memo.js — RELATÓRIOS MAIS LEVES (v25.1, pedido nº 165)

   Os relatórios (ranking, RAD, professor, aulas diárias…) passam
   milhares de vezes pelas mesmas funções com os mesmos textos:
   normalizar nomes, separar disciplina e professor, ver se é aula.
   Aqui cada resultado é guardado na primeira vez e reaproveitado.
   O cálculo é exatamente o mesmo; só não é refeito.
   A memória é limpa sempre que os dados do ano são montados de novo.
   Carregado por último (depois de todos os outros scripts).
===================================================== */
(function memorizar() {
    const caches = [];
    const LIMITE = 200000;
    function memo(nome, chave) {
        const f = window[nome];
        if (typeof f !== "function" || f.__memo) return;
        const cache = new Map();
        caches.push(cache);
        const g = function (...a) {
            const k = chave(a);
            if (k === null) return f.apply(this, a);
            if (cache.has(k)) return cache.get(k);
            const r = f.apply(this, a);
            if (cache.size > LIMITE) cache.clear();
            cache.set(k, r);
            return r;
        };
        g.__memo = true;
        window[nome] = g;
    }
    const s1 = a => (a.length <= 1 && (typeof a[0] === "string" || a[0] == null)) ? String(a[0] ?? "") : null;
    // funções puras de texto (o resultado só depende do texto recebido)
    ["normalizarTexto", "normalizarProfessor", "obterProfessorRelatorio", "obterDisciplinaRelatorio",
        "extrairDisciplinaRelatorio", "ehAulaValida", "obterNomeCompletoProfessor", "ch_prof"].forEach(n => memo(n, s1));
    memo("classificarTipoRelatorio", a => typeof a[0] === "string" || a[0] == null ? `${a[0] ?? ""}|${a[1] ?? ""}|${a[2] ? `${a[2].data}|${a[2].modalidade}` : ""}` : null);

    const limpar = () => caches.forEach(c => c.clear());
    window.saga_limparMemo = limpar;
    // dados novos (troca de ano, atualizar, designação, regras): começa do zero
    ["montarBaseGeral", "regras_carregar", "carregarDesignacao", "init"].forEach(n => {
        const f = window[n];
        if (typeof f !== "function") return;
        window[n] = function (...a) {
            limpar();
            const r = f.apply(this, a);
            if (r && typeof r.then === "function") return r.then(v => { limpar(); return v; });
            return r;
        };
    });
})();
