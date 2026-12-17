/* =====================================================
   diagnostico.js — DIAGNÓSTICO DAS PLANILHAS E VIRADA DE ANO
   (v24, pedidos nº 118 e 119; só o DAPE vê)

   Relatórios → "Diagnóstico das planilhas (DAPE)"
     Confere cada linha da planilha mestra do ano escolhido:
     • abre pelo link? (compartilhada e em formato Planilhas Google)
     • tem as colunas esperadas para a chave?
     • as datas são do ano certo?
     • nomes batem entre horário, PROFESSORES, DESIGNACAO e REGRAS?
     E diz como corrigir cada problema.

   Relatórios → "Virada de ano (DAPE)"
     Lista guiada para preparar o próximo ano, com o que já
     está cadastrado na planilha mestra marcado automaticamente.

   Nada aqui altera planilha: só lê.
===================================================== */

// v26 (itens U, AD, AE, AG): chaves de horário de qualquer modalidade, sábados por modalidade,
// abas CURSOS, MARCACOES e MODALIDADES; sem a planilha de sábados comum
const DG_FIXAS = {
    PROFESSORES:       { obrig: true,  tipo: "professores", desc: "Professores (coluna A: nome completo; B: como aparece no horário)" },
    DESIGNACAO:        { cols: ["DISCIPLINA", "PROFESSOR", "TURMA", "CH"], desc: "CH de cada disciplina" },
    INSTITUICAO:       { cols: ["CAMPO", "VALOR"], desc: "Dados da instituição" },
    DATAS:             { cols: ["CAMPO", "VALOR"], desc: "Início e fim dos semestres, recuperação e exames" },
    FERIADOS:          { cols: ["DATA", "DESCRICAO"], desc: "Feriados e eventos do ano" },
    EVENTOS:           { cols: ["DATA", "TURMAS", "EVENTO"], desc: "Eventos por turma" },
    REGRAS:            { cols: ["REGRA", "MODALIDADE", "VALOR"], desc: "Regras do campus (aulas vagas, horários especiais)" },
    CURSOS:            { cols: ["CHAVE", "NOME"], desc: "Cursos: nome, abreviação e cor" },
    MARCACOES:         { cols: ["TEXTO", "ROTULO"], desc: "Marcações especiais (atividades que não são disciplina): cor e se contam como aula" },
    MODALIDADES:       { cols: ["CHAVE", "NOME"], desc: "Modalidades: nome, botão e calendário" }
};
// chaves que dependem das modalidades do ano (horário, sábados, matrizes)
const DG_CHAVES = new Proxy(DG_FIXAS, { get(alvo, k) {
    if (typeof k !== "string") return alvo[k];
    if (alvo[k]) return alvo[k];
    const rot = m => (typeof mod_info === "function" ? mod_info(m).rotulo : m);
    let m;
    if ((m = k.match(/^SABADOS_(.+)$/))) return { cols: ["DATA", "REFERENTE"], desc: `Sábados letivos — ${rot(m[1])}` };
    if ((m = k.match(/^MATRIZ_(.+?)(?:_(\d))?$/))) return { tipo: "horario", desc: `Horário original — ${rot(m[1])}${m[2] ? `, ${m[2]}º semestre` : ""} (débito)` };
    if (typeof MOD_OUTRAS !== "undefined" && !MOD_OUTRAS.test(k) && /^[A-Z0-9_]+$/.test(k)) return { obrig: false, tipo: "horario", desc: `Horário — ${rot(k)}` };
    return undefined;
}, ownKeys(alvo) { return [...Reflect.ownKeys(alvo), ...dg_modsDoAno().flatMap(m => [m, `SABADOS_${m}`])]; },
   getOwnPropertyDescriptor(alvo, k) { return { enumerable: true, configurable: true, value: this.get(alvo, k) }; } });
let DG_ANO_MODS = [];
function dg_modsDoAno() { return DG_ANO_MODS.length ? DG_ANO_MODS : (typeof mod_chaves === "function" ? mod_chaves() : []); }
// virada de ano: horários das modalidades + as planilhas do ano
const DG_VIRADA_FIXAS = ["PROFESSORES", "DESIGNACAO", "INSTITUICAO", "DATAS", "FERIADOS", "EVENTOS", "REGRAS", "CURSOS", "MARCACOES", "MODALIDADES"];
const DG_VIRADA = new Proxy([], { get(alvo, k) {
    const lista = [...dg_modsDoAno(), ...DG_VIRADA_FIXAS, ...dg_modsDoAno().map(m => `SABADOS_${m}`)];
    const v = lista[k]; return typeof v === "function" ? v.bind(lista) : v;
} });

const DG = { ano: null, resultado: null, virada: null };
const dg_n = t => (typeof normalizarTexto === "function" ? normalizarTexto(String(t || "")) : String(t || "").toUpperCase()).trim();
const dg_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dg_anos = () => [...new Set((typeof CONFIG_COMPLETA !== "undefined" ? CONFIG_COMPLETA : []).map(l => String(l[1]).trim()))].sort((a, b) => b - a);
const dg_linhasDoAno = ano => (typeof CONFIG_COMPLETA !== "undefined" ? CONFIG_COMPLETA : [])
    .filter(l => String(l[1]).trim() === String(ano))
    .map((l, i) => ({ chave: dg_n(l[0]).replace(/\s+/g, "_"), url: String(l[2] || "").trim(), ativo: dg_n(l[3] || "SIM") !== "NAO", ordem: i + 2 }));

