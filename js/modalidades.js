/* =====================================================
   modalidades.js — v26 (item AE, pedidos nº 187–188 e 197)

   Modalidades genéricas: nada de "Integrado" e "Superior"
   escritos no código. Cada planilha de horário da planilha
   mestra (chave = modalidade) é carregada pela sua chave.

   Aba MODALIDADES por ano (opcional; tabela de banco de dados):
     CHAVE         igual à chave da planilha mestra (INTEGRADO, SUBSEQUENTE…)
     NOME          nome completo ("Cursos subsequentes")
     ROTULO        nome curto do botão ("Subsequente")
     CALENDARIO    ANUAL ou SEMESTRAL
     ETAPAS        número de etapas (no ano ou no semestre)
     DIAS_LETIVOS  dias letivos (no ano ou no semestre)
     ORDEM         ordem de exibição
   Sem a aba, as modalidades são deduzidas das chaves de horário
   da planilha mestra (toda chave que não é de outra planilha).

   Seleção: 1 modalidade → o seletor some; 2 a 4 → botões;
   mais de 4 → lista suspensa (não aperta a barra no celular).
   ===================================================== */

let MODALIDADES = [];             // [{ chave, nome, rotulo, calendario, etapas, diasLetivos, ordem }]
let DADOS_MOD = {};               // chave → linhas da planilha de horário
let MOD_TAB = null;               // linhas da aba MODALIDADES (se existir)

// chaves da planilha mestra que NÃO são planilhas de horário
const MOD_OUTRAS = /^(PROFESSORES|INSTITUICAO|DATAS|FERIADOS.*|SABADOS.*|DESIGNACAO|EVENTOS|REGRAS|CURSOS|MARCACOES|MODALIDADES|AMBIENTES|AVISOS|MATRIZ.*|VERSOES|ACORDOS|REC_EXAME|EXPORTACOES|SUGESTOES|ARQUIVO.*|TURMAS)$/;   // v27.2: abas da geração de horário não são modalidade

const mod_norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const mod_titulo = t => String(t || "").toLowerCase().replace(/(^|[\s_])(\S)/g, (m, e, c) => (e === "_" ? " " : e) + c.toUpperCase());

function mod_definir() {
    const chavesHorario = Object.keys(typeof SHEETS !== "undefined" ? SHEETS : {}).filter(k => !MOD_OUTRAS.test(k));
    let lista = [];
    if (MOD_TAB && MOD_TAB.length > 1) {
        const cab = MOD_TAB[0].map(mod_norm), c = n => cab.indexOf(n);
        MOD_TAB.slice(1).forEach((l, i) => {
            const chave = mod_norm(l[c("CHAVE")]);
            if (!chave || lista.some(x => x.chave === chave)) return;
            lista.push({
                chave,
                nome: String(l[c("NOME")] || "").trim() || mod_titulo(chave),
                rotulo: String(l[c("ROTULO")] || "").trim() || mod_titulo(chave),
                calendario: mod_norm(l[c("CALENDARIO")]) || "",
                etapas: +l[c("ETAPAS")] || null,
                diasLetivos: +l[c("DIAS_LETIVOS")] || null,
                ordem: +l[c("ORDEM")] || i + 1
            });
        });
        // modalidade cadastrada sem planilha de horário no ano: fica de fora (sem dados)
        lista = lista.filter(m => chavesHorario.includes(m.chave));
    }
    // sem a aba (ou chave nova que não está nela): deduz da planilha mestra
    chavesHorario.forEach((k, i) => {
        if (!lista.some(m => m.chave === k)) lista.push({ chave: k, nome: mod_titulo(k), rotulo: mod_titulo(k), calendario: "", etapas: null, diasLetivos: null, ordem: 1000 + i });
    });
    MODALIDADES = lista.sort((a, b) => a.ordem - b.ordem);
    mod_montarSeletores();
    return MODALIDADES;
}

function mod_info(chave) { return MODALIDADES.find(m => m.chave === mod_norm(chave)) || { chave, nome: mod_titulo(chave), rotulo: mod_titulo(chave) }; }
function mod_chaves() { return MODALIDADES.map(m => m.chave); }

