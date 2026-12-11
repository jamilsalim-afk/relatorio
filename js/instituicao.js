/* =====================================================
   instituicao.js — DADOS QUE VÊM DA PLANILHA MESTRA
   (itens E e F: rumo ao SAGA para várias instituições)

   Chaves opcionais na planilha mestra (Chave | Ano | Link | Ativo).
   Se faltar alguma, o sistema usa os valores de hoje (IFRO Cacoal)
   e segue funcionando.

   INSTITUICAO  colunas CAMPO | VALOR
                NOME, CAMPUS, SIGLA, DEPARTAMENTO, DEPARTAMENTO_SIGLA,
                ENDERECO, TELEFONE, EMAIL, DESENVOLVEDOR
   DATAS        colunas CAMPO | VALOR (datas dd/mm/aaaa)
                INTEGRADO_1_INICIO, INTEGRADO_1_FIM, INTEGRADO_2_INICIO, INTEGRADO_2_FIM,
                SUPERIOR_1_INICIO,  SUPERIOR_1_FIM,  SUPERIOR_2_INICIO,  SUPERIOR_2_FIM,
                RECUPERACAO_INICIO, RECUPERACAO_FIM, EXAME_INICIO, EXAME_FIM,
                CORTE_SEMESTRE (último dia do 1º semestre, ex.: 15/07/2026)
   FERIADOS     colunas DATA | DESCRICAO | TIPO (FERIADO ou EVENTO)
                (substitui a lista fixa do config.js)
   SABADOS      colunas DATA | REFERENTE (ex.: 14/03/2026 | TERÇA-FEIRA)
                (fonte oficial dos sábados letivos e do "REFERENTE A")
   EVENTOS      colunas DATA | DATA_FIM | HORARIO | TURMAS | EVENTO | CONTA_AULA
                (v22: eventos por turma; ver js/eventos.js)
   INSTITUICAO  (v22) também aceita ETAPAS_INTEGRADO (4), ETAPAS_SUPERIOR (2),
                DIAS_LETIVOS_INTEGRADO (200, no ano), DIAS_LETIVOS_SUPERIOR (100, no semestre)
   DATAS        (v22) também aceita os fins de etapa, para comparar o andamento:
                INTEGRADO_ETAPA_1_FIM … INTEGRADO_ETAPA_4_FIM,
                SUPERIOR_1_ETAPA_1_FIM, SUPERIOR_1_ETAPA_2_FIM, SUPERIOR_2_ETAPA_1_FIM, SUPERIOR_2_ETAPA_2_FIM
===================================================== */

const INSTITUICAO = {
    NOME: "INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DE RONDÔNIA",
    SIGLA: "IFRO",
    CAMPUS: "Campus Cacoal",
    DEPARTAMENTO: "Departamento de Apoio ao Ensino",
    DEPARTAMENTO_SIGLA: "DAPE",
    ENDERECO: "BR 364, Km 228, Lote 2-A, Zona Rural",
    TELEFONE: "(69) 3443-2445",
    EMAIL: "dape.cacoal@ifro.edu.br",
    DESENVOLVEDOR: "@JamilSalim"
};

const DATAS_GERAIS = {};            // preenchido pela planilha DATAS
const EVENTOS = {};                 // data → descrição (planilha FERIADOS, TIPO = EVENTO)
const DESCRICAO_FERIADO = {};       // data → descrição
let SABADOS_OFICIAIS = null;        // null = sem planilha; senão { "14/03/2026": "TERÇA-FEIRA" }

function inst_url(chave) {
    const s = typeof SHEETS !== "undefined" ? SHEETS[chave] : null;
    return s ? `https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}` : null;
}

async function inst_ler(chave) {
    const url = inst_url(chave);
    if (!url) return null;
    try {
        const res = await fetch(url);
        const txt = await res.text();
        if (!res.ok || (typeof pareceHTML === "function" && pareceHTML(txt))) return null;
        return parseCSV(txt).filter(l => l.some(c => String(c || "").trim()));
    } catch (e) { return null; }
}

const inst_data = t => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(t || "").trim())
    ? String(t).trim().split("/").map((x, i) => i < 2 ? x.padStart(2, "0") : x).join("/") : null;