/* ---------- leitura de uma planilha da mestra ---------- */
async function dg_ler(url) {
    const xlsx = /rtpof=true|\.xlsx|\/file\/d\//i.test(url);
    try {
        const res = await fetch(linkCSVPlanilha(url));
        const txt = await res.text();
        if (!res.ok || pareceHTML(txt)) return { ok: false, xlsx, status: res.status };
        return { ok: true, linhas: parseCSV(txt).filter(l => l.some(c => String(c || "").trim())) };
    } catch (e) { return { ok: false, xlsx, rede: true }; }
}

function dg_datas(linhas, soColunaA) {
    const achadas = [];
    linhas.forEach((l, i) => (soColunaA ? [l[0]] : l).forEach(c => {
        const m = String(c || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) achadas.push({ ano: m[3], linha: i + 1, texto: m[0] });
    }));
    return achadas;
}

/* ---------- conferência de uma linha ---------- */
async function dg_conferirLinha(item, ano) {
    const def = DG_CHAVES[item.chave];
    const r = { ...item, def, problemas: [], avisos: [], info: [] };
    if (!def) r.avisos.push({ t: `A chave "${item.chave}" não é usada pelo SAGA.`, como: "Confira a grafia (sem acento, com _ no lugar do espaço) ou apague a linha." });
    if (!item.ativo) { r.info.push("Linha marcada como Ativo = NÃO: o SAGA ignora."); return r; }
    if (!/docs\.google\.com\/spreadsheets/.test(item.url)) {
        r.problemas.push({ t: "O link não é de uma planilha do Google.", como: "Abra a planilha no navegador e copie o endereço da barra (docs.google.com/spreadsheets/…)." });
        return r;
    }
    const lido = await dg_ler(item.url);
    if (!lido.ok) {
        if (lido.xlsx) r.problemas.push({ t: "A planilha está em formato Excel (.xlsx) e não abre como Planilha Google.",
            como: "No Drive, abra o arquivo → Arquivo → Salvar como Planilhas Google. Depois copie o link da cópia nova para a mestra." });
        else if (lido.rede) r.problemas.push({ t: "Não foi possível ler (sem internet ou bloqueio do navegador).", como: "Confira a conexão e rode o diagnóstico de novo." });
        else r.problemas.push({ t: "O Google não entregou os dados: a planilha não está compartilhada pelo link, ou o link está errado.",
            como: "Na planilha: Compartilhar → Acesso geral → \"Qualquer pessoa com o link\" → Leitor. Se ainda falhar, confira se o arquivo é Planilha Google (não .xlsx) e se o link aponta para a aba certa (gid)." });
        return r;
    }
    const linhas = lido.linhas;
    r.linhas = linhas;
    if (linhas.length < 2) { r.avisos.push({ t: "A planilha abriu, mas está vazia.", como: "Preencha a planilha ou marque a linha como Ativo = NÃO até ela ficar pronta." }); return r; }
    r.info.push(`${linhas.length - 1} linha${linhas.length === 2 ? "" : "s"} de dados`);

    if (def?.cols) {
        const cab = (linhas[0] || []).map(dg_n);
        const faltam = def.cols.filter(c => !cab.some(h => h === c || h.startsWith(c)));
        if (faltam.length) r.problemas.push({ t: `Faltam as colunas: ${faltam.join(", ")}.`,
            como: `A primeira linha precisa ter os títulos ${def.cols.join(" | ")} (veja o GUIA-PLANILHAS). Títulos lidos: ${(linhas[0] || []).filter(Boolean).join(" | ") || "nenhum"}.` });
    }
    if (def?.tipo === "professores" && linhas.slice(1).some(l => !String(l[1] || "").trim()))
        r.avisos.push({ t: `${linhas.slice(1).filter(l => !String(l[1] || "").trim()).length} professor(es) sem a coluna B (nome como aparece no horário).`,
            como: "Preencha a coluna B com o nome usado no horário (ex.: Josimar). Mais de uma grafia: separe por ponto e vírgula." });
    if (def?.tipo === "horario") {
        const datasA = dg_datas(linhas, true);
        const diasSemana = linhas.slice(1).filter(l => /^(SEGUNDA|TERCA|QUARTA|QUINTA|SEXTA|SABADO)/.test(dg_n(l[0]))).length;
        if (!datasA.length && /^MATRIZ/.test(item.chave) && diasSemana) r.info.push("semana-modelo pelo dia da semana na coluna A");
        else if (!datasA.length) r.problemas.push({ t: "A coluna A não tem datas no formato dd/mm/aaaa.", como: "A planilha de horário precisa da data na coluna A e do horário na coluna B." });
        const horarios = linhas.filter(l => /\d{1,2}[:h]\d{2}/.test(String(l[1] || ""))).length;
        if (datasA.length && !horarios) r.avisos.push({ t: "Não achei horários (hh:mm) na coluna B.", como: "Use o formato 07:30 - 08:20 na coluna B." });
        if (datasA.length) r.info.push(`datas de ${datasA[0].texto} a ${datasA[datasA.length - 1].texto}`);
        // v25: aulas juntas precisam de espaço antes e depois do + (o [+] de aula extra não conta)
        const juntasSemEspaco = [];
        linhas.forEach((l, i) => l.slice(2).forEach(c => {
            const t = String(c || "").replace(/\[[^\]]*\]/g, "");
            if (/[A-Za-zÀ-ú]\+[A-Za-zÀ-ú]/.test(t) && juntasSemEspaco.length < 5) juntasSemEspaco.push(`linha ${i + 1}: "${String(c).trim()}"`);
        }));
        if (juntasSemEspaco.length) r.avisos.push({ t: `Aulas juntas sem espaço em volta do +: ${juntasSemEspaco.join("; ")}`,
            como: 'Escreva com espaço dos dois lados: "Biologia - Josimar + Química - Paula". O [+] de aula extra continua igual.' });
    }
    // datas do ano certo
    const datas = dg_datas(def?.tipo === "horario" ? linhas : linhas.slice(1), def?.tipo === "horario");
    const fora = datas.filter(d => d.ano !== String(ano));
    if (fora.length) {
        const ex = fora.slice(0, 3).map(d => `${d.texto} (linha ${d.linha})`).join(", ");
        r.avisos.push({ t: `${fora.length} data${fora.length === 1 ? "" : "s"} fora de ${ano}: ${ex}${fora.length > 3 ? "…" : ""}`,
            como: `Confira se a planilha é mesmo de ${ano}. Ao copiar do ano anterior, troque o ano das datas.` });
    }
    if (item.chave === "REGRAS") dg_conferirRegras(linhas, r);
    if (item.chave === "CURSOS" && typeof cur_carregar === "function") dg_conferirCursos(linhas, r);
    if (item.chave === "MARCACOES") dg_conferirMarcacoes(linhas, r);
    return r;
}

