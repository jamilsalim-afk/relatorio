/* =====================================================
   eventos.js — EVENTOS POR TURMA (v22, pedidos nº 82 e 83)

   Planilha EVENTOS (chave EVENTOS na planilha mestra):
     DATA | DATA_FIM | HORARIO | TURMAS | EVENTO | CONTA_AULA
   • DATA_FIM   opcional (evento de vários dias)
   • HORARIO    vazio = dia inteiro; "07:30-11:40" (intervalo);
                ou turno: MATUTINO, VESPERTINO, NOTURNO
   • TURMAS     TODAS | INTEGRADO | SUPERIOR | nome do curso |
                lista de turmas separadas por ";" (ex.: 1A AGROPECUÁRIA; 1B AGROPECUÁRIA)
   • EVENTO     nome que aparece no horário e nos relatórios
   • CONTA_AULA SIM (padrão) ou NÃO

   (v26, item AG: o formato antigo de uma linha por horário saiu;
   a planilha EVENTOS de 2027 já usa as colunas acima.)

   Regras
   • CONTA_AULA = SIM: a aula fica na planilha, conta normalmente
     e sai nos relatórios como NORMAL (EVENTO "nome").
   • CONTA_AULA = NÃO: o certo é a célula da planilha estar VAZIA.
     Se ainda tiver aula, é CONFLITO: o DAPE é avisado (retirar a
     aula da planilha ou mudar o evento para SIM) e, até corrigir,
     a aula não é contada em nenhum relatório.
   • Horário esvaziado por evento que não conta não gera débito
     (vale como feriado para aquelas turmas e horários).
   • Eventos antigos da planilha FERIADOS (TIPO = EVENTO) só
     aparecem como aviso no dia (informativos): não mexem nas
     células nem nos relatórios. Para atingir turmas e horários,
     cadastre na planilha EVENTOS.
===================================================== */

const EVENTOS_TURMAS = [];      // [{ini, fim, iniTxt, fimTxt, horario, faixa, turno, alvos, alvoTxt, nome, conta}]
let EVT_CONFLITOS = [];         // aulas cadastradas em horário de evento que não conta

