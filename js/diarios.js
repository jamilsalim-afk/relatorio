/* =====================================================
   diarios.js — CONFERÊNCIA DE DIÁRIOS DO SUAP (v25, item L)
   Pedidos nº 113 e 126 a 132.

   Relatórios → "Conferência de diários (DAPE)"
   • o DAPE envia um ou vários PDFs de diário (de um ou vários professores)
   • o PRÓPRIO NAVEGADOR lê o PDF (pdf.js) e aproveita só o cabeçalho e o
     Registro de atividades; a frequência e tudo dos estudantes é
     descartado na hora: nada de estudante é guardado, mostrado ou enviado
   • compara com o horário do SAGA (o oficial):
       datas e quantidade de aulas; sábados ("referente a"); recuperação;
       eventos; trocas registradas; dias com dois registros; outro professor
       ou outra disciplina na célula; célula vaga; dia sem aula;
       aula do horário sem registro no diário; conteúdo vazio ou curto;
       aulas normais × CH; exame só pelo horário (o SUAP não registra)
   • com vários diários: diário faltando, repetido, de outro período e
     choque de registros do mesmo professor
   • parecer em PDF por professor; envio opcional por e-mail (prévia e
     confirmação) ao professor, à coordenação do curso e ao DAPE
   Frequência dos estudantes: fica para a próxima fase (nº 127/133).
===================================================== */

const DIA = { arquivos: [], diarios: [], recusados: [], profs: [], trocas: [], quando: null };
const DIA_PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
const dia_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dia_n = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const dia_min = h => { const m = String(h || "").match(/(\d{1,2})[:h](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const dia_hm = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dia_data = br => { const m = String(br || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
const DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/* ============ 1. leitura do PDF (só no navegador) ============ */
async function dia_pdfjs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await new Promise((ok, erro) => {
        const s = document.createElement("script");
        s.src = DIA_PDFJS + "pdf.min.js"; s.onload = ok; s.onerror = () => erro(new Error("Sem internet para abrir o leitor de PDF."));
        document.head.appendChild(s);
    });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = DIA_PDFJS + "pdf.worker.min.js";
    return window.pdfjsLib;
}
// itens de texto com posição; cada página é lida e descartada
async function dia_itens(dados, pdfjs) {
    const doc = await pdfjs.getDocument({ data: dados }).promise;
    const paginas = [];
    for (let p = 1; p <= doc.numPages; p++) {
        const tc = await (await doc.getPage(p)).getTextContent();
        paginas.push(tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] })));
    }
    try { doc.destroy(); } catch (e) {}
    return paginas;
}