function dg_conferirRegras(linhas, r) {
    const validas = typeof REGRAS_PADRAO === "function" ? Object.keys(REGRAS_PADRAO()) : [];
    linhas.slice(1).forEach((l, i) => {
        const nome = dg_n(l[0]).replace(/\s+/g, "_");
        if (!nome) return;
        if (validas.length && !validas.includes(nome)) r.avisos.push({ t: `Linha ${i + 2}: a regra "${l[0]}" não existe.`, como: `Use uma destas: ${validas.join(", ")}.` });
        const mod = dg_n(l[1]);
        const mods = dg_modsDoAno();
        if (mod && ![...mods, "TODAS", "TODOS"].includes(mod)) r.avisos.push({ t: `Linha ${i + 2}: modalidade "${l[1]}" não reconhecida.`, como: `Use ${[...mods, "TODAS"].join(", ")} (vazio = TODAS).` });
        if (/^(HORARIO|PAUSA)/.test(nome) && !/\d{1,2}[:h]\d{2}/.test(String(l[2] || ""))) r.avisos.push({ t: `Linha ${i + 2}: o horário "${l[2] || ""}" não está no formato hh:mm-hh:mm.`, como: "Exemplo: 13:00-13:50." });
    });
}

// v26 (item U): chave repetida, cor inválida, cores iguais e turmas sem curso cadastrado
function dg_conferirCursos(linhas, r) {
    const antes = CURSOS_TAB;
    cur_carregar(linhas);
    CUR_AVISOS.forEach(a => (a.tipo === "erro" ? r.problemas : r.avisos).push({ t: a.texto, como: "Corrija a linha na aba CURSOS." }));
    const turmas = [...new Set((Array.isArray(BASE_GERAL) ? BASE_GERAL : []).map(a => a.turma))];
    const sem = turmas.filter(t => !cur_daTurma(t));
    if (sem.length) r.avisos.push({ t: `${sem.length} turma(s) sem curso na aba: ${sem.slice(0, 6).join("; ")}${sem.length > 6 ? "…" : ""}`,
        como: "Inclua o curso na coluna CHAVE exatamente como aparece no título da turma (sem o número e a letra)." });
    CURSOS_TAB = antes; CUR_CACHE.clear();
}
// v26 (item AD): marcações sem CONTA_COMO_AULA e cores inválidas
function dg_conferirMarcacoes(linhas, r) {
    const cab = (linhas[0] || []).map(dg_n);
    const iC = cab.indexOf("CONTA_COMO_AULA"), iCor = cab.indexOf("COR"), iF = cab.indexOf("COR_FUNDO");
    linhas.slice(1).forEach((l, i) => {
        if (iC >= 0 && !/^(SIM|NAO|NÃO|S|N)$/i.test(String(l[iC] || "").trim())) r.avisos.push({ t: `Linha ${i + 2}: CONTA_COMO_AULA vazio ou diferente de SIM/NÃO.`, como: "Vazio vale como NÃO (não conta como aula)." });
        [iCor, iF].forEach(k => { const v = String(l[k] || "").trim(); if (k >= 0 && v && !/^#?[0-9a-f]{6}$/i.test(v)) r.avisos.push({ t: `Linha ${i + 2}: a cor "${v}" não é válida.`, como: "Use #rrggbb (ex.: #17602d)." }); });
    });
}

/* ---------- nomes entre as planilhas ---------- */
function dg_conferirNomes(resultado) {
    const avisos = [];
    const base = Array.isArray(BASE_GERAL) ? BASE_GERAL : [];
    if (!base.length) return avisos;
    // nomes do horário
    const profsHorario = new Map(), turmasHorario = new Set();
    base.forEach(a => {
        if (a.turma) turmasHorario.add(dg_n(a.turma));
        const p = typeof obterProfessorRelatorio === "function" ? obterProfessorRelatorio(a.valor) : "";
        if (p && dg_n(p)) profsHorario.set(dg_n(p), p);
    });
    // PROFESSORES: nome completo e curto
    const prof = resultado.find(x => x.chave === "PROFESSORES" && x.linhas)?.linhas || (typeof dadosProfessores !== "undefined" ? dadosProfessores : []);
    // coluna A = nome completo; coluna B = nome curto ou variações (separadas por ; , ou /)
    const conhecidos = new Set();
    prof.slice(1).forEach(l => [l[0], ...String(l[1] || "").split(/[;,/]/)].forEach(n => { if (n && dg_n(n)) conhecidos.add(dg_n(n)); }));
    if (conhecidos.size) {
        const faltam = [...profsHorario.entries()].filter(([k]) => !conhecidos.has(k)).map(([, v]) => v).sort();
        if (faltam.length) avisos.push({ onde: "Horário × PROFESSORES", t: `${faltam.length} nome${faltam.length === 1 ? "" : "s"} do horário sem cadastro em PROFESSORES: ${faltam.slice(0, 15).join(", ")}${faltam.length > 15 ? "…" : ""}`,
            como: "Cadastre o professor em PROFESSORES com o nome curto exatamente como aparece no horário (ou corrija a grafia no horário). Sem isso, o nome completo não sai nos relatórios." });
    }
    // DESIGNACAO: turmas e professores
    const des = resultado.find(x => x.chave === "DESIGNACAO" && x.linhas)?.linhas;
    if (des && des.length > 1) {
        const c = des[0].map(dg_n);
        const iT = c.findIndex(h => h.startsWith("TURMA")), iP = c.findIndex(h => h.startsWith("PROFESSOR") || h.startsWith("DOCENTE"));
        const turmasFora = new Set(), profsFora = new Set();
        des.slice(1).forEach(l => {
            if (iT >= 0 && l[iT] && !turmasHorario.has(dg_n(l[iT]))) turmasFora.add(String(l[iT]).trim());
            if (iP >= 0 && l[iP] && conhecidos.size && !conhecidos.has(dg_n(l[iP])) && !profsHorario.has(dg_n(l[iP]))) profsFora.add(String(l[iP]).trim());
        });
        if (turmasFora.size) avisos.push({ onde: "DESIGNACAO × horário", t: `Turmas da designação que não existem no horário: ${[...turmasFora].slice(0, 15).join(", ")}`,
            como: "Escreva a turma igual ao título da coluna na planilha de horário (ex.: 1-A-NOME DO CURSO)." });
        if (profsFora.size) avisos.push({ onde: "DESIGNACAO × PROFESSORES", t: `Professores da designação sem cadastro: ${[...profsFora].slice(0, 15).join(", ")}`,
            como: "Use o nome completo ou o nome curto que está em PROFESSORES." });
        // v27 (item AP): " - " no nome da disciplina quebra a leitura "Disciplina - Professor" da célula
        const iD = c.findIndex(h => h.startsWith("DISCIPLINA"));
        const hifen = [...new Set(des.slice(1).map(l => iD >= 0 ? String(l[iD] || "").trim() : "").filter(n => /\s-\s|\s-$/.test(n)))];
        if (hifen.length) avisos.push({ onde: "DESIGNACAO", t: `Disciplinas com " - " no nome: ${hifen.slice(0, 15).join("; ")}`,
            como: 'O " - " separa disciplina e professor na célula do horário. Troque por ":" (ex.: "Optativa I: Probabilidade").' });
    }
    return avisos;
}

/* ---------- tela do diagnóstico ---------- */
async function gerarTelaDiagnostico() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O diagnóstico das planilhas é exclusivo do DAPE.</p>`; return; }
    const anos = dg_anos();
    const ano = DG.ano && anos.includes(DG.ano) ? DG.ano : (typeof anoSelecionado !== "undefined" && anoSelecionado) || anos[0];
    DG.ano = ano;
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Abrindo cada planilha de ${dg_esc(ano)}…</div>`;
    const itens = dg_linhasDoAno(ano);
    DG_ANO_MODS = itens.filter(i => i.ativo && !(typeof MOD_OUTRAS !== "undefined" && MOD_OUTRAS.test(i.chave))).map(i => i.chave);
    const resultado = await Promise.all(itens.map(it => dg_conferirLinha(it, ano)));
    const gerais = [];
    if (!DG_ANO_MODS.length) gerais.push({ onde: "Planilha mestra", t: `Nenhuma planilha de horário em ${ano} (obrigatória).`, como: `Inclua uma linha por modalidade: INTEGRADO | ${ano} | link | SIM (ou SUPERIOR, SUBSEQUENTE…).` });
    Object.entries(DG_CHAVES).filter(([, d]) => d && d.obrig).forEach(([k, d]) => {
        if (!itens.some(i => i.chave === k && i.ativo)) gerais.push({ onde: "Planilha mestra", t: `Falta a chave obrigatória ${k} (${d.desc}) em ${ano}.`, como: `Inclua uma linha: ${k} | ${ano} | link da planilha | SIM.` });
    });
    const contagem = {};
    itens.filter(i => i.ativo).forEach(i => contagem[i.chave] = (contagem[i.chave] || 0) + 1);
    Object.entries(contagem).filter(([, n]) => n > 1).forEach(([k, n]) => gerais.push({ onde: "Planilha mestra", t: `A chave ${k} aparece ${n} vezes em ${ano}; o SAGA usa só uma.`, como: "Deixe uma linha ativa e marque as outras como Ativo = NÃO." }));
    if (String(ano) === String(typeof anoSelecionado !== "undefined" ? anoSelecionado : "")) gerais.push(...dg_conferirNomes(resultado));
    else gerais.push({ onde: "Nomes", t: `A conferência de nomes entre planilhas usa o ano aberto no seletor (${anoSelecionado}).`, como: `Para conferir os nomes de ${ano}, troque o ano no topo da página e rode de novo.`, info: true });
    // v25 (nº 121): tempo de abertura medido neste aparelho
    if (typeof SAGA_TEMPOS !== "undefined" && SAGA_TEMPOS.aberturaCompleta != null) {
        const sg = ms => (ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
        gerais.push({ onde: "Desempenho", info: true,
            t: `Abertura neste aparelho: horário na tela em ${sg(SAGA_TEMPOS.horarioNaTela ?? SAGA_TEMPOS.aberturaCompleta)} s; tudo pronto em ${sg(SAGA_TEMPOS.aberturaCompleta)} s.`,
            como: "Na segunda abertura o SAGA usa a cópia guardada neste aparelho e atualiza por trás." });
    }
    // v25: turnos e pausas sem cadastro são deduzidos da planilha de horário
    if (typeof rg_turnos === "function" && String(ano) === String(typeof anoSelecionado !== "undefined" ? anoSelecionado : "")) {
        const t = rg_turnos(), p = regra_pausas();
        const hm = m => m == null ? "?" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        if (t.origem !== "planilha" || p.deduzidas) gerais.push({ onde: "Turnos e pausas",
            t: `Sem cadastro completo na REGRAS. O SAGA deduziu pela planilha de horário: manhã até ${hm(t.manha)}, tarde até ${hm(t.tarde)}; almoço ${p.almoco ? hm(p.almoco[0]) + "-" + hm(p.almoco[1]) : "não achado"}; jantar ${p.jantar ? hm(p.jantar[0]) + "-" + hm(p.jantar[1]) : "não achado"}.`,
            como: "Confira e cadastre na REGRAS: TURNO_MANHA_ATE, TURNO_TARDE_ATE, PAUSA_ALMOCO e PAUSA_JANTAR." });
    }
    // v26: ano sem INSTITUICAO usa a do ano mais próximo; períodos de recuperação/exame e [N]
    if (!itens.some(i => i.chave === "INSTITUICAO" && i.ativo)) gerais.push({ onde: "Instituição", t: `${ano} não tem a aba INSTITUICAO: o SAGA usa a do ano mais próximo que tiver.`, como: `Inclua INSTITUICAO | ${ano} | link | SIM (pode ser a mesma aba de outro ano).` });
    if (String(ano) === String(typeof anoSelecionado !== "undefined" ? anoSelecionado : "") && typeof regra_periodos === "function") {
        const base = Array.isArray(BASE_GERAL) ? BASE_GERAL : [];
        const pelo = base.filter(a => ehAulaValida(a.valor) && !regra_tipoRecEx(a.valor) && regra_tipoRecEx(a.valor, a)).length;
        if (regra_periodos().length) gerais.push({ onde: "Recuperação e exame", info: true, t: `${regra_periodos().length} período(s) na DATAS; ${pelo} aula(s) classificadas como RECUPERAÇÃO/EXAME pelo período (sem marca na célula).`, como: "Aula normal dentro do período leva [N] na célula." });
        const nFora = base.filter(a => regra_marcaNormal(a.valor) && !regra_periodoDe(a.data, a.modalidade));
        if (nFora.length) gerais.push({ onde: "Recuperação e exame", t: `${nFora.length} aula(s) com [N] fora de período de recuperação/exame (ex.: ${nFora.slice(0, 3).map(a => `${a.data} ${a.turma}`).join("; ")}).`, como: "Fora do período a aula já é normal: tire o [N]." });
    }
    const opcionaisFaltando = Object.keys(DG_CHAVES).map(k => [k, DG_CHAVES[k]]).filter(([k, d]) => d && !d.obrig && d.tipo !== "horario" && !itens.some(i => i.chave === k)).map(([k, d]) => `${k} (${d.desc})`);
    DG.resultado = { ano, resultado, gerais, opcionaisFaltando, quando: new Date() };
    dg_render(box);
}

function dg_situacao(r) {
    if (!r.ativo) return { cls: "dg-info", txt: "Ignorada" };
    if (r.problemas.length) return { cls: "dg-erro", txt: "Corrigir" };
    if (r.avisos.length) return { cls: "dg-aviso", txt: "Conferir" };
    return { cls: "dg-ok", txt: "OK" };
}

function dg_render(box) {
    const { ano, resultado, gerais, opcionaisFaltando } = DG.resultado;
    const nErro = resultado.filter(r => r.ativo && r.problemas.length).length + gerais.filter(g => !g.info && /obrigatória/.test(g.t)).length;
    const nAviso = resultado.filter(r => r.ativo && !r.problemas.length && r.avisos.length).length + gerais.filter(g => !g.info && !/obrigatória/.test(g.t)).length;
    const anos = dg_anos();
    const item = x => `<li><strong>${dg_esc(x.t)}</strong>${x.como ? `<br><span class="dg-como">${x.info ? "" : "Como corrigir: "}${dg_esc(x.como)}</span>` : ""}</li>`;
    box.innerHTML = `
      <div class="rad-titulo"><strong>Diagnóstico das planilhas</strong> — ${dg_esc(ano)}</div>
      <div class="dg-topo">
        <label class="campo" for="dgAno"><span class="campo-rotulo">Ano da planilha mestra</span>
          <select id="dgAno">${anos.map(a => `<option value="${a}"${a === ano ? " selected" : ""}>${a}</option>`).join("")}</select></label>
        <button type="button" class="btn-secundario" id="dgDeNovo">Conferir de novo</button>
      </div>
      <p class="dg-resumo" role="status">${resultado.length} planilha${resultado.length === 1 ? "" : "s"} na mestra:
        <span class="dg-selo dg-erro">${nErro} para corrigir</span> <span class="dg-selo dg-aviso">${nAviso} para conferir</span></p>
      <div class="table-responsive" tabindex="0" aria-label="Resultado por planilha">
      <table class="dg-tabela">
        <thead><tr><th>Linha</th><th>Chave</th><th>Para que serve</th><th>Situação</th><th>O que foi visto</th></tr></thead>
        <tbody>${resultado.map(r => { const s = dg_situacao(r); return `<tr>
          <td>${r.ordem}</td><td><strong>${dg_esc(r.chave)}</strong></td><td>${dg_esc(r.def?.desc || "—")}</td>
          <td><span class="dg-selo ${s.cls}">${s.txt}</span></td>
          <td class="dg-det">${r.info.length ? `<p>${dg_esc(r.info.join(" · "))}</p>` : ""}${r.problemas.length || r.avisos.length ? `<ul>${[...r.problemas, ...r.avisos].map(item).join("")}</ul>` : (r.ativo ? "<p>Abre pelo link, colunas e datas certas.</p>" : "")}</td></tr>`; }).join("")}
        </tbody></table></div>
      ${gerais.length ? `<h3 class="etp-sub">Planilha mestra e nomes entre planilhas</h3><ul class="dg-gerais">${gerais.map(g => `<li><span class="dg-onde">${dg_esc(g.onde)}</span> ${item(g).slice(4, -5)}</li>`).join("")}</ul>` : `<p class="dg-ok-msg">Nomes de professores e turmas batem entre horário, PROFESSORES e DESIGNACAO.</p>`}
      ${opcionaisFaltando.length ? `<details class="dg-opcionais"><summary>Planilhas opcionais não cadastradas em ${dg_esc(ano)} (${opcionaisFaltando.length})</summary>
        <p>O SAGA funciona sem elas, com os valores-padrão.</p><ul>${opcionaisFaltando.map(t => `<li>${dg_esc(t)}</li>`).join("")}</ul></details>` : ""}`;
    box.querySelector("#dgAno").onchange = e => { DG.ano = e.target.value; gerarTelaDiagnostico(); };
    box.querySelector("#dgDeNovo").onclick = () => gerarTelaDiagnostico();
    window.verificarRolagemTabelas?.();
}

function exportarDiagnosticoPDF() {
    if (!DG.resultado) { alert("Rode o diagnóstico antes de baixar o PDF."); return; }
    const { ano, resultado, gerais } = DG.resultado;
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, "DIAGNÓSTICO DAS PLANILHAS", [`Planilha mestra de ${ano} | conferido em ${DG.resultado.quando.toLocaleString("pt-BR")}`], { margem: 10 });
    const topo = cab();
    const estilo = {
        theme: "grid",
        styles: { fontSize: 7.5, cellPadding: 1.4, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela },
        margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior },
        didDrawPage: () => cab()
    };
    const txt = r => [...r.info.length ? [r.info.join(" · ")] : [], ...[...r.problemas, ...r.avisos].map(x => `• ${x.t}\n  Como corrigir: ${x.como}`)].join("\n") || "Abre pelo link, colunas e datas certas.";
    pdf.autoTable({ ...estilo, startY: topo,
        head: [["Linha", "Chave", "Para que serve", "Situação", "O que foi visto"]],
        body: resultado.map(r => [r.ordem, r.chave, r.def?.desc || "—", dg_situacao(r).txt, txt(r)]),
        columnStyles: { 0: { cellWidth: 12, halign: "center" }, 1: { cellWidth: 36, fontStyle: "bold" }, 2: { cellWidth: 52 }, 3: { cellWidth: 20, halign: "center", fontStyle: "bold" } },
        didParseCell: d => { if (d.section === "body" && d.column.index === 3) { const t = String(d.cell.raw); if (t === "Corrigir") d.cell.styles.textColor = [176, 0, 32]; else if (t === "Conferir") d.cell.styles.textColor = [150, 90, 0]; } }
    });
    if (gerais.length) pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 6,
        head: [["Onde", "O que foi visto", "Como corrigir"]], body: gerais.map(g => [g.onde, g.t, g.como || ""]),
        columnStyles: { 0: { cellWidth: 45, fontStyle: "bold" } } });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`DIAGNOSTICO DAS PLANILHAS - ${ano}`);
}

