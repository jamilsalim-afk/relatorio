/* =====================================================
   instituicao.js — DADOS QUE VÊM DA PLANILHA MESTRA
   (itens E e F: rumo ao SAGA para várias instituições)

   Chaves opcionais na planilha mestra (Chave | Ano | Link | Ativo).
   Se faltar alguma, o sistema segue funcionando sem aquele dado
   (v26: nenhum valor de instituição fica escrito no código).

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
   SABADOS_INTEGRADO / SABADOS_SUPERIOR (v23.3): mesmas colunas, uma
                para cada modalidade (os sábados do Integrado e do Superior
                são diferentes). Se uma delas faltar, vale a SABADOS comum.
   REGRAS       (v24) colunas REGRA | MODALIDADE | VALOR (ver js/regras.js)
   EVENTOS      colunas DATA | DATA_FIM | HORARIO | TURMAS | EVENTO | CONTA_AULA
                (v22: eventos por turma; ver js/eventos.js)
   INSTITUICAO  (v22) também aceita ETAPAS_INTEGRADO (4), ETAPAS_SUPERIOR (2),
                DIAS_LETIVOS_INTEGRADO (200, no ano), DIAS_LETIVOS_SUPERIOR (100, no semestre)
   DATAS        (v22) também aceita os fins de etapa, para comparar o andamento:
                INTEGRADO_ETAPA_1_FIM … INTEGRADO_ETAPA_4_FIM,
                SUPERIOR_1_ETAPA_1_FIM, SUPERIOR_1_ETAPA_2_FIM, SUPERIOR_2_ETAPA_1_FIM, SUPERIOR_2_ETAPA_2_FIM
===================================================== */

// v26 (item AC): nada de uma instituição no código. Tudo vem da aba
// INSTITUICAO; ano sem ela usa a do ano mais próximo que tiver.
const INSTITUICAO = {
    NOME: "", SIGLA: "", CAMPUS: "", DEPARTAMENTO: "", DEPARTAMENTO_SIGLA: "",
    ENDERECO: "", CIDADE: "", TELEFONE: "", EMAIL: "", DESENVOLVEDOR: ""
};

const DATAS_GERAIS = {};            // preenchido pela planilha DATAS
const EVENTOS = {};                 // data → descrição (planilha FERIADOS, TIPO = EVENTO)
const DESCRICAO_FERIADO = {};       // data → descrição
let SABADOS_OFICIAIS = null;        // todos os sábados oficiais juntos (compatibilidade)
// por modalidade: null = sem planilha; senão { "14/03/2026": "TERÇA-FEIRA" }
const SABADOS_POR_MOD = {};        // v26: uma entrada por modalidade (planilha SABADOS_<MODALIDADE>)
function inst_modalidadeAberta() {
    return (typeof document !== "undefined" && document.getElementById("selectModalidade")?.value) || "";
}
// sábados oficiais de uma modalidade (a aberta na tela, se não disser)
function sabadosOficiais(mod) {
    const m = String(mod || inst_modalidadeAberta()).toUpperCase();
    return SABADOS_POR_MOD[m] || null;
}

function inst_url(chave) {
    let s = typeof SHEETS !== "undefined" ? SHEETS[chave] : null;
    if (!s && chave === "INSTITUICAO") s = inst_doAnoMaisProximo(chave);
    return s ? `https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}` : null;
}

async function inst_ler(chave, fresco) {
    const url = inst_url(chave);
    if (!url) return null;
    try {
        // fresco (nº 309): vai à rede, sem a cópia de 5 min (ex.: versões da matriz recém-gravadas)
        const res = await fetch(url, fresco ? { cache: "no-store", __monitor: true } : undefined);
        const txt = await res.text();
        if (!res.ok || (typeof pareceHTML === "function" && pareceHTML(txt))) return null;
        return parseCSV(txt).filter(l => l.some(c => String(c || "").trim()));
    } catch (e) { return null; }
}