function inst_aplicarTextos() {
    const i = INSTITUICAO;
    const local = document.querySelector(".brand-local");
    if (local) local.innerHTML = `${i.SIGLA} <span class="brand-campus">${i.CAMPUS.replace(/\s*\S+$/, "")} </span>${i.CAMPUS.split(" ").pop()}`;
    const rod = document.querySelector(".ifro-footer-inner");
    if (rod) {
        const tel = i.TELEFONE.replace(/\D/g, "");
        rod.innerHTML = `
          <div><strong>${i.SIGLA} ${i.CAMPUS}</strong><br>${i.ENDERECO}</div>
          <div>Telefone: <a href="tel:+55${tel}">${i.TELEFONE}</a><br>
               E-mail: <a href="mailto:${i.EMAIL}">${i.EMAIL}</a></div>
          <div>${i.DEPARTAMENTO} (${i.DEPARTAMENTO_SIGLA})<br>Desenvolvido por ${i.DESENVOLVEDOR}</div>`;
    }
    if (typeof PDF_PADRAO !== "undefined") {
        PDF_PADRAO.instituicao = `${i.NOME.toUpperCase()} - ${i.SIGLA}`;
        PDF_PADRAO.campus = `${i.CAMPUS.toUpperCase()} - ${i.DEPARTAMENTO} - ${i.DEPARTAMENTO_SIGLA}`;
        PDF_PADRAO.endereco = `${i.SIGLA} - ${i.CAMPUS} | ${i.ENDERECO.replace(/, Zona Rural$/, "")} | ${i.TELEFONE} | ${i.EMAIL}`;
    }
}

async function carregarPlanilhasOpcionais() {
    const [inst, datas, fer, sab, eve] = await Promise.all(
        ["INSTITUICAO", "DATAS", "FERIADOS", "SABADOS", "EVENTOS"].map(inst_ler));
    if (typeof evt_limpar === "function") evt_limpar();

    // ---- dados da instituição
    if (inst && inst.length > 1) {
        inst.slice(1).forEach(([campo, valor]) => {
            const k = normalizarTexto(campo || "").replace(/\s+/g, "_");
            if (k && valor && String(valor).trim()) INSTITUICAO[k] = String(valor).trim();
        });
        inst_aplicarTextos();
    }

    // ---- datas gerais → calendário letivo e corte de semestre
    if (datas && datas.length > 1) {
        datas.slice(1).forEach(([campo, valor]) => {
            const k = normalizarTexto(campo || "").replace(/\s+/g, "_");
            const d = inst_data(valor);
            if (k && d) DATAS_GERAIS[k] = d;
        });
        ["INTEGRADO", "SUPERIOR"].forEach(mod => {
            const sems = [1, 2].map(n => ({ inicio: DATAS_GERAIS[`${mod}_${n}_INICIO`], fim: DATAS_GERAIS[`${mod}_${n}_FIM`] }))
                .filter(s => s.inicio && s.fim);
            if (sems.length && typeof CALENDARIO_LETIVO !== "undefined" && CALENDARIO_LETIVO[mod]) {
                CALENDARIO_LETIVO[mod].semestres = sems;
            }
        });
    }

    // ---- feriados e eventos (substituem a lista fixa)
    if (fer && fer.length > 1 && typeof FERIADOS !== "undefined") {
        const novos = [];
        fer.slice(1).forEach(([data, desc, tipo]) => {
            const d = inst_data(data);
            if (!d) return;
            if (normalizarTexto(tipo || "FERIADO").startsWith("EVENTO")) {
                EVENTOS[d] = (desc || "").trim();
                // v22: aparece como aviso no dia (não mexe nas aulas)
                if (typeof evt_adicionar === "function") evt_adicionar({ data: d, turmas: "TODAS", nome: (desc || "Evento").trim(), conta: "SIM", informativo: true });
                return;
            }
            novos.push(d);
            DESCRICAO_FERIADO[d] = (desc || "").trim();
        });
        if (novos.length) FERIADOS.splice(0, FERIADOS.length, ...novos);
    }

    // ---- eventos por turma (v22)
    if (eve && eve.length > 1 && typeof evt_carregarPlanilha === "function") evt_carregarPlanilha(eve);

    // ---- sábados letivos oficiais
    if (sab && sab.length > 1) {
        SABADOS_OFICIAIS = {};
        sab.slice(1).forEach(([data, ref]) => {
            const d = inst_data(data);
            if (d) SABADOS_OFICIAIS[d] = normalizarTexto(ref || "");
        });
    }
}

// último dia do 1º semestre (padrão: 15/07) — usado na RAD e nos sábados
function corteDoSemestre(ano) {
    const c = DATAS_GERAIS.CORTE_SEMESTRE;
    if (c) { const [d, m] = c.split("/").map(Number); return { d, m }; }
    return { d: 15, m: 7 };
}

// nome do dia de referência pela planilha SABADOS ("TERÇA-FEIRA")
function referenciaOficialSabado(dia) {
    if (!SABADOS_OFICIAIS) return undefined;           // sem planilha: o sistema decide
    const r = SABADOS_OFICIAIS[dia];
    if (r === undefined) return null;
    const mapa = { SEG: "SEGUNDA-FEIRA", TER: "TERÇA-FEIRA", QUA: "QUARTA-FEIRA", QUI: "QUINTA-FEIRA", SEX: "SEXTA-FEIRA" };
    return mapa[(r || "").slice(0, 3)] || null;
}
