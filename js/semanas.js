/* =====================================================
   semanas.js — v26 (itens X e AF, pedidos nº 175, 194 a 196)

   • Uma função só monta as listas de semanas, mas cada aba tem
     a SUA lista e a SUA escolha (nada é copiado de outra aba):
       Horário       → modalidade aberta
       Turma         → modalidade da turma escolhida
       Professor     → modalidades em que o professor dá aula
       Laboratórios  → todas as modalidades
   • Ao entrar numa aba, ela abre na semana atual.
   • Semana sem nenhuma aula (férias, recesso, antes do início):
       "NÃO HÁ DADOS A SEREM EXIBIDOS, SEMANA NÃO LETIVA"
     As semanas anteriores continuam na lista para consulta.
   • (v27.6, item AI) sem botão "Semana atual": a semana atual fica
     marcada como "(atual)" na lista.
   ===================================================== */

const SEM_ABAS = {
    horarios:     { sel: "selectSemana",            tabela: "tabelaHorario",     pdf: "#horarios .btn-pdf" },
    turmas:       { sel: "selectSemanaTurma",       tabela: "tabelaTurma",       pdf: "#turmas .btn-pdf" },
    professores:  { sel: "selectSemanaProfessor",   tabela: "tabelaProfessor",   pdf: "#professores .btn-pdf" },
    laboratorios: { sel: "selectSemanaLaboratorio", tabela: "tabelaLaboratorio", pdf: "#laboratorios .btn-pdf" }
};

// segunda-feira (dd/mm/aaaa) da semana de uma data dd/mm/aaaa
function sem_segunda(dataBR) {
    const p = String(dataBR || "").trim().split("/");
    if (p.length !== 3) return null;
    const dt = new Date(+p[2], +p[1] - 1, +p[0]);
    if (isNaN(dt)) return null;
    const ajuste = dt.getDay() === 0 ? 1 : 1 - dt.getDay();   // domingo → semana seguinte (mesma regra de getSemanaAtual)
    dt.setDate(dt.getDate() + ajuste);
    return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
}

function sem_valor(s) { const [d, m, a] = s.split("/"); return +a * 10000 + +m * 100 + +d; }
function sem_ordenar(lista) { return [...new Set(lista)].filter(Boolean).sort((a, b) => sem_valor(a) - sem_valor(b)); }

function sem_ehAula(valor) {
    if (typeof ehAulaValida === "function") return ehAulaValida(valor);
    return / - /.test(String(valor || ""));
}

// semanas que existem nos dados e semanas que têm aula, por modalidade
let SEM_INDICE = null;
function sem_indice() {
    if (SEM_INDICE) return SEM_INDICE;
    const todas = {}, letivas = {};
    (typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).forEach(r => {
        const s = sem_segunda(r.data); if (!s) return;
        const m = r.modalidade || "";
        (todas[m] = todas[m] || new Set()).add(s);
        if (sem_ehAula(r.valor)) (letivas[m] = letivas[m] || new Set()).add(s);
    });
    return (SEM_INDICE = { todas, letivas });
}
function sem_limpar() { SEM_INDICE = null; }

function sem_modalidades() { return Object.keys(sem_indice().todas); }

function sem_dasModalidades(mods, qual) {
    const idx = sem_indice()[qual || "todas"];
    const out = new Set();
    (mods && mods.length ? mods : Object.keys(idx)).forEach(m => (idx[m] || []).forEach(s => out.add(s)));
    return out;
}

function sem_letiva(semana, mods) { return sem_dasModalidades(mods, "letivas").has(semana); }

// primeira semana com aula depois de "semana"
function sem_proximaLetiva(semana, mods) {
    const v = sem_valor(semana);
    return sem_ordenar([...sem_dasModalidades(mods, "letivas")]).find(s => sem_valor(s) > v) || null;
}