/* ---------- virada de ano ---------- */
function dg_viradaPassos(novo, anterior) {
    return [
        { id: "copiar", t: `Faça uma cópia de cada planilha de ${anterior} para ${novo} (Arquivo → Fazer uma cópia), no Drive do serviço.`, auto: null },
        { id: "mestra", t: `Inclua na planilha mestra as linhas de ${novo} com os links das cópias (Chave | ${novo} | link | SIM).`, auto: "mestra" },
        { id: "partilha", t: "Em cada cópia: Compartilhar → \"Qualquer pessoa com o link\" → Leitor. As cópias não herdam o compartilhamento.", auto: null },
        { id: "datas", t: `Preencha DATAS (semestres, recuperação, exames e fins de etapa) e FERIADOS de ${novo}.`, auto: null },
        { id: "sabados", t: `Preencha ${dg_modsDoAno().map(m => `SABADOS_${m}`).join(" e ") || "as abas SABADOS_<MODALIDADE>"} com os sábados letivos de ${novo} e o "referente a".`, auto: null },
        { id: "cursos", t: `Confira CURSOS, MARCACOES e MODALIDADES de ${novo} (copie do ano anterior e ajuste cursos novos, cores e marcações).`, auto: null },
        { id: "horario", t: `Nas planilhas de horário de ${novo}: apague as semanas de ${anterior} e cole a primeira semana do novo ano (datas na coluna A).`, auto: null },
        { id: "designacao", t: `Atualize DESIGNACAO (disciplina, professor, turma, CH) e PROFESSORES (entradas e saídas, PRD/PGD).`, auto: null },
        { id: "regras", t: "Revise REGRAS (horários especiais, textos de aula vaga, marcas [REC] e [EX]).", auto: null },
        { id: "matriz", t: `Cole o horário original de ${novo} em MATRIZ_INTEGRADO e MATRIZ_SUPERIOR (para o débito).`, auto: null },
        { id: "diag", t: `Rode o "Diagnóstico das planilhas" escolhendo ${novo} e corrija o que aparecer.`, auto: null },
        { id: "acesso", t: "Na planilha privada do Apps Script, aba Acesso: inclua professores novos e desative quem saiu.", auto: null },
        { id: "copia", t: "Confira se a cópia de segurança semanal está ativa (função instalarCopiaSeguranca no Apps Script).", auto: null }
    ];
}
function dg_viradaMarcas(novo) { try { return JSON.parse(localStorage.getItem("saga-virada-" + novo) || "{}"); } catch (e) { return {}; } }