/* ============ 2. interpretação: cabeçalho + Registro de atividades ============ */
const DIA_PARE = /^(INSTITUTO FEDERAL|.* - Código INEP|Rodovia|CNPJ|Página \d+ de|.*\(RO\), \d|\(Professor Principal\)|DIÁRIO DE CLASSE|Curso:|Diário:|Turma:|Aulas Previstas|Aulas Teóricas|Professor:|#|Matrícula|Data$|Nº Aulas|Nenhuma aula|Frequência$|Tipo de( Frequência)?$|Descrição da Aula)/i;
const DIA_TIPO = /^(Não Presencial|Presencial|Recuperação|Exame( Final)?|Dependência|Reposição)$/i;
function dia_interpretar(paginas) {
    const cab = {}, aulas = [];
    let etapa = "";
    paginas.forEach(itens => {
        // linhas (mesma altura) só para achar o cabeçalho; o resto é descartado
        const linhas = new Map();
        itens.forEach(i => { const k = Math.round(i.y / 2); (linhas.get(k) || linhas.set(k, []).get(k)).push(i); });
        const ordenadas = [...linhas.entries()].sort((a, b) => b[0] - a[0]).map(([, l]) => ({ y: l[0].y, t: l.sort((a, b) => a.x - b.x).map(i => i.s).join(" ") }));
        const etapas = [];
        ordenadas.forEach(({ y, t }) => {
            let m;
            if ((m = t.match(/DIÁRIO DE CLASSE\s*-\s*(.+)$/i))) etapas.push({ y, nome: m[1].trim() });
            else if (!cab.diario && (m = t.match(/^Diário:\s*(\d+)\s*-\s*([\w.]+)\s*-\s*(.+?)\s*-\s*([^-\[]+?)\s*\[([\d.,]+)\s*h\/(\d+)\s*Aulas\]/i)))
                Object.assign(cab, { diario: m[1], codigo: m[2], disciplina: m[3].trim(), nivel: m[4].trim(), horas: m[5], aulasCH: +m[6] });
            else if (!cab.turmaSuap && (m = t.match(/^Turma:\s*([\w.]+)\s*-\s*(.+?)\s*Ano\/Período:\s*(\d{4}\/\d)/i)))
                Object.assign(cab, { turmaCodigo: m[1], turmaSuap: m[2].trim(), periodo: m[3] });
            else if (!cab.previstas && (m = t.match(/Aulas Previstas:\s*(\d+)\s*aulas\s*Aulas Ministradas:\s*(\d+)/i)))
                Object.assign(cab, { previstas: +m[1], ministradas: +m[2] });
            else if (!cab.professor && (m = t.match(/^Professor:\s*(.+?)\s*\((\d+)\)/i)))
                Object.assign(cab, { professor: m[1].trim(), siape: m[2] });
            else if (!cab.curso && (m = t.match(/^Curso:\s*\((\d+)\)\s*(.+)$/i)))
                Object.assign(cab, { cursoCodigo: m[1], curso: m[2].trim() });
        });
        // Registro de atividades: cada data na coluna da esquerda é uma linha da tabela.
        // As células são centralizadas na vertical: cada texto vai para a linha cujo centro está mais perto.
        const datas = itens.filter(i => i.x < 70 && /^\d{2}\/\d{2}\/\d{4}$/.test(i.s)).sort((a, b) => b.y - a.y);
        const inicios = itens.filter(i => i.x < 100 && /^Início:/i.test(i.s));
        const centros = datas.map(d => {
            const ini = inicios.filter(i => i.y < d.y && d.y - i.y < 20).sort((a, b) => b.y - a.y)[0];
            return ini ? (d.y + ini.y) / 2 : d.y - 4;
        });
        const paradas = itens.filter(i => DIA_PARE.test(i.s)).map(i => i.y);
        // ordem de leitura: cabeçalhos de etapa e datas, de cima para baixo
        const eventos = [...etapas.map(e => ({ y: e.y, etapa: e.nome })), ...datas.map((d, k) => ({ y: d.y, k }))].sort((a, b) => b.y - a.y);
        eventos.forEach(ev => {
            if (ev.etapa) { etapa = ev.etapa; return; }
            const k = ev.k, d = datas[k], c = centros[k];
            const acima = k > 0 ? (centros[k - 1] + c) / 2 : Math.min(c + 60, ...paradas.filter(y => y > d.y + 2));
            const meia = acima - c;
            const abaixo = Math.max(k + 1 < datas.length ? (c + centros[k + 1]) / 2 : c - meia - 3, ...paradas.filter(y => y < c));
            const bloco = itens.filter(i => i !== d && i.y < acima && i.y > abaixo);
            const pega = re => { const it = bloco.find(i => re.test(i.s)); return it ? it.s.match(re)[1] : null; };
            const inicio = pega(/^Início:\s*(\d{1,2}:\d{2})/i);
            const teorica = +(pega(/^Teórica:\s*(\d+)/i) || 0), pratica = +(pega(/^Prática:\s*(\d+)/i) || 0);
            const tipoIt = bloco.filter(i => i.x > 150 && DIA_TIPO.test(i.s)).sort((a, b) => b.x - a.x)[0];
            const desc = bloco.filter(i => i.x > 150 && i !== tipoIt && !DIA_PARE.test(i.s) && !/^(Início|Teórica|Prática):/i.test(i.s))
                .sort((a, b) => b.y - a.y || a.x - b.x).map(i => i.s).join(" ").trim();
            aulas.push({ data: d.s, inicio, teorica, pratica, n: teorica + pratica, tipo: tipoIt ? tipoIt.s : "", descricao: desc, etapa });
        });
    });
    return { cab, aulas };
}

/* ============ 3. ligar o diário ao SAGA (turma, disciplina, professor) ============ */
function dia_modalidade(cab) {
    const t = dia_n(`${cab.nivel} ${cab.curso}`);
    return /GRADUA|BACHAREL|LICENCIA|TECNOLOGIA EM|SUPERIOR/.test(t) ? "SUPERIOR" : "INTEGRADO";
}
function dia_tokens(t) { return dia_n(t).replace(/[^A-Z0-9 ]/g, " ").split(" ").filter(w => w.length >= 3); }
function dia_parecido(a, b) {
    const ta = dia_tokens(a), tb = dia_tokens(b);
    if (!ta.length || !tb.length) return 0;
    const casa = ta.filter(x => tb.some(y => y.startsWith(x.slice(0, 5)) || x.startsWith(y.slice(0, 5)))).length;
    return casa / Math.max(ta.length, tb.length);
}
function dia_casarTurma(cab, mod) {
    const lista = mod === "SUPERIOR" ? (typeof turmasSuperior !== "undefined" ? turmasSuperior : []) : (typeof turmasIntegrado !== "undefined" ? turmasIntegrado : []);
    const suap = cab.turmaSuap || "";
    const compacto = t => dia_n(t).replace(/[^A-Z0-9]/g, "");
    const direto = lista.find(t => compacto(t) === compacto(suap));
    if (direto) return direto;
    const num = (suap.match(/\d+/) || [""])[0], letra = (suap.match(/^\s*\d+\s*([A-Z])\b/i) || [, ""])[1].toUpperCase();
    let melhor = null, nota = 0;
    lista.forEach(t => {
        if (num && (t.match(/\d+/) || [""])[0] !== num) return;
        let s = dia_parecido(suap.replace(/^\s*\d+\s*[ºª°]?\s*[A-Z]?\b/i, ""), t.replace(/^\s*\d+\s*[ºª°]?\s*(-\s*[A-Z]\s*-)?/i, ""));
        if (letra && new RegExp(`(^|[^A-Z])${letra}([^A-Z]|$)`).test(dia_n(t).replace(/^\d+/, ""))) s += 0.2;
        if (s > nota) { nota = s; melhor = t; }
    });
    return nota >= 0.4 ? melhor : null;
}
// nomes curtos do horário que são deste professor (pelo nome completo do diário)
function dia_professoresSaga(nomeCompleto) {
    const alvo = dia_n(nomeCompleto);
    const tokens = dia_tokens(nomeCompleto);
    return Object.keys(typeof INDEX_PROFESSOR !== "undefined" ? INDEX_PROFESSOR : {}).filter(curto => {
        const completo = typeof obterNomeCompletoProfessor === "function" ? obterNomeCompletoProfessor(curto) : curto;
        if (dia_n(completo) === alvo) return true;
        const tc = dia_tokens(completo);
        return tc.length >= 2 && tc[0] === tokens[0] && tc.slice(1).some(x => tokens.slice(1).includes(x));
    });
}
function dia_disciplinaDe(valor) { return typeof obterDisciplinaRelatorio === "function" ? obterDisciplinaRelatorio(valor) : String(valor).split(" - ")[0].trim(); }
function dia_casarDisciplina(cab, turma, curtos) {
    const daTurma = (typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).filter(a => dia_n(a.turma) === dia_n(turma) && a.valor && a.valor.includes(" - "));
    const conta = new Map();
    daTurma.forEach(a => {
        const d = dia_disciplinaDe(a.valor); if (!d) return;
        const prof = normalizarProfessor(String(a.valor).split(" - ").slice(1).join(" - "));
        const x = conta.get(d) || { d, prof: 0 };
        if (curtos.includes(prof)) x.prof++;
        conta.set(d, x);
    });
    let melhor = null, nota = 0;
    conta.forEach(x => { const s = dia_parecido(cab.disciplina, x.d) + (x.prof ? 0.5 : 0); if (s > nota) { nota = s; melhor = x.d; } });
    return nota >= 0.5 ? melhor : null;
}

/* ============ 4. conferência de um diário ============ */
function dia_linhasDoDia(mod, data) {
    const dados = typeof mod_dados === "function" ? mod_dados(mod) : (mod === "SUPERIOR" ? dadosSuperior : dadosIntegrado);
    return (dados || []).filter((r, i) => i > 0 && r[0] === data && /^\s*\d{1,2}:\d{2}/.test(r[1] || ""));
}
function dia_celula(mod, data, horario, turma) {
    const dados = typeof mod_dados === "function" ? mod_dados(mod) : (mod === "SUPERIOR" ? dadosSuperior : dadosIntegrado);
    const c = (dados[0] || []).findIndex(t => dia_n(t) === dia_n(turma));
    const linha = (dados || []).find((r, i) => i > 0 && r[0] === data && dia_min(r[1]) === dia_min(horario));
    return c >= 0 && linha ? String(linha[c] || "").trim() : "";
}
function dia_ehDesta(celula, disciplina, curtos) {
    return (typeof separarAulasJuntas === "function" ? separarAulasJuntas(celula) : [celula]).some(p =>
        dia_n(dia_disciplinaDe(p)) === dia_n(disciplina) && (!curtos.length || curtos.includes(normalizarProfessor(p.split(" - ").slice(1).join(" - ")))));
}
function dia_trocaEm(data, horario, turma) {
    return DIA.trocas.find(t => ["Aceita", "Lançada"].some(s => String(t.situacao || "").startsWith(s)) &&
        [[t.aula], [t.aulaColega]].some(([a]) => a && a.data === data && dia_min(a.horario) === dia_min(horario) && dia_n(a.turma) === dia_n(turma)));
}

function dia_conferir(d) {
    const { cab } = d;
    const mod = d.modalidade, turma = d.turma, disc = d.disciplina, curtos = d.curtos;
    const hoje = new Date(); hoje.setHours(23, 59, 59, 0);
    const p = [];   // pendências: { data, horario, tipo, texto, grave }
    const add = (data, horario, tipo, texto, grave = true) => p.push({ data, horario: horario || "", tipo, texto, grave });
    // período do diário
    const ano = (cab.periodo || "").slice(0, 4), sem = (cab.periodo || "").slice(-1);
    const semestres = (typeof CALENDARIO_LETIVO !== "undefined" && CALENDARIO_LETIVO[mod]?.semestres) || [];
    let ini = null, fim = null;
    if (mod === "SUPERIOR" && semestres[+sem - 1]) { ini = dia_data(semestres[+sem - 1].inicio); fim = dia_data(semestres[+sem - 1].fim); }
    const noPeriodo = data => { const x = dia_data(data); return x && x <= hoje && String(x.getFullYear()) === ano && (!ini || x >= ini) && (!fim || x <= fim); };

    // aulas do SAGA desta disciplina/turma (e deste professor, se achado)
    const saga = (typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).filter(a => dia_n(a.turma) === dia_n(turma) && noPeriodo(a.data) &&
        dia_n(dia_disciplinaDe(a.valor)) === dia_n(disc) && (!curtos.length || curtos.includes(normalizarProfessor(String(a.valor).split(" - ").slice(1).join(" - ")))));
    const sagaTipo = a => classificarTipoRelatorio(a.valor, null, a);
    const sagaExame = saga.filter(a => sagaTipo(a) === "EXAME");
    const sagaConta = saga.filter(a => sagaTipo(a) !== "EXAME");

    // aulas do diário, agrupadas por dia (dois registros no mesmo dia somam)
    const porDia = new Map();
    d.aulas.filter(a => noPeriodo(a.data) || dia_data(a.data) > hoje).forEach(a => (porDia.get(a.data) || porDia.set(a.data, []).get(a.data)).push(a));
    d.aulas.filter(a => dia_data(a.data) > hoje).forEach(a => add(a.data, a.inicio, "Data futura", "Aula registrada com data depois do dia da conferência."));
    const cobertos = new Set();
    porDia.forEach((lista, data) => {
        const dt = dia_data(data); if (!dt || dt > hoje) return;
        const linhas = dia_linhasDoDia(mod, data);
        const horariosDia = linhas.map(r => r[1]);
        // dia sem aula no SAGA
        if (typeof isFeriado === "function" && isFeriado(data)) add(data, "", "Dia sem aula", `Feriado no SAGA${typeof DESCRICAO_FERIADO !== "undefined" && DESCRICAO_FERIADO[data] ? ` (${DESCRICAO_FERIADO[data]})` : ""}.`);
        else if (dt.getDay() === 0) add(data, "", "Dia sem aula", "Domingo.");
        else if (dt.getDay() === 6 && typeof sabadosOficiais === "function" && sabadosOficiais(mod) && !sabadosOficiais(mod)[data]) add(data, "", "Dia sem aula", "Sábado que não é letivo no SAGA.");
        lista.forEach(a => {
            if (!a.descricao || a.descricao.replace(/\s/g, "").length < 15) add(data, a.inicio, "Conteúdo", a.descricao ? `Conteúdo muito curto: "${a.descricao}".` : "Conteúdo em branco.");
            if (!a.n) add(data, a.inicio, "Quantidade", "Registro sem número de aulas.");
            // células que o registro ocupa no horário
            let k = horariosDia.findIndex(h => dia_min(h) === dia_min(a.inicio));
            if (k < 0) {
                if (horariosDia.length) add(data, a.inicio, "Horário", `Início ${a.inicio} não existe no horário do SAGA desse dia.`);
                return;
            }
            const recDiario = /recupera/i.test(a.tipo);
            for (let j = 0; j < a.n; j++, k++) {
                const h = horariosDia[k];
                if (!h) { add(data, a.inicio, "Quantidade", `O registro tem ${a.n} aulas, mas o dia acaba antes no horário do SAGA.`); break; }
                cobertos.add(`${data}|${dia_min(h)}`);
                const cel = dia_celula(mod, data, h, turma);
                const ev = typeof eventoDaCelula === "function" ? eventoDaCelula(data, h, turma, mod) : null;
                if (dia_ehDesta(cel, disc, curtos)) {
                    const recSaga = sagaTipo({ valor: cel.split(/\s+\+\s+/).find(x => dia_n(x).includes(dia_n(disc))) || cel }) === "RECUPERAÇÃO";
                    if (recDiario !== recSaga) add(data, h, "Recuperação", recDiario ? "No diário é recuperação; no SAGA é aula normal." : "No SAGA é recuperação [REC]; no diário está como aula normal.", false);
                    if (ev && !ev.conta) add(data, h, "Evento", `Evento "${ev.nome}": no SAGA esta aula não conta.`);
                    continue;
                }
                const troca = dia_trocaEm(data, h, turma);
                if (troca) { add(data, h, "Troca registrada", `${troca.tipo || "Troca"} registrada no SAGA (${troca.solicitante || ""}${troca.colega ? " e " + troca.colega : ""}).`, false); continue; }
                if (ev && !ev.conta) { add(data, h, "Evento", `Evento "${ev.nome}" nesse horário: no SAGA não conta como aula.`); continue; }
                const vaga = !cel || (typeof classificarCelulaVaga === "function" && classificarCelulaVaga(cel, turma) !== null);
                if (vaga) add(data, h, "Horário vago", "No horário do SAGA esse horário está vago.");
                else {
                    const partes = (typeof separarAulasJuntas === "function" ? separarAulasJuntas(cel) : [cel]);
                    const outraDisc = partes.every(x => dia_n(dia_disciplinaDe(x)) !== dia_n(disc));
                    const nomeOutro = partes.map(x => { const [dd, ...pp] = x.split(" - "); const pr = pp.join(" - ").replace(/\[.*?\]/g, "").trim(); return `${dd.trim()}${pr ? ` – Prof. ${typeof obterNomeCompletoProfessor === "function" ? obterNomeCompletoProfessor(pr) : pr}` : ""}`; }).join(" + ");
                    add(data, h, outraDisc ? "Outro professor" : "Outra disciplina", `No horário do SAGA está ${nomeOutro}.`);
                }
            }
        });
        // quantidade do dia
        const nDiario = lista.reduce((s, a) => s + a.n, 0);
        const nSaga = sagaConta.filter(a => a.data === data).length;
        if (nDiario !== nSaga && nSaga > 0) add(data, "", "Quantidade", `Diário: ${nDiario} aula(s) no dia; SAGA: ${nSaga}.`);
        if (lista.length > 1) add(data, "", "Dois registros", `${lista.length} registros no mesmo dia (${lista.map(a => `${a.inicio}, ${a.n} aula(s)`).join("; ")}).`, false);
    });
    // aulas do horário sem registro no diário
    sagaConta.filter(a => !cobertos.has(`${a.data}|${dia_min(a.horario)}`)).forEach(a => {
        const t = sagaTipo(a);
        add(a.data, a.horario, "Sem registro", `Aula do horário do SAGA${t !== "NORMAL" && t !== "SÁBADO" ? ` (${t.toLowerCase()})` : ""} sem registro no diário.`);
    });
    // totais
    const normaisDiario = d.aulas.filter(a => noPeriodo(a.data) && !/recupera/i.test(a.tipo)).reduce((s, a) => s + a.n, 0);
    const recDiario = d.aulas.filter(a => noPeriodo(a.data) && /recupera/i.test(a.tipo)).reduce((s, a) => s + a.n, 0);
    const normaisSaga = sagaConta.filter(a => !["RECUPERAÇÃO"].includes(sagaTipo(a))).length;
    const recSaga = sagaConta.filter(a => sagaTipo(a) === "RECUPERAÇÃO").length;
    const totais = { previstas: cab.previstas || cab.aulasCH, ministradas: cab.ministradas, normaisDiario, recDiario, normaisSaga, recSaga, exameSaga: sagaExame.length };
    if (totais.ministradas != null && totais.previstas && totais.ministradas > totais.previstas) add("", "", "Carga horária", `O diário informa ${totais.ministradas} aulas ministradas para ${totais.previstas} previstas (${totais.ministradas - totais.previstas} a mais).`, false);
    if (normaisDiario !== normaisSaga) add("", "", "Carga horária", `Aulas normais até hoje: diário ${normaisDiario}, SAGA ${normaisSaga}.`);
    p.sort((a, b) => (dia_data(a.data) || 0) - (dia_data(b.data) || 0) || (dia_min(a.horario) || 0) - (dia_min(b.horario) || 0));
    return { pendencias: p, totais };
}

/* ============ 5. vários diários: faltando, repetido, outro período, choque ============ */
function dia_conferirConjunto() {
    const profs = new Map();
    DIA.diarios.forEach(d => {
        const k = dia_n(d.cab.professor || "SEM PROFESSOR");
        const g = profs.get(k) || { nome: d.cab.professor || "Professor não identificado", siape: d.cab.siape, curtos: d.curtos, diarios: [], gerais: [] };
        g.diarios.push(d); profs.set(k, g);
    });
    const ano = String(typeof anoSelecionado !== "undefined" ? anoSelecionado : new Date().getFullYear());
    profs.forEach(g => {
        const vistos = new Map();
        g.diarios.forEach(d => {
            if (vistos.has(d.cab.diario)) g.gerais.push({ tipo: "Arquivo repetido", texto: `O diário ${d.cab.diario} foi enviado mais de uma vez (${d.arquivo} e ${vistos.get(d.cab.diario)}).` });
            vistos.set(d.cab.diario, d.arquivo);
            if (d.cab.periodo && !d.cab.periodo.startsWith(ano)) g.gerais.push({ tipo: "Outro período", texto: `${d.cab.disciplina} (${d.cab.turmaSuap}) é de ${d.cab.periodo}; o SAGA está aberto em ${ano}.` });
        });
        // choque: o mesmo professor com aula registrada na mesma data e horário em dois diários
        const ocupado = new Map();
        g.diarios.forEach(d => d.aulas.forEach(a => {
            const k = `${a.data}|${dia_min(a.inicio)}`;
            const outro = ocupado.get(k);
            if (outro && outro !== d && outro.cab.diario !== d.cab.diario) g.gerais.push({ tipo: "Choque de registros", texto: `${a.data}, ${a.inicio}: registrado em ${outro.cab.disciplina} (${outro.cab.turmaSuap}) e em ${d.cab.disciplina} (${d.cab.turmaSuap}).` });
            else ocupado.set(k, d);
        }));
        // diário faltando: disciplina/turma do professor no SAGA sem PDF enviado
        const enviados = new Set(g.diarios.filter(d => d.turma && d.disciplina).map(d => `${dia_n(d.turma)}|${dia_n(d.disciplina)}`));
        // só cobra modalidades/períodos dos diários enviados (Integrado: ano; Superior: o semestre do diário)
        const cobertos = new Set(g.diarios.map(d => d.modalidade === "SUPERIOR" ? `SUPERIOR|${d.cab.periodo}` : "INTEGRADO"));
        const cobre = a => { const m = typeof evt_modalidadeDaTurma === "function" ? evt_modalidadeDaTurma(a.turma) : "INTEGRADO";
            return m === "SUPERIOR" ? cobertos.has(`SUPERIOR|${typeof tur_periodoDaData === "function" ? tur_periodoDaData(a.data, m) : ""}`) : cobertos.has("INTEGRADO"); };
        const doSaga = new Map(), hoje = new Date();
        (g.curtos || []).forEach(c => (INDEX_PROFESSOR[c] || []).forEach(a => {
            const dt = dia_data(a.data); if (!dt || dt > hoje || String(dt.getFullYear()) !== ano || !cobre(a)) return;
            const disc = dia_disciplinaDe(a.valor); if (!disc || (typeof ehAulaValida === "function" && !ehAulaValida(a.valor))) return;
            const k = `${dia_n(a.turma)}|${dia_n(disc)}`;
            if (!enviados.has(k)) doSaga.set(k, `${disc} – ${a.turma}`);
        }));
        doSaga.forEach(t => g.gerais.push({ tipo: "Diário faltando", texto: `${t}: está no horário do SAGA, mas o diário não foi enviado.` }));
    });
    DIA.profs = [...profs.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/* ============ 6. tela ============ */
function gerarTelaDiarios() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">A conferência de diários é exclusiva do DAPE.</p>`; return; }
    box.innerHTML = `
      <div class="rad-titulo"><strong>Conferência de diários do SUAP</strong></div>
      <p class="rad-nota">Envie os PDFs dos diários (pode ser vários de uma vez, de um ou de vários professores). O PDF é lido aqui mesmo, no seu navegador:
        só o cabeçalho e o Registro de atividades são usados; a frequência e os dados dos estudantes são descartados e nunca saem deste computador.</p>
      <label class="dia-soltar" for="diaArquivos" id="diaSoltar">
        <svg class="icone" aria-hidden="true" focusable="false"><use href="#i-download"/></svg>
        <span><strong>Escolher os PDFs dos diários</strong><br><small>ou arraste os arquivos para cá</small></span>
        <input type="file" id="diaArquivos" accept="application/pdf,.pdf" multiple>
      </label>
      <div id="diaResultado" aria-live="polite"></div>`;
    const inp = box.querySelector("#diaArquivos"), zona = box.querySelector("#diaSoltar");
    inp.onchange = () => dia_processar([...inp.files]);
    ["dragover", "dragenter"].forEach(e => zona.addEventListener(e, ev => { ev.preventDefault(); zona.classList.add("arrastando"); }));
    ["dragleave", "drop"].forEach(e => zona.addEventListener(e, () => zona.classList.remove("arrastando")));
    zona.addEventListener("drop", ev => { ev.preventDefault(); dia_processar([...ev.dataTransfer.files]); });
    if (DIA.profs.length) dia_render();
}

async function dia_processar(arquivos) {
    const res = document.getElementById("diaResultado");
    arquivos = arquivos.filter(Boolean);
    if (!arquivos.length) return;
    DIA.diarios = []; DIA.recusados = []; DIA.quando = new Date();
    res.innerHTML = `<div class="relatorio-placeholder" role="status">Lendo ${arquivos.length} arquivo(s)…</div>`;
    let pdfjs;
    try { pdfjs = await dia_pdfjs(); } catch (e) { res.innerHTML = `<p class="ch-aviso">${dia_esc(e.message)}</p>`; return; }
    try { const t = await window.apiAreaRestrita?.("trocaListar"); DIA.trocas = t?.ok ? (t.todas || []) : []; } catch (e) { DIA.trocas = []; }
    for (const [i, f] of arquivos.entries()) {
        res.querySelector("[role=status]") && (res.querySelector("[role=status]").textContent = `Lendo ${i + 1} de ${arquivos.length}: ${f.name}…`);
        try {
            if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") throw new Error("não é PDF");
            const paginas = await dia_itens(new Uint8Array(await f.arrayBuffer()), pdfjs);
            const { cab, aulas } = dia_interpretar(paginas);
            paginas.length = 0;   // descarta o texto lido (inclui a frequência)
            if (!cab.diario || !cab.turmaSuap) throw new Error("não parece um diário de classe do SUAP");
            const modalidade = dia_modalidade(cab);
            const curtos = dia_professoresSaga(cab.professor || "");
            const turma = dia_casarTurma(cab, modalidade);
            const disciplina = turma ? dia_casarDisciplina(cab, turma, curtos) : null;
            const d = { arquivo: f.name, cab, aulas, modalidade, curtos, turma, disciplina };
            if (turma && disciplina) Object.assign(d, dia_conferir(d));
            DIA.diarios.push(d);
        } catch (e) { DIA.recusados.push({ arquivo: f.name, motivo: e.message }); }
    }
    dia_conferirConjunto();
    dia_render();
}

function dia_render() {
    const res = document.getElementById("diaResultado"); if (!res) return;
    const graves = d => (d.pendencias || []).filter(p => p.grave).length;
    res.innerHTML = `
      <p class="dg-resumo" role="status">${DIA.diarios.length} diário(s) de ${DIA.profs.length} professor(es) conferido(s) em ${DIA.quando.toLocaleString("pt-BR")}.
        ${DIA.recusados.length ? `<span class="dg-selo dg-erro">${DIA.recusados.length} arquivo(s) recusado(s)</span>` : ""}</p>
      ${DIA.recusados.length ? `<ul class="dg-gerais">${DIA.recusados.map(r => `<li><strong>${dia_esc(r.arquivo)}</strong>: ${dia_esc(r.motivo)}.</li>`).join("")}</ul>` : ""}
      ${DIA.profs.map((g, gi) => `
        <section class="dia-prof" aria-labelledby="diaProf${gi}">
          <h3 class="etp-sub" id="diaProf${gi}">${dia_esc(g.nome)}${g.siape ? ` <small>(SIAPE ${dia_esc(g.siape)})</small>` : ""}</h3>
          <div class="comp-acoes dia-acoes"><button type="button" class="btn-secundario" data-pdf="${gi}">Baixar PDF do parecer</button>
            <button type="button" class="btn-pdf" data-email="${gi}">Enviar parecer por e-mail</button></div>
          <p class="rad-nota" id="diaEnviado${gi}">${g.enviadoEm ? `Último parecer enviado em ${dia_esc(g.enviadoEm)}.` : ""}</p>
          ${g.gerais.length ? `<ul class="dg-gerais">${g.gerais.map(x => `<li><span class="dg-onde">${dia_esc(x.tipo)}</span> ${dia_esc(x.texto)}</li>`).join("")}</ul>` : ""}
          ${g.diarios.map((d, di) => {
            const ok = d.turma && d.disciplina;
            const t = d.totais || {};
            return `<details class="dia-diario"${graves(d) ? " open" : ""}>
              <summary><strong>${dia_esc(d.cab.disciplina)}</strong> — ${dia_esc(d.cab.turmaSuap)} · diário ${dia_esc(d.cab.diario)} (${dia_esc(d.cab.periodo)})
                ${!ok ? `<span class="dg-selo dg-erro">Não identificado no SAGA</span>` : graves(d) ? `<span class="dg-selo dg-aviso">${graves(d)} pendência(s)</span>` : `<span class="dg-selo dg-ok">Confere</span>`}</summary>
              <p class="rad-nota">No SAGA: ${ok ? `${dia_esc(d.disciplina)} · ${dia_esc(d.turma)}` : "—"} ·
                <label for="diaTur${gi}_${di}" class="sr-only">Turma no SAGA</label><select id="diaTur${gi}_${di}" data-tur="${gi}|${di}">${["", ...(d.modalidade === "SUPERIOR" ? turmasSuperior : turmasIntegrado)].map(x => `<option${x === d.turma ? " selected" : ""} value="${dia_esc(x)}">${dia_esc(x || "Escolher a turma")}</option>`).join("")}</select>
                <label for="diaDis${gi}_${di}" class="sr-only">Disciplina no SAGA</label><select id="diaDis${gi}_${di}" data-dis="${gi}|${di}">${["", ...dia_disciplinasDaTurma(d.turma)].map(x => `<option${x === d.disciplina ? " selected" : ""} value="${dia_esc(x)}">${dia_esc(x || "Escolher a disciplina")}</option>`).join("")}</select></p>
              ${ok ? `<p class="rad-nota">Aulas normais até hoje: diário <strong>${t.normaisDiario}</strong> · SAGA <strong>${t.normaisSaga}</strong> · Recuperação: diário ${t.recDiario} · SAGA ${t.recSaga}
                · Exame no SAGA: ${t.exameSaga} (o SUAP não registra aula de exame) · CH do diário: ${t.previstas ?? "—"} previstas, ${t.ministradas ?? "—"} ministradas.</p>
              ${d.pendencias.length ? `<div class="table-responsive" tabindex="0" aria-label="Pendências do diário ${dia_esc(d.cab.diario)}"><table class="dg-tabela"><thead><tr><th>Data</th><th>Horário</th><th>Situação</th><th>O que foi visto</th></tr></thead>
                <tbody>${d.pendencias.map(x => `<tr class="${x.grave ? "" : "dia-info"}"><td>${dia_esc(x.data ? `${x.data} (${DIA_SEMANA[dia_data(x.data)?.getDay()] || ""})` : "—")}</td><td>${dia_esc(x.horario || "—")}</td><td><strong>${dia_esc(x.tipo)}</strong></td><td>${dia_esc(x.texto)}</td></tr>`).join("")}</tbody></table></div>`
                : `<p class="dg-ok-msg">Datas, horários e quantidades conferem com o horário do SAGA.</p>`}` : `<p class="ch-aviso">Escolha a turma e a disciplina do SAGA acima para conferir este diário.</p>`}
            </details>`; }).join("")}
        </section>`).join("")}`;
    res.querySelectorAll("[data-tur],[data-dis]").forEach(s => s.onchange = () => {
        const [gi, di] = (s.dataset.tur || s.dataset.dis).split("|").map(Number);
        const d = DIA.profs[gi].diarios[di];
        if (s.dataset.tur) { d.turma = s.value || null; d.disciplina = d.turma ? dia_casarDisciplina(d.cab, d.turma, d.curtos) : null; }
        else d.disciplina = s.value || null;
        delete d.pendencias; delete d.totais;
        if (d.turma && d.disciplina) Object.assign(d, dia_conferir(d));
        dia_conferirConjunto(); dia_render();
    });
    res.querySelectorAll("[data-pdf]").forEach(b => b.onclick = () => dia_pdf([DIA.profs[+b.dataset.pdf]]).save(dia_nomeArquivo(DIA.profs[+b.dataset.pdf])));
    res.querySelectorAll("[data-email]").forEach(b => b.onclick = () => dia_previaEmail(+b.dataset.email, b));
    window.verificarRolagemTabelas?.();
}
function dia_disciplinasDaTurma(turma) {
    if (!turma) return [];
    return [...new Set((typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).filter(a => dia_n(a.turma) === dia_n(turma)).map(a => dia_disciplinaDe(a.valor)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
const dia_nomeArquivo = g => `PARECER DIARIOS - ${dia_n(g.nome)} - ${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`;

/* ============ 7. PDF do parecer (sem dado de estudante) ============ */
function dia_pdf(profs) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    let titulo = "";
    const cab = () => pdfCabecalho(pdf, "PARECER — CONFERÊNCIA DE DIÁRIOS", [titulo, `Conferido em ${DIA.quando.toLocaleString("pt-BR")} | horário do SAGA = referência oficial`], { margem: 10 });
    const estilo = { theme: "grid", styles: { fontSize: 7.5, cellPadding: 1.3, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 10, right: 10, top: pdfAlturaCabecalho(2), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab() };
    profs.forEach((g, i) => {
        if (i) pdf.addPage();
        titulo = `Professor(a): ${g.nome}${g.siape ? ` (SIAPE ${g.siape})` : ""}`;
        const topo = cab();
        pdf.autoTable({ ...estilo, startY: topo, head: [["Diário", "Disciplina", "Turma (SUAP / SAGA)", "Período", "Normais: diário × SAGA", "REC: diário × SAGA", "Exame no SAGA", "CH prevista / ministrada", "Pendências"]],
            body: g.diarios.map(d => { const t = d.totais || {};
                return [d.cab.diario, d.cab.disciplina, `${d.cab.turmaSuap} / ${d.turma || "não identificada"}`, d.cab.periodo, d.totais ? `${t.normaisDiario} × ${t.normaisSaga}` : "—",
                    d.totais ? `${t.recDiario} × ${t.recSaga}` : "—", d.totais ? t.exameSaga : "—", `${t.previstas ?? d.cab.previstas ?? "—"} / ${t.ministradas ?? d.cab.ministradas ?? "—"}`,
                    d.pendencias ? d.pendencias.filter(p => p.grave).length : "—"]; }),
            columnStyles: { 0: { cellWidth: 16 }, 4: { halign: "center" }, 5: { halign: "center" }, 6: { halign: "center" }, 7: { halign: "center" }, 8: { halign: "center", fontStyle: "bold" } } });
        if (g.gerais.length) pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 4, head: [["Conferência entre os diários", "O que foi visto"]], body: g.gerais.map(x => [x.tipo, x.texto]), columnStyles: { 0: { cellWidth: 45, fontStyle: "bold" } } });
        g.diarios.filter(d => d.pendencias && d.pendencias.length).forEach(d => {
            pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 5,
                head: [[{ content: `${d.cab.disciplina} — ${d.cab.turmaSuap} (diário ${d.cab.diario})`, colSpan: 4, styles: { halign: "left" } }], ["Data", "Horário", "Situação", "O que foi visto"]],
                body: d.pendencias.map(x => [x.data ? `${x.data} (${DIA_SEMANA[dia_data(x.data)?.getDay()] || ""})` : "—", x.horario || "—", x.tipo, x.texto]),
                columnStyles: { 0: { cellWidth: 30 }, 1: { cellWidth: 24 }, 2: { cellWidth: 32, fontStyle: "bold" } },
                didParseCell: c => { if (c.section === "body" && d.pendencias[c.row.index] && !d.pendencias[c.row.index].grave) c.cell.styles.textColor = [90, 100, 95]; } });
        });
        pdf.setFontSize(7.5); pdf.setTextColor(90);
        const y = Math.min(pdf.lastAutoTable.finalY + 6, pdf.internal.pageSize.getHeight() - PDF_PADRAO.margemInferior - 6);
        pdf.text("Exame: o SUAP não registra aula de exame; o exame é conferido só pelo horário do SAGA. Este parecer não contém dados de estudantes.", 10, y);
    });
    pdfRodape(pdf, { margem: 10 });
    return pdf;
}
function exportarDiariosPDF() {
    if (!DIA.profs.length) { alert("Envie e confira os diários antes de baixar o PDF."); return; }
    dia_pdf(DIA.profs).save(`PARECER DIARIOS - ${new Date().toLocaleDateString("pt-BR").replace(/\//g, "-")}.pdf`);
}

/* ============ 8. envio por e-mail (prévia + confirmação) ============ */
async function dia_previaEmail(gi, botao) {
    const g = DIA.profs[gi];
    const turmas = g.diarios.map(d => d.turma || d.cab.turmaSuap);
    const r = await window.apiAreaRestrita?.("parecerDestinatarios", { professores: [{ nome: g.nome, siape: g.siape, turmas }] });
    if (!r || !r.ok) { alert(r?.erro || "A área restrita não respondeu."); return; }
    const dest = r.professores[0] || { email: "", coord: [] };
    const nPend = g.diarios.reduce((s, d) => s + (d.pendencias || []).filter(p => p.grave).length, 0) + g.gerais.length;
    const msg = `Prezado(a) professor(a) ${g.nome},\n\nSegue em anexo o parecer da conferência dos seus diários do SUAP com o horário do SAGA (referência oficial), feita em ${DIA.quando.toLocaleDateString("pt-BR")}.\n\n` +
        (nPend ? `Foram encontradas ${nPend} pendência(s). Por favor, confira o parecer e regularize o diário no SUAP; dúvidas, procure a coordenação do curso ou o DAPE.` : "Os diários conferem com o horário do SAGA. Obrigado!") +
        `\n\nDiários conferidos:\n${g.diarios.map(d => `• ${d.cab.disciplina} – ${d.cab.turmaSuap} (diário ${d.cab.diario})`).join("\n")}`;
    let dlg = document.getElementById("dialogoParecer");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "dialogoParecer"; dlg.className = "a11y-dialogo dialogo-login dem-dialogo"; dlg.setAttribute("aria-labelledby", "parTitulo"); document.body.appendChild(dlg); dlg.addEventListener("close", () => dlg.__volta?.focus()); }
    dlg.__volta = botao;
    const caixa = (id, email, rot, marcado) => `<label class="dg-passo"><input type="checkbox" data-email="${dia_esc(email)}" data-papel="${id}"${marcado ? " checked" : ""}${email ? "" : " disabled"}> <span>${rot}: ${email ? dia_esc(email) : "<em>sem e-mail cadastrado</em>"}</span></label>`;
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="parTitulo">Enviar parecer — ${dia_esc(g.nome)}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <fieldset class="tur-estados"><legend>Quem recebe</legend>
          ${caixa("prof", dest.email, "Professor(a)", !!dest.email)}
          ${dest.coord.map(c => caixa("coord", c.email, `Coordenação ${c.curso}${c.nome ? ` (${c.nome})` : ""}`, true)).join("") || `<p class="rad-nota">Nenhuma coordenação cadastrada para estas turmas (aba Coordenadores).</p>`}
          ${r.dape.map(e => caixa("dape", e, "DAPE", true)).join("")}
        </fieldset>
        <label class="campo" for="parAssunto"><span class="campo-rotulo">Assunto</span><input id="parAssunto" value="Parecer da conferência de diários — ${dia_esc(g.nome)}"></label>
        <label class="campo" for="parMsg"><span class="campo-rotulo">Mensagem</span><textarea id="parMsg" rows="9">${dia_esc(msg)}</textarea></label>
        <p class="rad-nota">Anexo: ${dia_esc(dia_nomeArquivo(g))} (sem dados de estudantes). E-mails que o Google ainda permite hoje: ${r.cota}.</p>
        <p class="ch-aviso" id="parErro" role="alert" hidden></p>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Cancelar</button><button type="button" class="btn-pdf" id="parEnviar">Confirmar e enviar</button></div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    dlg.querySelector("#parEnviar").onclick = async () => {
        const marcados = [...dlg.querySelectorAll("input[data-email]:checked")].filter(x => !x.disabled && /@/.test(x.dataset.email));
        const para = marcados.filter(x => x.dataset.papel === "prof").map(x => x.dataset.email);
        const cc = marcados.filter(x => x.dataset.papel !== "prof").map(x => x.dataset.email);
        const er = dlg.querySelector("#parErro");
        if (!para.length && !cc.length) { er.hidden = false; er.textContent = "Marque pelo menos um destinatário."; return; }
        const bt = dlg.querySelector("#parEnviar"); bt.disabled = true; bt.textContent = "Enviando…";
        const pdfBase64 = dia_pdf([g]).output("datauristring").split(",")[1];
        const res = await window.apiAreaRestrita("parecerEnviar", { professor: g.nome, para: para.length ? para : cc.slice(0, 1), cc: para.length ? cc : cc.slice(1),
            assunto: dlg.querySelector("#parAssunto").value, mensagem: dlg.querySelector("#parMsg").value, pdfBase64, nomeArquivo: dia_nomeArquivo(g),
            diarios: g.diarios.map(d => d.cab.diario).join(", "), pendencias: String(nPend) });
        bt.disabled = false; bt.textContent = "Confirmar e enviar";
        if (!res || !res.ok) { er.hidden = false; er.textContent = res?.erro || "Não foi possível enviar."; return; }
        g.enviadoEm = res.enviadoEm;
        dlg.close();
        const p = document.getElementById(`diaEnviado${gi}`); if (p) p.textContent = `Último parecer enviado em ${res.enviadoEm}.`;
        window.avisarLeitor?.("Parecer enviado.");
    };
    dlg.showModal();
}

if (typeof module !== "undefined") module.exports = { dia_interpretar };   // testes no Node
else (function instalarDiarios() {
    if (typeof dg_registrarTipo === "function") dg_registrarTipo("diarios", "Conferência de diários (DAPE)", gerarTelaDiarios, exportarDiariosPDF);
})();
