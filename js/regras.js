/* =====================================================
   regras.js — REGRAS DO CAMPUS EM PLANILHA (v24 nº 106-110; v25 nº 140-148)

   Planilha REGRAS (chave REGRAS na planilha mestra, por ano):
     REGRA | MODALIDADE | VALOR | OBSERVACAO
   MODALIDADE: INTEGRADO, SUPERIOR ou TODAS (vazio = TODAS)

   Regras aceitas
   • TEXTO_VAGA        texto que conta como aula vaga (além da célula vazia)
   • TEXTO_NAO_AULA    texto que não é aula
   • HORARIO_ESPECIAL  (v25) só aulas com as marcas de MARCAS_HORARIO_ESPECIAL,
                       lançadas pelo DAPE; nunca é vaga; sem pedido nem troca;
                       aula sem marca ali gera aviso ao DAPE
   • MARCAS_HORARIO_ESPECIAL (v25) marcas aceitas no horário especial
                       (padrão: [R], [+], [REC], [EX]; uma linha por marca)
   • HORARIO_SO_PEDIDO (v25) aula normal permitida; não aparece nas listas
                       públicas de vagas, mas pode ser pedida na área restrita
   • HORARIO_NAO_VAGO  nunca é vaga e não aceita pedido (aula normal permitida)
   • HORARIO_SO_REC_EX / HORARIO_SEM_AULA  (v24) lidos como HORARIO_ESPECIAL
   • MARCA_REC / MARCA_EX  marca da recuperação / do exame (padrão [REC] / [EX])
   • MARCA_NORMAL           aula normal dentro do período de recuperação/exame (padrão [N]) — v26, item Y
   • TURNO_MANHA_ATE / TURNO_TARDE_ATE  aula que começa antes deste horário
                       é da manhã / da tarde
   • PAUSA_ALMOCO / PAUSA_JANTAR  (v25) ex.: 12:00-13:00 / 18:20-19:00

   Nenhum horário fica no código (nº 145-146): sem TURNO_* e PAUSA_*,
   o SAGA deduz as pausas pelas maiores lacunas da planilha de horário.
===================================================== */

const REGRAS_PADRAO = () => ({
    TEXTO_VAGA: [],   // v26 (item AD): sem textos de uma instituição; vêm da aba REGRAS
    TEXTO_NAO_AULA: [], HORARIO_NAO_VAGO: [], HORARIO_SO_REC_EX: [], HORARIO_SEM_AULA: [],
    HORARIO_ESPECIAL: [], HORARIO_SO_PEDIDO: [],
    MARCAS_HORARIO_ESPECIAL: ["[R]", "[+]", "[REC]", "[EX]"].map(valor => ({ mod: "TODAS", valor })),
    MARCA_REC: [{ mod: "TODAS", valor: "[REC]" }], MARCA_EX: [{ mod: "TODAS", valor: "[EX]" }],
    MARCA_NORMAL: [{ mod: "TODAS", valor: "[N]" }],
    TURNO_MANHA_ATE: [], TURNO_TARDE_ATE: [], PAUSA_ALMOCO: [], PAUSA_JANTAR: [],
    // v27 (item AP): regras da geração de horário; sem valor padrão no código, vêm da aba REGRAS
    GERAR_PROF_MAX_AULAS_DIA: [], GERAR_PROF_JORNADA_MAX: [], GERAR_PROF_INTERJORNADA: [], GERAR_PROF_MAX_TURNOS: [],
    GERAR_TURMA_MAX_AULAS_DIA: [], GERAR_DISCIPLINA_MAX_DIA: [], GERAR_DIVISOR_CH: [], GERAR_EVITAR: [], GERAR_ANP: [],
    GERAR_AGRUPAR_2: [], GERAR_AGRUPAR_4: []
});
let REGRAS = REGRAS_PADRAO();
let REGRAS_DA_PLANILHA = false;
let REGRA_ALERTAS = [];      // aulas em horários especiais fora da regra