/* Preenche a lista de semanas de UMA aba.
   manter: tenta manter a semana já escolhida nesta aba (troca de turma, de
   laboratório, de modalidade); senão abre na semana atual. A semana atual
   entra sempre na lista, mesmo sem aula (aparece a mensagem). */
function sem_preencher(selId, semanas, mods, manter, letivasProprias) {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const anterior = manter ? sel.value : "";
    const atual = getSemanaAtual();
    const ano = typeof anoSelecionado !== "undefined" ? String(anoSelecionado) : "";
    const lista = sem_ordenar([...semanas]);
    // a semana atual só entra se é do ano aberto (ou se a lista está vazia)
    if (!lista.includes(atual) && (!ano || atual.endsWith(ano) || !lista.length)) lista.push(atual);
    const ordenada = sem_ordenar(lista);
    const letivas = letivasProprias || sem_dasModalidades(mods, "letivas");
    sel.innerHTML = ordenada.map(s => {
        const rotulo = `Semana de ${s}` + (s === atual ? " (atual)" : "") + (letivas.size && !letivas.has(s) ? " · sem aulas" : "");
        return `<option value="${s}">${rotulo}</option>`;
    }).join("");
    if (anterior && ordenada.includes(anterior)) sel.value = anterior;
    else if (ordenada.includes(atual)) sel.value = atual;
    else sel.value = ordenada[0] || "";
    sel.dataset.ready = "true";
    sel.dataset.mods = (mods || []).join(",");
}

// mensagem da semana não letiva (true = mostrou a mensagem)
function sem_mostrarSeNaoLetiva(aba, semana, mods, forcar, prox) {
    const cfg = SEM_ABAS[aba];
    const cont = cfg && document.getElementById(cfg.tabela);
    const pdf = cfg && document.querySelector(cfg.pdf);
    const vazia = forcar !== undefined ? !!forcar : (!!semana && !sem_letiva(semana, mods) && sem_modalidades().length > 0);
    if (pdf) {
        pdf.disabled = vazia;
        pdf.setAttribute("aria-disabled", vazia ? "true" : "false");
        pdf.title = vazia ? "Semana sem aulas: não há PDF para gerar" : "";
    }
    if (!vazia || !cont) return false;
    if (prox === undefined) prox = sem_proximaLetiva(semana, mods);
    cont.innerHTML = `
      <div class="sem-nao-letiva" role="status">
        <svg class="icone" aria-hidden="true" focusable="false"><use href="#i-horarios"/></svg>
        <p class="sem-nao-letiva-titulo">NÃO HÁ DADOS A SEREM EXIBIDOS, SEMANA NÃO LETIVA</p>
        <p class="sem-nao-letiva-texto">Semana de ${semana}.${prox ? ` As aulas recomeçam na semana de <strong>${prox}</strong>.` : ""}
           As semanas anteriores continuam disponíveis na lista de semanas.</p>
      </div>`;
    return true;
}

// (v27.6, item AI) botão "Semana atual" retirado; função mantida sem uso
function sem_criarBotoes() {
    Object.entries(SEM_ABAS).forEach(([aba, cfg]) => {
        const sel = document.getElementById(cfg.sel);
        if (!sel || sel.dataset.botaoAtual) return;
        sel.dataset.botaoAtual = "1";
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-secundario btn-semana-atual";
        b.innerHTML = `<svg class="icone" aria-hidden="true" focusable="false"><use href="#i-horarios"/></svg><span>Semana atual</span>`;
        b.setAttribute("aria-label", "Voltar para a semana atual");
        b.addEventListener("click", () => sem_irParaAtual(aba, true));
        const campo = sel.closest(".campo, .campo-semana") || sel.parentElement;
        campo.insertAdjacentElement("afterend", b);
    });
}

function sem_renderAba(aba) {
    const f = { horarios: "renderizarTabela", turmas: "renderTurma", professores: "renderProfessor", laboratorios: "renderLaboratorio" }[aba];
    if (typeof window[f] === "function") window[f]();
}