// v26 (item AC): a aba INSTITUICAO de um ano vale para os anos que não a têm
let INST_ANO_EMPRESTADO = null;
function inst_doAnoMaisProximo(chave) {
    INST_ANO_EMPRESTADO = null;
    if (typeof CONFIG_COMPLETA === "undefined" || typeof extrairIdEGid !== "function") return null;
    const ano = +(typeof anoSelecionado !== "undefined" ? anoSelecionado : 0);
    const linhas = CONFIG_COMPLETA.filter(l => String(l[0] || "").trim().toUpperCase() === chave && String(l[3] || "").trim().toUpperCase() !== "NAO");
    linhas.sort((a, b) => Math.abs(+a[1] - ano) - Math.abs(+b[1] - ano) || (+b[1] - +a[1]));
    if (!linhas.length) return null;
    const { id, gid } = extrairIdEGid(linhas[0][2]);
    if (!id) return null;
    INST_ANO_EMPRESTADO = String(linhas[0][1]).trim();
    return { id, gid };
}

const inst_data = t => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(String(t || "").trim())
    ? String(t).trim().split("/").map((x, i) => i < 2 ? x.padStart(2, "0") : x).join("/") : null;

function inst_aplicarTextos() {
    const i = INSTITUICAO;
    const local = [i.SIGLA, i.CAMPUS].filter(Boolean).join(" ");
    const brand = document.querySelector(".brand-local");
    if (brand) {
        const partes = String(i.CAMPUS || "").trim().split(/\s+/);
        const ultimo = partes.length > 1 ? partes.pop() : (partes.pop() || "");
        brand.innerHTML = [i.SIGLA ? `${inst_esc(i.SIGLA)} ` : "", partes.length ? `<span class="brand-campus">${inst_esc(partes.join(" "))} </span>` : "", inst_esc(ultimo)].join("");
        brand.hidden = !local;
    }
    const rod = document.querySelector(".saga-footer-inner");
    if (rod) {
        const tel = String(i.TELEFONE || "").replace(/\D/g, "");
        const col1 = [local ? `<strong>${inst_esc(local)}</strong>` : "", inst_esc(i.ENDERECO)].filter(Boolean).join("<br>");
        const col2 = [i.TELEFONE ? `Telefone: <a href="tel:+55${tel}">${inst_esc(i.TELEFONE)}</a>` : "",
                      i.EMAIL ? `E-mail: <a href="mailto:${inst_esc(i.EMAIL)}">${inst_esc(i.EMAIL)}</a>` : ""].filter(Boolean).join("<br>");
        const dep = i.DEPARTAMENTO ? `${inst_esc(i.DEPARTAMENTO)}${i.DEPARTAMENTO_SIGLA ? ` (${inst_esc(i.DEPARTAMENTO_SIGLA)})` : ""}` : inst_esc(i.DEPARTAMENTO_SIGLA);
        const col3 = [dep, i.DESENVOLVEDOR ? `Desenvolvido por ${inst_esc(i.DESENVOLVEDOR)}` : ""].filter(Boolean).join("<br>");
        rod.innerHTML = [col1, col2, col3].map(c => `<div>${c}</div>`).join("");
    }
    // título da aba do navegador e descrição da página
    window.SAGA_LOCAL = local;
    const sec = document.title.split(" · ")[0];
    document.title = [sec && sec !== "SAGA" ? sec : "", "SAGA", local].filter(Boolean).join(" · ");
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.content = `Horários de aula, sábados letivos, turmas, professores e relatórios${local ? ` — ${local}` : ""}.`;
    if (typeof PDF_PADRAO !== "undefined") {
        PDF_PADRAO.instituicao = [String(i.NOME || "").toUpperCase(), i.SIGLA].filter(Boolean).join(" - ");
        PDF_PADRAO.campus = [String(i.CAMPUS || "").toUpperCase(), i.DEPARTAMENTO, i.DEPARTAMENTO_SIGLA].filter(Boolean).join(" - ");
        PDF_PADRAO.endereco = [[i.SIGLA, i.CAMPUS].filter(Boolean).join(" - "), String(i.ENDERECO || "").replace(/, Zona Rural$/, ""), i.TELEFONE, i.EMAIL].filter(Boolean).join(" | ");
    }
}
const inst_esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function carregarPlanilhasOpcionais() {
    // v26 (itens AE e AG): sábados por modalidade (SABADOS_<MODALIDADE>), sem a planilha comum;
    // dados do ano anterior não ficam para trás na troca de ano
    const mods = typeof mod_chaves === "function" ? mod_chaves() : [];
    const [inst, datas, fer, eve, regras, ...sabs] = await Promise.all(
        ["INSTITUICAO", "DATAS", "FERIADOS", "EVENTOS", "REGRAS", ...mods.map(m => `SABADOS_${m}`)].map(inst_ler));
    Object.keys(DATAS_GERAIS).forEach(k => delete DATAS_GERAIS[k]);
    Object.keys(EVENTOS).forEach(k => delete EVENTOS[k]);
    Object.keys(DESCRICAO_FERIADO).forEach(k => delete DESCRICAO_FERIADO[k]);
    if (typeof FERIADOS !== "undefined") FERIADOS.length = 0;
    Object.keys(SABADOS_POR_MOD).forEach(k => delete SABADOS_POR_MOD[k]);
    if (typeof CALENDARIO_LETIVO !== "undefined") Object.keys(CALENDARIO_LETIVO).forEach(k => delete CALENDARIO_LETIVO[k]);
    // regras do campus (v24): sem a planilha, valem as de hoje
    if (typeof regras_carregar === "function") regras_carregar(regras);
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
        mods.forEach(mod => {
            const sems = [1, 2].map(n => ({ inicio: DATAS_GERAIS[`${mod}_${n}_INICIO`], fim: DATAS_GERAIS[`${mod}_${n}_FIM`] }))
                .filter(s => s.inicio && s.fim);
            if (sems.length && typeof CALENDARIO_LETIVO !== "undefined") CALENDARIO_LETIVO[mod] = { semestres: sems };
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

    // ---- sábados letivos oficiais (comum e por modalidade)
    const lerSab = linhas => {
        if (!linhas || linhas.length < 2) return null;
        const mapa = {};
        linhas.slice(1).forEach(([data, ref]) => {
            const d = inst_data(data);
            if (d) mapa[d] = normalizarTexto(ref || "");
        });
        return Object.keys(mapa).length ? mapa : null;
    };
    mods.forEach((m, i) => { SABADOS_POR_MOD[m] = lerSab(sabs[i]); });
    const todos = Object.values(SABADOS_POR_MOD).filter(Boolean);
    SABADOS_OFICIAIS = todos.length ? Object.assign({}, ...todos) : null;
}

// último dia do 1º semestre (padrão: 15/07) — usado na RAD e nos sábados
function corteDoSemestre(ano) {
    const c = DATAS_GERAIS.CORTE_SEMESTRE;
    if (c) { const [d, m] = c.split("/").map(Number); return { d, m }; }
    return { d: 15, m: 7 };
}

// nome do dia de referência pela planilha SABADOS ("TERÇA-FEIRA")
function referenciaOficialSabado(dia, mod) {
    const mapaMod = sabadosOficiais(mod);
    if (!mapaMod) return undefined;                    // sem planilha: o sistema decide
    const r = mapaMod[dia];
    if (r === undefined) return null;
    const mapa = { SEG: "SEGUNDA-FEIRA", TER: "TERÇA-FEIRA", QUA: "QUARTA-FEIRA", QUI: "QUINTA-FEIRA", SEX: "SEXTA-FEIRA" };
    return mapa[(r || "").slice(0, 3)] || null;
}