function gerarTelaVirada() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">A virada de ano é exclusiva do DAPE.</p>`; return; }
    const anos = dg_anos();
    const maior = anos.length ? Math.max(...anos.map(Number)) : new Date().getFullYear();
    const opcoes = [...new Set([String(maior + 1), ...anos])].sort((a, b) => b - a);
    const alvo = String(new Date().getFullYear() + 1);
    const novo = DG.virada && opcoes.includes(DG.virada) ? DG.virada : (opcoes.includes(alvo) ? alvo : String(maior + 1));
    DG.virada = novo;
    const anterior = String(Number(novo) - 1);
    const linhas = dg_linhasDoAno(novo);
    const tem = k => linhas.some(l => l.chave === k && l.ativo);
    const marcas = dg_viradaMarcas(novo);
    const passos = dg_viradaPassos(novo, anterior);
    const feitos = passos.filter(p => p.auto === "mestra" ? DG_VIRADA.every(tem) || marcas[p.id] : marcas[p.id]).length;
    box.innerHTML = `
      <div class="rad-titulo"><strong>Virada de ano</strong> — preparar ${dg_esc(novo)}</div>
      <div class="dg-topo">
        <label class="campo" for="dgVirada"><span class="campo-rotulo">Ano a preparar</span>
          <select id="dgVirada">${opcoes.map(a => `<option value="${a}"${a === novo ? " selected" : ""}>${a}</option>`).join("")}</select></label>
      </div>
      <p class="rad-nota">Marque cada passo quando terminar. As marcas ficam guardadas neste navegador. O SAGA não altera nenhuma planilha: os passos são feitos no Drive.</p>
      <p class="dg-resumo" role="status"><strong>${feitos}</strong> de ${passos.length} passos concluídos.</p>
      <ol class="dg-passos">${passos.map(p => `<li><label class="dg-passo"><input type="checkbox" data-passo="${p.id}"${marcas[p.id] ? " checked" : ""}> <span>${dg_esc(p.t)}</span></label></li>`).join("")}</ol>
      <h3 class="etp-sub">Planilha mestra de ${dg_esc(novo)}</h3>
      <ul class="dg-chaves">${DG_VIRADA.map(k => `<li class="${tem(k) ? "dg-tem" : "dg-falta"}"><span class="dg-selo ${tem(k) ? "dg-ok" : (DG_CHAVES[k].obrig ? "dg-erro" : "dg-aviso")}">${tem(k) ? "Cadastrada" : (DG_CHAVES[k].obrig ? "Falta (obrigatória)" : "Falta")}</span> <strong>${k}</strong> — ${dg_esc(DG_CHAVES[k].desc)}</li>`).join("")}</ul>`;
    box.querySelector("#dgVirada").onchange = e => { DG.virada = e.target.value; gerarTelaVirada(); };
    box.querySelectorAll("[data-passo]").forEach(c => c.onchange = () => {
        const m = dg_viradaMarcas(novo); m[c.dataset.passo] = c.checked;
        try { localStorage.setItem("saga-virada-" + novo, JSON.stringify(m)); } catch (e) {}
        gerarTelaVirada();
        box.querySelector(`[data-passo="${c.dataset.passo}"]`)?.focus();
    });
}