const rg_norm = t => normalizarTexto(String(t || "")).trim();
function rg_min(h) { const m = String(h || "").match(/(\d{1,2})[:h](\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : null; }
function rg_faixa(h) {
    const hs = String(h || "").match(/\d{1,2}[:h]\d{2}/g) || [];
    if (!hs.length) return null;
    const a = rg_min(hs[0]); const b = hs[1] ? rg_min(hs[1]) : a + 1;
    return [a, b];
}
function rg_modOk(regraMod, mod) {
    const r = rg_norm(regraMod || "TODAS");
    return !r || r === "TODAS" || r === "TODOS" || r === rg_norm(mod);
}
function rg_lista(nome, mod) { return (REGRAS[nome] || []).filter(x => rg_modOk(x.mod, mod)).map(x => x.valor); }

// lê a planilha REGRAS (primeira linha = cabeçalho)
function regras_carregar(linhas) {
    REGRAS = REGRAS_PADRAO();
    REGRAS_DA_PLANILHA = false;
    if (!linhas || linhas.length < 2) return;
    const lidas = {};
    linhas.slice(1).forEach(l => {
        const nome = rg_norm(l[0]).replace(/\s+/g, "_");
        const valor = String(l[2] || "").trim();
        if (!nome || !valor || !REGRAS[nome]) return;
        (lidas[nome] = lidas[nome] || []).push({ mod: rg_norm(l[1]) || "TODAS", valor: nome.startsWith("TEXTO") ? rg_norm(valor) : valor });
    });
    // o que a planilha trouxer substitui o padrão daquela regra
    Object.keys(lidas).forEach(k => { REGRAS[k] = lidas[k]; });
    REGRAS_DA_PLANILHA = Object.keys(lidas).length > 0;
    RG_TURNOS = null;
}

/* ---------- perguntas que o resto do sistema faz ---------- */
function regra_textoVaga(valor, mod) {
    const v = rg_norm(valor);
    const t = rg_lista("TEXTO_VAGA", mod).find(x => v.includes(x));
    return t || null;
}
function regra_naoEhAula(discNorm) {
    return (REGRAS.TEXTO_NAO_AULA || []).some(x => x.valor === discNorm);
}
function rg_casaHorario(nome, horario, mod) {
    const f = rg_faixa(horario);
    if (!f) return false;
    return rg_lista(nome, mod).some(v => { const r = rg_faixa(v); return r && f[0] < r[1] && f[1] > r[0]; });
}
// v25: horário especial
const regra_horarioEspecial = (h, mod) => rg_casaHorario("HORARIO_ESPECIAL", h, mod);   // v26 (item AG): sem os nomes antigos
const regra_horarioSoPedido = (h, mod) => rg_casaHorario("HORARIO_SO_PEDIDO", h, mod);
const regra_horarioNaoVago = (h, mod) => rg_casaHorario("HORARIO_NAO_VAGO", h, mod) || regra_horarioEspecial(h, mod);
// a aula tem uma das marcas aceitas no horário especial?
function regra_marcaEspecial(valor, mod) {
    const v = rg_norm(valor);
    return rg_lista("MARCAS_HORARIO_ESPECIAL", mod).some(m => v.includes(rg_norm(m)));
}

/* v25: pode aparecer como vaga / ser pedido / entrar em troca?
   contexto: "publico" (Ver aulas vagas, PDF, mensagem do dia), "pedido", "troca" */
function regra_horarioLivrePara(contexto, horario, mod, turma, data) {
    if (regra_horarioEspecial(horario, mod)) return false;
    if (contexto !== "troca" && rg_casaHorario("HORARIO_NAO_VAGO", horario, mod)) return false;
    if (contexto === "publico" && regra_horarioSoPedido(horario, mod)) return false;
    // bloqueio da matriz da turma (item Q)
    if (turma && typeof tur_bloqueado === "function" && tur_bloqueado(turma, data, horario, contexto)) return false;
    return true;
}

const rg_marcaRec = valor => { const v = rg_norm(valor); return rg_lista("MARCA_REC").some(m => v.includes(rg_norm(m))); };
const rg_marcaEx = valor => { const v = rg_norm(valor); return rg_lista("MARCA_EX").some(m => v.includes(rg_norm(m))); };
function regra_marcaNormal(valor) { const v = rg_norm(valor); return rg_lista("MARCA_NORMAL").some(m => v.includes(rg_norm(m))); }

/* v26 (item Y): recuperação e exame pelo PERÍODO da planilha DATAS.
   Chaves RECUPERACAO[_X]_INICIO/FIM e EXAME[_X]_INICIO/FIM; X = modalidade
   (pode ter número: INTEGRADO_1, SUPERIOR_2). Sem X: vale para todas.
   Dentro do período toda aula conta como REC/EX; [N] marca a aula normal;
   fora do período continuam valendo [REC] e [EX]. */
let RG_PERIODOS = null, RG_PERIODOS_SIG = "";
function regra_periodos() {
    const D = typeof DATAS_GERAIS !== "undefined" ? DATAS_GERAIS : {};
    const sig = Object.keys(D).filter(k => /^(RECUPERACAO|EXAME)/.test(k)).map(k => k + "=" + D[k]).join("|");
    if (RG_PERIODOS && sig === RG_PERIODOS_SIG) return RG_PERIODOS;
    RG_PERIODOS_SIG = sig;
    const dt = t => { const [d, m, a] = String(t || "").trim().split("/").map(Number); return a ? new Date(a, m - 1, d) : null; };
    const out = [];
    Object.keys(D).forEach(k => {
        const m = k.match(/^(RECUPERACAO|EXAME)(?:_(.+))?_INICIO$/);
        if (!m) return;
        const ini = dt(D[k]), fim = dt(D[k.replace(/_INICIO$/, "_FIM")]);
        if (!ini || !fim) return;
        fim.setHours(23, 59, 59, 0);
        const mods = (m[2] || "").split("_").filter(t => t && !/^\d+$/.test(t)).map(t => rg_norm(t));
        out.push({ tipo: m[1] === "EXAME" ? "EX" : "REC", ini, fim, mods, chave: k });
    });
    return (RG_PERIODOS = out);
}
function regra_periodoDe(data, mod) {
    const [d, m, a] = String(data || "").split("/").map(Number);
    if (!a) return null;
    const x = new Date(a, m - 1, d, 12);
    const md = rg_norm(mod || "");
    const p = regra_periodos().filter(p => x >= p.ini && x <= p.fim && (!p.mods.length || !md || p.mods.some(n => md.includes(n) || n.includes(md))));
    // exame vence recuperação quando os dois se sobrepõem
    return p.find(q => q.tipo === "EX") || p[0] || null;
}
// tipo da aula: "REC", "EX" ou null; ctx = registro com data e modalidade (opcional)
function regra_tipoRecEx(valor, ctx) {
    if (rg_marcaRec(valor)) return "REC";
    if (rg_marcaEx(valor)) return "EX";
    if (!ctx || !ctx.data || regra_marcaNormal(valor)) return null;
    if (typeof ehAulaValida === "function" && !ehAulaValida(valor)) return null;
    const p = regra_periodoDe(ctx.data, ctx.modalidade);
    return p ? p.tipo : null;
}
function regra_ehRec(valor, ctx) { return regra_tipoRecEx(valor, ctx) === "REC"; }
function regra_ehEx(valor, ctx) { return regra_tipoRecEx(valor, ctx) === "EX"; }

// selo escrito por extenso (tela e PDF)
function regra_seloAula(valor, ctx) {
    if (!valor || (typeof ehAulaValida === "function" && !ehAulaValida(valor))) return "";
    const t = regra_tipoRecEx(valor, ctx);
    if (t) return t === "REC" ? "RECUPERAÇÃO" : "EXAME";
    if (ctx && ctx.data && regra_marcaNormal(valor) && regra_periodoDe(ctx.data, ctx.modalidade)) return "AULA NORMAL";
    return "";
}
function regra_seloHTML(valor, ctx) {
    const s = regra_seloAula(valor, ctx);
    if (!s) return "";
    const cl = s === "RECUPERAÇÃO" ? "selo-rec" : s === "EXAME" ? "selo-ex" : "selo-normal";
    return `<span class="selo-aula ${cl}">${s}</span>`;
}

/* ---------- turnos e pausas (v25: nada fixo no código) ---------- */
let RG_TURNOS = null;
// faixas "hh:mm - hh:mm" de todas as planilhas de horário carregadas
function rg_faixasDasPlanilhas() {
    const vistos = new Map();
    (typeof mod_todasPlanilhas === "function" ? mod_todasPlanilhas() : [typeof dadosIntegrado !== "undefined" ? dadosIntegrado : [], typeof dadosSuperior !== "undefined" ? dadosSuperior : []])
        .forEach(d => (d || []).forEach(r => { const f = rg_faixa(r && r[1]); if (f && /\d{1,2}[:h]\d{2}\s*-\s*\d{1,2}[:h]\d{2}/.test(r[1])) vistos.set(f[0] + "-" + f[1], f); }));
    return [...vistos.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
// pausas do dia: PAUSA_ALMOCO / PAUSA_JANTAR da REGRAS ou as duas maiores lacunas da planilha
function regra_pausas() {
    const lida = n => { const v = rg_lista(n)[0]; const f = rg_faixa(v); return f && /-/.test(v) ? f : null; };
    let almoco = lida("PAUSA_ALMOCO"), jantar = lida("PAUSA_JANTAR");
    const deduzidas = [];
    if (!almoco || !jantar) {
        const fx = rg_faixasDasPlanilhas();
        let fimAte = -1;
        for (let i = 0; i < fx.length; i++) {
            if (fimAte >= 0 && fx[i][0] - fimAte >= 30) deduzidas.push([fimAte, fx[i][0]]);
            fimAte = Math.max(fimAte, fx[i][1]);
        }
        deduzidas.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
        const duas = deduzidas.slice(0, 2).sort((a, b) => a[0] - b[0]);
        if (duas.length === 2) { almoco = almoco || duas[0]; jantar = jantar || duas[1]; }
        else if (duas.length === 1) {
            // uma pausa só: antes das 15h é almoço, depois é jantar
            if (duas[0][0] < 15 * 60) almoco = almoco || duas[0]; else jantar = jantar || duas[0];
        }
    }
    return { almoco, jantar, deduzidas: !lida("PAUSA_ALMOCO") || !lida("PAUSA_JANTAR") };
}
function rg_turnos() {
    if (RG_TURNOS) return RG_TURNOS;
    const lida = n => rg_min(rg_lista(n)[0]);
    let manha = lida("TURNO_MANHA_ATE"), tarde = lida("TURNO_TARDE_ATE"), origem = "planilha";
    if (manha === null || tarde === null) {
        const p = regra_pausas();
        if (manha === null && p.almoco) { manha = p.almoco[0]; origem = "deduzido"; }
        if (tarde === null && p.jantar) { tarde = p.jantar[0]; origem = "deduzido"; }
    }
    const pronto = manha !== null && tarde !== null;
    // só guarda quando já há dados para deduzir
    const r = { manha, tarde, origem: pronto ? origem : "incompleto" };
    if (pronto) RG_TURNOS = r;
    return r;
}
function regra_turno(h) {
    const m = rg_min(h);
    if (m === null) return null;
    const t = rg_turnos();
    // sem REGRAS e sem planilha carregada não há como saber: o meio do dia separa manhã e tarde
    const manha = t.manha ?? 12 * 60, tarde = t.tarde ?? Math.max(manha + 1, 18 * 60);
    return m < manha ? "manha" : (m < tarde ? "tarde" : "noite");
}

/* ---------- avisos ao DAPE: aula em horário especial ---------- */
function regras_conferir() {
    REGRA_ALERTAS = [];
    RG_TURNOS = null;   // dados novos: turnos e pausas são deduzidos de novo
    if (!REGRAS.HORARIO_ESPECIAL.length && !REGRAS.HORARIO_SO_REC_EX.length && !REGRAS.HORARIO_SEM_AULA.length) return REGRA_ALERTAS;
    (Array.isArray(BASE_GERAL) ? BASE_GERAL : []).forEach(a => {
        if (!a.valor || !a.data || !ehAulaValida(a.valor)) return;
        const mod = a.modalidade;
        let motivo = "";
        if (regra_horarioEspecial(a.horario, mod) && !regra_marcaEspecial(a.valor, mod))
            motivo = "horário especial: só reposição, extra, recuperação ou exame lançadas pelo DAPE";
        if (!motivo) return;
        REGRA_ALERTAS.push({
            data: a.data, horario: a.horario, turma: a.turma, modalidade: mod, motivo,
            disciplina: typeof obterDisciplinaRelatorio === "function" ? obterDisciplinaRelatorio(a.valor) : a.valor,
            professor: typeof obterProfessorRelatorio === "function" ? obterProfessorRelatorio(a.valor) : ""
        });
    });
    return REGRA_ALERTAS;
}
function regra_textoAlerta(x) {
    return `${x.data} · ${x.horario} · ${x.turma} · ${x.disciplina}${x.professor ? ` – ${x.professor}` : ""}: ${x.motivo}`;
}

(function instalarRegras() {
    const orig = window.montarBaseGeral;
    if (typeof orig === "function") {
        window.montarBaseGeral = function (...a) {
            const r = orig.apply(this, a);
            try { regras_conferir(); } catch (e) { console.warn("Regras:", e); }
            return r;
        };
    }
})();
