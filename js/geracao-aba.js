/* =====================================================
   geracao-aba.js — item AS (nº 290)
   ABA PRÓPRIA "GERAÇÃO DE HORÁRIO" (só o DAPE)

   • Sai de Relatórios e vem para cá: demandas dos professores,
     particularidades das turmas (e matriz), conferência e gerar matriz.
   • As telas continuam as mesmas: a caixa de resultados (#resumoCH)
     é trazida para esta aba enquanto ela está aberta e volta para
     Relatórios quando Relatórios é aberto.
   • A aba só aparece para quem entrou com perfil DAPE.
   ===================================================== */
(function () {
    const ETAPAS = {
        demandas:   { gerar: () => window.gerarTelaDemandas?.(),    pdf: () => window.exportarDemandasPDF?.() },
        turmasDape: { gerar: () => window.gerarTelaTurmasDape?.(),  pdf: () => window.exportarTurmaPDF?.() },
        geracao:    { gerar: () => window.gerarTelaConferencia?.(), pdf: () => window.exportarConferenciaPDF?.() },
        gerador:    { gerar: () => window.gerarTelaGerador?.(),     pdf: () => window.exportarGeradorPDF?.() },
        // nº 322 (item AR, Fase 3): matriz → abas semanais, com recuperação e exame
        semanas:    { gerar: () => window.gerarTelaSemanas?.(),     pdf: () => window.gs_csvRecex?.() }
    };
    let marcador = null;   // lugar original da caixa em Relatórios
    let pendente = null;

    function caixa() { return document.getElementById("resumoCH"); }
    function trazerCaixa() {
        const c = caixa(), alvo = document.getElementById("geracaoCaixa");
        if (!c || !alvo || alvo.contains(c)) return;
        if (!marcador) { marcador = document.createComment("lugar do resumoCH"); c.parentNode.insertBefore(marcador, c); }
        c.innerHTML = ""; alvo.appendChild(c);
    }
    function devolverCaixa() {
        const c = caixa();
        if (!c || !marcador || !document.getElementById("geracaoCaixa")?.contains(c)) return;
        c.innerHTML = ""; c.style.display = "none";
        marcador.parentNode.insertBefore(c, marcador);
    }

    function ehDape() { return typeof cob_ehDape === "function" && cob_ehDape(); }
    function ajustarAba() {
        const b = document.getElementById("aba-geracao");
        if (b) b.hidden = !(document.body.classList.contains("logado") && ehDape());
    }

    window.ger_abrirEtapa = function () {
        if (!ehDape()) { const c = document.getElementById("geracaoCaixa"); if (c) c.innerHTML = `<p class="ch-aviso">A geração de horário é exclusiva do DAPE.</p>`; return; }
        // um pedido direto cancela a carga automática de quando a aba foi aberta (não carrega duas vezes)
        if (pendente) { clearTimeout(pendente); pendente = null; }
        trazerCaixa();
        // caixa nova a cada etapa: se a etapa anterior ainda estiver carregando, ela
        // escreve na caixa velha (já fora da tela) e não por cima da nova
        const velha = caixa();
        if (velha) { const nova = velha.cloneNode(false); nova.innerHTML = ""; velha.replaceWith(nova); velha.removeAttribute("id"); }
        const v = document.getElementById("selectEtapaGeracao")?.value || "demandas";
        const c = caixa(); if (c) c.style.display = "block";
        ETAPAS[v]?.gerar();
    };
    window.ger_baixarPdf = function () {
        const v = document.getElementById("selectEtapaGeracao")?.value || "demandas";
        ETAPAS[v]?.pdf();
    };

    // troca de aba: entra → monta a etapa; sai para Relatórios → devolve a caixa
    const original = window.abrirAba;
    if (typeof original === "function" && !original.__geracao) {
        const nova = function (id, botao) {
            if (id !== "geracao") devolverCaixa();
            const r = original.call(this, id, botao);
            if (id === "geracao") { if (pendente) clearTimeout(pendente); pendente = setTimeout(() => { pendente = null; window.ger_abrirEtapa(); }, 0); }
            return r;
        };
        Object.assign(nova, original); nova.__geracao = true;
        window.abrirAba = nova;
    }

    // a aba aparece só para o DAPE (depois do login/sair)
    const nav = window.atualizarNavegacaoRestrita;
    window.atualizarNavegacaoRestrita = function (l) { const r = nav?.call(this, l); ajustarAba(); return r; };
    document.addEventListener("click", ajustarAba, true);
    ajustarAba();
})();