function sem_irParaAtual(aba, desenhar) {
    const cfg = SEM_ABAS[aba]; if (!cfg) return;
    const sel = document.getElementById(cfg.sel); if (!sel) return;
    const atual = getSemanaAtual();
    if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
    if (aba === "laboratorios" && typeof semanaLaboratorioSelecionada !== "undefined") semanaLaboratorioSelecionada = sel.value;
    if (desenhar) sem_renderAba(aba);
}

/* ---------- listas de cada aba ---------- */

function sem_modsTurma(turma) {
    const r = (typeof INDEX_TURMA !== "undefined" && INDEX_TURMA[turma]) || [];
    return [...new Set(r.map(x => x.modalidade).filter(Boolean))];
}
function sem_modsProfessor(professor) {
    let r = [];
    try { r = (INDEX_PROFESSOR[traduzirProfessor(professor)] || []); } catch (e) { }
    return [...new Set(r.map(x => x.modalidade).filter(Boolean))];
}

function sem_listaTurma(manter) {
    const turma = document.getElementById("selectTurma")?.value;
    const mods = turma ? sem_modsTurma(turma) : [];
    sem_preencher("selectSemanaTurma", sem_dasModalidades(mods), mods, manter);
}
function sem_listaProfessor(manter) {
    const prof = document.getElementById("selectProfessor")?.value;
    const mods = prof ? sem_modsProfessor(prof) : [];
    sem_preencher("selectSemanaProfessor", sem_dasModalidades(mods), mods, manter);
}
function sem_listaLaboratorios(manter) {
    sem_preencher("selectSemanaLaboratorio", sem_dasModalidades([]), [], manter);
    if (typeof semanaLaboratorioSelecionada !== "undefined")
        semanaLaboratorioSelecionada = document.getElementById("selectSemanaLaboratorio")?.value;
}