// barra de botões e listas de modalidade montadas das modalidades do ano
function mod_montarSeletores() {
    const sel = document.getElementById("selectModalidade");
    if (sel) {
        const atual = sel.value;
        sel.innerHTML = MODALIDADES.map(m => `<option value="${m.chave}">${mod_esc(m.nome)}</option>`).join("");
        sel.value = MODALIDADES.some(m => m.chave === atual) ? atual : (MODALIDADES[0]?.chave || "");
        const campo = sel.closest("label");
        // mais de 4: a própria lista aparece; até 4: botões
        if (campo) campo.hidden = MODALIDADES.length <= 4;
    }
    const grupo = document.querySelector(".seg-modalidade");
    if (grupo) {
        const caixa = grupo.closest("[role='group'], .grupo-modalidade, fieldset") || grupo.parentElement;
        grupo.innerHTML = MODALIDADES.map(m =>
            `<button type="button" data-mod="${m.chave}" aria-pressed="${String(sel && sel.value === m.chave)}">${mod_esc(m.rotulo)}</button>`).join("");
        const esconder = MODALIDADES.length <= 1 || MODALIDADES.length > 4;
        if (caixa) caixa.hidden = esconder; else grupo.hidden = esconder;
    }
    const est = document.getElementById("selectModalidadeEstatistica");
    if (est) {
        const v = est.value;
        est.innerHTML = `<option value="">Selecione a modalidade</option>` +
            (MODALIDADES.length > 1 ? `<option value="TODOS">${mod_esc(MODALIDADES.map(m => m.rotulo.toUpperCase()).join(" + "))}</option>` : "") +
            MODALIDADES.map(m => `<option value="${m.chave}">SOMENTE ${mod_esc(m.rotulo.toUpperCase())}</option>`).join("");
        if (MODALIDADES.some(m => m.chave === v)) est.value = v;
    }
}
const mod_esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// carrega todas as planilhas de horário do ano (uma vez por montagem de SHEETS)
let MOD_PROMESSA = null, MOD_SHEETS = null;
function mod_carregarTodas() {
    if (MOD_PROMESSA && MOD_SHEETS === SHEETS) return MOD_PROMESSA;
    MOD_SHEETS = SHEETS;
    MOD_PROMESSA = (async () => {
        const novo = {};
        await Promise.all(mod_chaves().map(async k => {
            const s = SHEETS[k];
            if (!s) return;
            try {
                const res = await fetch(`https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}`);
                const txt = await res.text();
                if (!res.ok || (typeof pareceHTML === "function" && pareceHTML(txt))) { novo[k] = []; MOD_FALHAS.add(k); return; }
                novo[k] = aplicarPreenchimentoParaBaixo(parseCSV(txt));
            } catch (e) { novo[k] = []; MOD_FALHAS.add(k); }
        }));
        DADOS_MOD = novo;
        // nomes antigos usados por partes do sistema (compatíveis com qualquer ano)
        dadosIntegrado = DADOS_MOD.INTEGRADO || [];
        dadosSuperior = DADOS_MOD.SUPERIOR || [];
        const pi = processarBaseModalidade(dadosIntegrado.length ? dadosIntegrado : [[]]);
        semanasIntegrado = pi.semanas; turmasIntegrado = pi.turmas;
        const ps = processarBaseModalidade(dadosSuperior.length ? dadosSuperior : [[]]);
        semanasSuperior = ps.semanas; turmasSuperior = ps.turmas;
        return DADOS_MOD;
    })();
    return MOD_PROMESSA;
}
const MOD_FALHAS = new Set();

// fontes da base geral: [linhas, chave] de todas as modalidades
function mod_fontes() { return mod_chaves().map(k => [DADOS_MOD[k] || [], k]); }
// todas as planilhas de horário carregadas (para horários, pausas, turnos…)
function mod_todasPlanilhas() { return mod_chaves().map(k => DADOS_MOD[k] || []); }
// linhas da planilha de horário de uma modalidade
function mod_dados(chave) { return DADOS_MOD[mod_norm(chave)] || []; }
// modalidade de uma turma (pela planilha em que ela aparece)
function mod_daTurma(turma) {
    const t = String(turma || "").trim();
    return mod_chaves().find(k => (DADOS_MOD[k]?.[0] || []).slice(2).some(x => String(x || "").trim() === t)) || "";
}

(function () {
    window.carregarIntegrado = () => mod_carregarTodas();
    window.carregarSuperior = () => mod_carregarTodas();
    // a aba MODALIDADES vem junto com as outras planilhas opcionais
    const orig = window.carregarPlanilhasOpcionais;
    if (typeof orig === "function") {
        window.carregarPlanilhasOpcionais = async function (...a) {
            // as chaves do ano já bastam para as planilhas por modalidade (sábados, datas);
            // nomes e ordem chegam com a aba MODALIDADES, em paralelo
            MOD_TAB = null; mod_definir();
            const [r, tab] = await Promise.all([orig.apply(this, a), typeof inst_ler === "function" ? inst_ler("MODALIDADES") : null]);
            MOD_TAB = tab && tab.length > 1 ? tab : null;
            mod_definir();
            return r;
        };
    }
})();