const evt_esc = t => String(t ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const evt_chave = t => normalizarTexto(t || "").replace(/[^A-Z0-9]/g, "");

function evt_dataObj(txt) {
    const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(String(txt || ""));
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}

function evt_min(h) {
    const m = /(\d{1,2})[:h](\d{2})/.exec(String(h || ""));
    return m ? (+m[1]) * 60 + (+m[2]) : null;
}

// "07:30 - 08:20" → [450, 500]
function evt_faixaDoHorario(h) {
    const hs = String(h || "").match(/\d{1,2}[:h]\d{2}/g) || [];
    if (!hs.length) return null;
    const ini = evt_min(hs[0]);
    const fim = hs[1] ? evt_min(hs[1]) : ini + 1;
    return [ini, fim];
}

function evt_turnoTexto(t) {
    const v = normalizarTexto(t || "");
    if (/^(MATUTINO|MANHA)/.test(v)) return "manha";
    if (/^(VESPERTINO|TARDE)/.test(v)) return "tarde";
    if (/^(NOTURNO|NOITE)/.test(v)) return "noite";
    return null;
}

function evt_limpar() {
    EVENTOS_TURMAS.length = 0;
    EVT_CONFLITOS = [];
}

function evt_adicionar({ data, dataFim, horario, turmas, nome, conta, informativo }) {
    const ini = evt_dataObj(data);
    if (!ini) return;
    const fim = evt_dataObj(dataFim) || ini;
    const hTxt = String(horario || "").trim();
    const turno = evt_turnoTexto(hTxt);
    const faixa = !turno && hTxt ? evt_faixaDoHorario(hTxt) : null;
    const alvoTxt = String(turmas || "").trim() || "TODAS";
    const alvos = alvoTxt.split(/[;,\n]+/).map(s => s.trim()).filter(Boolean);
    const c = normalizarTexto(conta || "SIM");
    EVENTOS_TURMAS.push({
        ini, fim: fim < ini ? ini : fim,
        iniTxt: ini.toLocaleDateString("pt-BR"), fimTxt: (fim < ini ? ini : fim).toLocaleDateString("pt-BR"),
        horario: hTxt, faixa, turno, alvos, alvoTxt,
        nome: String(nome || "Evento").trim() || "Evento",
        conta: !/^(NAO|N$|FALSE|0)/.test(c),
        informativo: !!informativo
    });
}

// lê a planilha EVENTOS (primeira linha = cabeçalho)
function evt_carregarPlanilha(linhas) {
    if (!linhas || linhas.length < 2) return;
    const cab = linhas[0].map(c => normalizarTexto(c || "").replace(/\s+/g, "_"));
    const col = (nomes, padrao) => {
        const i = cab.findIndex(c => nomes.some(n => c === n || c.startsWith(n)));
        return i >= 0 ? i : padrao;
    };
    const iFim = col(["DATA_FIM", "FIM", "ATE", "DATA_FINAL"], 1);
    const iData = cab.findIndex((c, i) => i !== iFim && (c === "DATA" || c === "DATA_INICIO" || c === "INICIO"));
    const idx = {
        data: iData >= 0 ? iData : 0, fim: iFim,
        horario: col(["HORARIO", "HORA", "TURNO"], 2),
        turmas: col(["TURMAS", "TURMA", "CURSO"], 3),
        nome: col(["EVENTO", "NOME", "DESCRICAO"], 4),
        conta: col(["CONTA_AULA", "CONTA", "REGISTRA"], 5)
    };
    linhas.slice(1).forEach(l => evt_adicionar({
        data: l[idx.data], dataFim: l[idx.fim], horario: l[idx.horario],
        turmas: l[idx.turmas], nome: l[idx.nome], conta: l[idx.conta]
    }));
}


/* ---------- quem e quando o evento atinge ---------- */
function evt_casaTurma(ev, turma, modalidade) {
    const k = evt_chave(turma);
    const mod = normalizarTexto(modalidade || "");
    return ev.alvos.some(a => {
        const ak = evt_chave(a);
        if (!ak) return false;
        if (ak === "TODAS" || ak === "TODOS" || ak === "TODASASTURMAS") return true;
        if (ak === "INTEGRADO" || ak === "SUPERIOR") return mod === ak || evt_modalidadeDaTurma(turma) === ak;
        if (ak === k) return true;
        // nome de curso (ou parte com letras) contido no nome da turma
        return /[A-Z]{4,}/.test(ak) && k.includes(ak);
    });
}

function evt_modalidadeDaTurma(turma) {
    const n = normalizarTexto(turma);
    if ((typeof turmasSuperior !== "undefined" ? turmasSuperior : []).some(t => normalizarTexto(t) === n)) return "SUPERIOR";
    return "INTEGRADO";
}

function evt_casaHorario(ev, horario) {
    if (!ev.turno && !ev.faixa) return true;                  // dia inteiro
    if (ev.turno) return typeof turnoDoHorario === "function" && turnoDoHorario(horario) === ev.turno;
    const f = evt_faixaDoHorario(horario);
    if (!f) return false;
    return f[0] < ev.faixa[1] && f[1] > ev.faixa[0];          // sobreposição
}

function evt_casaData(ev, dia) {
    const d = typeof dia === "string" ? evt_dataObj(dia) : dia;
    return !!d && d >= ev.ini && d <= ev.fim;
}

// evento que atinge esta célula (o que NÃO conta tem prioridade)
function eventoDaCelula(dia, horario, turma, modalidade) {
    if (!EVENTOS_TURMAS.length || !dia || !turma) return null;
    let achado = null;
    for (const ev of EVENTOS_TURMAS) {
        if (ev.informativo) continue;
        if (!evt_casaData(ev, dia) || !evt_casaHorario(ev, horario) || !evt_casaTurma(ev, turma, modalidade)) continue;
        if (!ev.conta) return ev;
        achado = achado || ev;
    }
    return achado;
}

function evt_naoContaEm(dia, horario, turma, modalidade) {
    const ev = eventoDaCelula(dia, horario, turma, modalidade);
    return !!(ev && !ev.conta);
}

// eventos de um dia que atingem alguma das turmas
function eventosDoDia(dia, turmas, modalidade) {
    return EVENTOS_TURMAS.filter(ev => evt_casaData(ev, dia) &&
        (!turmas || turmas.some(t => evt_casaTurma(ev, t, modalidade))));
}

function evt_descricao(ev) {
    const quando = ev.iniTxt === ev.fimTxt ? ev.iniTxt : `${ev.iniTxt} a ${ev.fimTxt}`;
    const hora = ev.turno ? { manha: "matutino", tarde: "vespertino", noite: "noturno" }[ev.turno]
        : (ev.horario ? ev.horario : "dia inteiro");
    return { quando, hora, turmas: ev.alvoTxt, conta: ev.informativo ? "aviso" : (ev.conta ? "conta como aula" : "não conta como aula") };
}

// "NORMAL" → 'NORMAL (EVENTO "Palestra")'
function evt_tipoComEvento(tipo, aula) {
    const ev = aula && aula.evento;
    return ev ? `${tipo} (EVENTO "${ev.nome}")` : tipo;
}

/* ---------- aplica na base: marca e separa os conflitos ---------- */
function evt_aplicarNaBase() {
    EVT_CONFLITOS = [];
    if (!EVENTOS_TURMAS.length || !Array.isArray(BASE_GERAL)) return;
    const fica = [];
    BASE_GERAL.forEach(a => {
        const ev = a.data ? eventoDaCelula(a.data, a.horario, a.turma, a.modalidade) : null;
        if (!ev) { fica.push(a); return; }
        a.evento = ev;
        if (!ev.conta && ehAulaValida(a.valor) && !(typeof isFeriado === "function" && isFeriado(a.data))) {
            EVT_CONFLITOS.push({
                data: a.data, horario: a.horario, turma: a.turma, modalidade: a.modalidade, valor: a.valor,
                disciplina: typeof obterDisciplinaRelatorio === "function" ? obterDisciplinaRelatorio(a.valor) : a.valor,
                professor: typeof obterProfessorRelatorio === "function" ? obterProfessorRelatorio(a.valor) : "",
                evento: ev.nome
            });
            return;                                  // não conta enquanto não corrigir
        }
        fica.push(a);
    });
    BASE_GERAL = fica;
    if (typeof montarIndiceProfessores === "function") montarIndiceProfessores();
    if (EVT_CONFLITOS.length) console.warn(`Eventos: ${EVT_CONFLITOS.length} aula(s) em horário de evento que não conta`);
}

function evt_textoConflito(c) {
    return `${c.data} · ${c.horario} · ${c.turma} · ${c.disciplina}${c.professor ? ` – ${c.professor}` : ""} (evento "${c.evento}")`;
}

/* ---------- telas ---------- */
// faixa de eventos acima da grade (Turmas e Professores)
function evt_faixasHTML(lista) {
    if (!lista.length) return "";
    return `<div class="evt-avisos" role="note" aria-label="Eventos da semana">${lista.map(ev => {
        const d = evt_descricao(ev);
        return `<p class="evt-aviso${ev.conta ? "" : " evt-nao-conta"}"><strong>${evt_esc(ev.nome)}</strong>
          <span>${evt_esc(d.quando)} · ${evt_esc(d.hora)} · ${evt_esc(d.turmas)} · ${d.conta}</span></p>`;
    }).join("")}</div>`;
}

function evt_eventosDaSemana(segundaTxt, turmas) {
    const seg = evt_dataObj(segundaTxt);
    if (!seg || !EVENTOS_TURMAS.length) return [];
    const sab = new Date(seg); sab.setDate(sab.getDate() + 5);
    return EVENTOS_TURMAS.filter(ev => ev.ini <= sab && ev.fim >= seg &&
        turmas.some(t => evt_casaTurma(ev, t, evt_modalidadeDaTurma(t))));
}

// rótulo dentro do bloco da aula (Turmas e Professores)
function evt_rotuloHTML(aula) {
    const ev = aula && aula.data ? eventoDaCelula(aula.data, aula.horario, aula.turma, aula.modalidade) : null;
    const selo = typeof regra_seloHTML === "function" && aula ? regra_seloHTML(aula.valor, aula) : "";   // v26 (item Y)
    return (ev ? `<span class="evt-rotulo">Evento: ${evt_esc(ev.nome)}</span>` : "") + selo;
}

(function instalarEventos() {
    // depois de montar a base, aplica os eventos
    const origBase = window.montarBaseGeral;
    if (typeof origBase === "function") {
        window.montarBaseGeral = function (...a) {
            const r = origBase.apply(this, a);
            try { evt_aplicarNaBase(); } catch (e) { console.warn("Eventos:", e); }
            return r;
        };
    }

    // faixa de eventos da semana na aba Turmas
    const origTurma = window.renderTurma;
    if (typeof origTurma === "function") {
        window.renderTurma = function (...a) {
            const r = origTurma.apply(this, a);
            try {
                const turma = document.getElementById("selectTurma")?.value;
                const semana = document.getElementById("selectSemanaTurma")?.value;
                const box = document.getElementById("tabelaTurma");
                if (turma && semana && box) box.insertAdjacentHTML("afterbegin", evt_faixasHTML(evt_eventosDaSemana(semana, [turma])));
            } catch (e) { console.warn("Eventos (turma):", e); }
            return r;
        };
    }

    // faixa de eventos na aba Professores (turmas do professor na semana)
    const origProf = window.renderProfessor;
    if (typeof origProf === "function") {
        window.renderProfessor = function (...a) {
            const r = origProf.apply(this, a);
            try {
                const prof = document.getElementById("selectProfessor")?.value;
                const semana = document.getElementById("selectSemanaProfessor")?.value;
                const box = document.getElementById("tabelaProfessor");
                if (prof && semana && box && typeof getDadosProfessor === "function") {
                    const turmas = [...new Set(getDadosProfessor(prof, semana).map(x => x.turma).filter(Boolean))];
                    box.insertAdjacentHTML("afterbegin", evt_faixasHTML(evt_eventosDaSemana(semana, turmas)));
                }
            } catch (e) { console.warn("Eventos (professor):", e); }
            return r;
        };
    }
})();