/* ---------- ligação com o resto do sistema ---------- */
(function () {
    // Turma e Professor deixam de copiar a lista e a escolha do Horário
    window.carregarSemanasTurma = function () { sem_listaTurma(false); };
    window.carregarSemanasProfessor = function () { sem_listaProfessor(false); };
    window.preencherSemanasLaboratorios = function () { sem_listaLaboratorios(true); };

    // base nova (troca de ano, atualização): índice e laboratórios recomeçam do zero
    const origBase = window.montarBaseGeral;
    if (typeof origBase === "function") {
        window.montarBaseGeral = function (...a) {
            if (typeof mapaLaboratorios !== "undefined") mapaLaboratorios = {};
            sem_limpar();
            return origBase.apply(this, a);
        };
    }

    // Horário: a lista da modalidade aberta; mantém a semana escolhida
    // ao trocar de modalidade se ela existir; senão, a semana atual
    window.processarDados = function () {
        semanasAgrupadas = {};
        turmasDaPlanilha = dadosGlobais[0].slice(2).filter(t => t);
        let ultima = "";
        const letivas = new Set();
        for (let i = 1; i < dadosGlobais.length; i++) {
            const r = [...dadosGlobais[i]];
            if (r[0]) ultima = r[0];
            r[0] = ultima;
            if (!r[0]) continue;
            const seg = sem_segunda(r[0]);
            if (!seg) continue;
            if (!semanasAgrupadas[seg]) semanasAgrupadas[seg] = { dias: {} };
            if (!semanasAgrupadas[seg].dias[r[0]]) semanasAgrupadas[seg].dias[r[0]] = [];
            semanasAgrupadas[seg].dias[r[0]].push(r);
            if (r.slice(2).some(sem_ehAula)) letivas.add(seg);
        }
        const mod = document.getElementById("selectModalidade")?.value || "";
        SEM_HORARIO_LETIVAS = { mod, letivas };
        sem_preencher("selectSemana", Object.keys(semanasAgrupadas), [mod], true, letivas);
        renderizarTabela();
    };

    // Horário: mensagem da semana não letiva (fora do modo "Ver sábados")
    const origTabela = window.renderizarTabela;
    window.renderizarTabela = function (...a) {
        const sem = document.getElementById("selectSemana")?.value;
        const mod = document.getElementById("selectModalidade")?.value || "";
        const sabados = typeof apenasSabados === "function" && apenasSabados();
        if (!sabados && sem && sem_horarioNaoLetiva(sem, mod)) {
            const v = sem_valor(sem);
            const prox = sem_ordenar([...SEM_HORARIO_LETIVAS.letivas]).find(x => sem_valor(x) > v) || null;
            sem_mostrarSeNaoLetiva("horarios", sem, [mod], true, prox);
            return;
        }
        const pdf = document.querySelector(SEM_ABAS.horarios.pdf);
        if (pdf) { pdf.disabled = false; pdf.setAttribute("aria-disabled", "false"); pdf.title = ""; }
        return origTabela.apply(this, a);
    };

    const origTurma = window.renderTurma;
    window.renderTurma = function (...a) {
        const turma = document.getElementById("selectTurma")?.value;
        const sel = document.getElementById("selectSemanaTurma");
        const mods = turma ? sem_modsTurma(turma) : [];
        if (sel && sel.dataset.mods !== mods.join(",")) sem_listaTurma(true);
        const sem = sel?.value;
        if (turma && sem && sem_mostrarSeNaoLetiva("turmas", sem, mods)) return;
        return origTurma.apply(this, a);
    };

    const origProf = window.renderProfessor;
    window.renderProfessor = function (...a) {
        const prof = document.getElementById("selectProfessor")?.value;
        const sel = document.getElementById("selectSemanaProfessor");
        const mods = prof ? sem_modsProfessor(prof) : [];
        if (sel && sel.dataset.mods !== mods.join(",")) sem_listaProfessor(true);
        const sem = sel?.value;
        if (prof && sem && sem_mostrarSeNaoLetiva("professores", sem, mods)) return;
        return origProf.apply(this, a);
    };

    const origLab = window.renderLaboratorio;
    window.renderLaboratorio = function (...a) {
        const sel = document.getElementById("selectSemanaLaboratorio");
        if (sel && !sel.options.length) sem_listaLaboratorios(true);
        const lab = document.getElementById("selectLaboratorio")?.value;
        const sem = sel?.value;
        if (typeof semanaLaboratorioSelecionada !== "undefined") semanaLaboratorioSelecionada = sem;
        if (lab && sem && sem_mostrarSeNaoLetiva("laboratorios", sem, [])) return;
        return origLab.apply(this, a);
    };

    // ao ENTRAR numa aba (vindo de outra), ela abre na semana atual
    let abaAtual = "horarios";
    function envolverAbrirAba() {
        const orig = window.abrirAba;
        if (typeof orig !== "function" || orig.__semanas) return;
        const nova = function (id, botao) {
            const r = orig.apply(this, arguments);
            const ativa = document.getElementById(id)?.classList.contains("active");
            if (ativa && id !== abaAtual) {
                abaAtual = id;
                if (SEM_ABAS[id]) sem_irParaAtual(id, true);
            }
            return r;
        };
        nova.__semanas = true;
        window.abrirAba = nova;
    }

    document.addEventListener("DOMContentLoaded", () => {
        // os outros módulos também envolvem abrirAba: este fica por fora
        setTimeout(envolverAbrirAba, 0);
    });
})();

let SEM_HORARIO_LETIVAS = { mod: "", letivas: new Set() };

// Horário: usa as aulas da própria planilha aberta (fica pronto antes da base geral)
function sem_horarioNaoLetiva(semana, mod) {
    if (SEM_HORARIO_LETIVAS.mod === mod && SEM_HORARIO_LETIVAS.letivas.size) return !SEM_HORARIO_LETIVAS.letivas.has(semana);
    return !sem_letiva(semana, [mod]);
}