function exportarViradaPDF() {
    const novo = DG.virada; if (!novo) { alert("Abra a virada de ano antes de baixar o PDF."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, `VIRADA DE ANO — PREPARAR ${novo}`, ["Lista de passos e planilhas da mestra"], { margem: 12 });
    const topo = cab();
    const marcas = dg_viradaMarcas(novo);
    const linhas = dg_linhasDoAno(novo);
    const estilo = { theme: "grid", styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 12, right: 12, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab() };
    pdf.autoTable({ ...estilo, startY: topo, head: [["Nº", "Passo", "Feito"]],
        body: dg_viradaPassos(novo, String(novo - 1)).map((p, i) => [i + 1, p.t, marcas[p.id] ? "Sim" : ""]),
        columnStyles: { 0: { cellWidth: 10, halign: "center" }, 2: { cellWidth: 16, halign: "center" } } });
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 6, head: [["Chave", "Para que serve", "Na mestra"]],
        body: DG_VIRADA.map(k => [k, DG_CHAVES[k].desc, linhas.some(l => l.chave === k && l.ativo) ? "Cadastrada" : "Falta"]) });
    pdfRodape(pdf, { margem: 12 });
    pdf.save(`VIRADA DE ANO - ${novo}`);
}

/* ---------- registro como tipos de relatório do DAPE ---------- */
function dg_registrarTipo(valor, rotulo, gerar, exportar) {
    const sel = document.getElementById("selectTipoRelatorio");
    if (sel && !sel.querySelector(`option[value="${valor}"]`)) sel.insertAdjacentHTML("beforeend", `<option value="${valor}">${rotulo}</option>`);
    const ajustar = () => {
        const o = document.querySelector(`#selectTipoRelatorio option[value="${valor}"]`);
        const dape = typeof cob_ehDape === "function" && cob_ehDape();
        if (o) { o.hidden = !dape; o.disabled = !dape; }
    };
    document.addEventListener("focusin", ajustar, true);
    document.addEventListener("click", ajustar, true);
    ajustar();
    const orig = { inicializar: window.inicializarRelatorio, gerar: window.gerarRelatorio, exportar: window.exportarRelatorioAcademicoPDF };
    window.inicializarRelatorio = function () {
        const s = document.getElementById("selectTipoRelatorio");
        if (s.value !== valor) { orig.inicializar(); return; }
        s.value = ""; orig.inicializar(); s.value = valor;
        Relatorio.tipo = valor;
        document.getElementById("relatorioContainer").style.display = "block";
        document.getElementById("relatorioPlaceholder").style.display = "none";
        gerar();
    };
    window.gerarRelatorio = function () { if (Relatorio.tipo === valor) { gerar(); return; } orig.gerar(); };
    window.exportarRelatorioAcademicoPDF = function () { if (Relatorio.tipo === valor) { exportar(); return; } orig.exportar(); };
}

(function instalarDiagnostico() {
    dg_registrarTipo("diagnostico", "Diagnóstico das planilhas (DAPE)", gerarTelaDiagnostico, exportarDiagnosticoPDF);
    dg_registrarTipo("virada", "Virada de ano (DAPE)", gerarTelaVirada, exportarViradaPDF);
})();
