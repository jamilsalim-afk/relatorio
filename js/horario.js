/* ======================================================
   🔥 "QUERO VER APENAS OS SÁBADOS"
   Em vez de uma aba própria, a aba Horários reaproveita
   a mesma tabela e o mesmo PDF: só troca os dias exibidos.
====================================================== */

function apenasSabados() {
    return !!document.getElementById('apenasSabados')?.checked;
}

// sábado letivo = tem ao menos uma aula prevista
// (célula só com reposição [R], extra [+] ou * não conta;
//  mesma regra usada no dashboard)
function ehSabadoLetivo(linhas) {
    const cab = dadosGlobais[0] || [];
    return linhas.some(r => {
        for (let c = 2; c < r.length; c++) {
            const val = (r[c] || "").trim();
            if (!val) continue;
            const v = normalizarTexto(val);
            if (v === normalizarTexto(cab[c] || "")) continue;
            if (v.includes("INTERVALO") || v.includes("[+]") || v.includes("[R]") || v === "*") continue;
            return true;
        }
        return false;
    });
}

// "07:30 - 08:20" → pode quebrar depois do traço ("07:30 –" / "08:20")
function horarioQuebravel(h) {
    return String(h || "").replace(/\s*-\s*/, " –<wbr> ");
}

// cor de curso que o SAGA ainda não conhece (outra instituição)
function estiloCursoAuto(turma, cabecalho) {
    const c = getCursoInfo(turma);
    if (!c.auto) return "";
    return `background-color:rgb(${c.rgb.join(",")});color:#1d1d1d;` +
        (cabecalho ? `border-top-color:rgb(${c.forte.join(",")})` : "");
}

// semestre pela data (1º até 15/07; 2º a partir de 16/07),
// a mesma divisão usada na RAD e nos relatórios
function semestreDaDataHorario(dia) {
    const [d, m] = dia.split('/').map(Number);
    const c = typeof corteDoSemestre === "function" ? corteDoSemestre() : { d: 15, m: 7 };
    return (m < c.m || (m === c.m && d <= c.d)) ? 1 : 2;
}

// Superior + só sábados: mostra um semestre por vez
function semestreSabadosAtivo() {
    const mod = document.getElementById('selectModalidade')?.value;
    if (!apenasSabados() || mod !== "SUPERIOR") return null;
    const sel = document.getElementById('semestreSabados');
    if (sel && !sel.dataset.iniciado) {
        sel.value = String(semestreDaDataHorario(new Date().toLocaleDateString('pt-BR')));
        sel.dataset.iniciado = "1";
    }
    return Number(sel?.value || 1);
}

/* "SÁBADO - 30/01/2026 - REFERENTE A TERÇA-FEIRA"
   1º) se alguma célula do sábado trouxer "REFERENTE A <DIA>", vale o escrito;
   2º) senão, compara as aulas do sábado com os dias úteis das 3 semanas
       antes e depois: o dia da semana mais parecido (≥ 50% das aulas
       iguais, no mesmo horário e turma) é a referência. */
const NOMES_DIAS_REF = ["DOMINGO", "SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA", "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO"];

function referenciaDoSabado(dia, linhas) {
    const [d, m, a] = dia.split('/').map(Number);
    const data = new Date(a, m - 1, d);
    if (data.getDay() !== 6) return null;

    // 0º) planilha oficial de sábados (chave SABADOS na planilha mestra)
    const oficial = typeof referenciaOficialSabado === "function" ? referenciaOficialSabado(dia) : undefined;
    if (oficial !== undefined) return oficial;

    // 1º) escrito na planilha
    for (const r of linhas) {
        for (let c = 1; c < r.length; c++) {
            const v = normalizarTexto(r[c] || "");
            const achou = v.match(/REFERENTE (?:A|AO|À) (SEGUNDA|TERCA|QUARTA|QUINTA|SEXTA)/);
            if (achou) {
                const i = ["SEGUNDA", "TERCA", "QUARTA", "QUINTA", "SEXTA"].indexOf(achou[1]) + 1;
                return NOMES_DIAS_REF[i];
            }
        }
    }

    // 2º) comparação com os dias úteis próximos
    const limpa = v => normalizarTexto(String(v || "").replace(/\[.*?\]/g, "").replace(/\*/g, ""));
    const aulasSab = [];
    linhas.forEach(r => {
        for (let c = 2; c < r.length; c++) {
            if (ehAulaValida(r[c])) aulasSab.push([normalizarTexto(r[1]), c, limpa(r[c])]);
        }
    });
    if (aulasSab.length < 3) return null;

    const todosDias = {};
    Object.values(semanasAgrupadas).forEach(s => Object.assign(todosDias, s.dias));

    const melhorPorDia = {};
    for (let k = -21; k <= 21; k++) {
        const outro = new Date(data); outro.setDate(outro.getDate() + k);
        const wd = outro.getDay();
        if (wd < 1 || wd > 5) continue;
        const ls = todosDias[outro.toLocaleDateString('pt-BR')];
        if (!ls) continue;
        const porHorario = {};
        ls.forEach(r => { porHorario[normalizarTexto(r[1])] = r; });
        const iguais = aulasSab.filter(([h, c, v]) => porHorario[h] && limpa(porHorario[h][c]) === v).length;
        const nota = iguais / aulasSab.length;
        melhorPorDia[wd] = Math.max(melhorPorDia[wd] || 0, nota);
    }

    const [wd, nota] = Object.entries(melhorPorDia).sort((x, y) => y[1] - x[1])[0] || [];
    return nota >= 0.5 ? NOMES_DIAS_REF[Number(wd)] : null;
}

// título do dia: "SÁBADO - 30/01/2026 - REFERENTE A TERÇA-FEIRA"
function tituloDoDia(dia, linhas) {
    const [d, m, a] = dia.split('/').map(Number);
    const nome = NOMES_DIAS_REF[new Date(a, m - 1, d).getDay()];
    const ref = referenciaDoSabado(dia, linhas || []);
    return ref ? `${nome} - ${dia} - REFERENTE A ${ref}` : `${nome} - ${dia}`;
}

// todos os sábados letivos do ano, em ordem
function sabadosLetivos() {
    const dias = {};
    Object.keys(semanasAgrupadas).forEach(sem => {
        Object.entries(semanasAgrupadas[sem].dias).forEach(([dia, linhas]) => {
            const [d, m, a] = dia.split('/').map(Number);
            const semFiltro = semestreSabadosAtivo();
            if (semFiltro && semestreDaDataHorario(dia) !== semFiltro) return;
            const ehSabado = new Date(a, m - 1, d).getDay() === 6;
            const letivo = (typeof SABADOS_OFICIAIS !== "undefined" && SABADOS_OFICIAIS)
                ? Object.prototype.hasOwnProperty.call(SABADOS_OFICIAIS, dia)   // planilha oficial manda
                : ehSabadoLetivo(linhas);
            if (ehSabado && letivo) {
                dias[dia] = linhas;
            }
        });
    });
    const ordenados = {};
    Object.keys(dias)
        .sort((x, y) => {
            const [d1, m1, a1] = x.split('/').map(Number);
            const [d2, m2, a2] = y.split('/').map(Number);
            return new Date(a1, m1 - 1, d1) - new Date(a2, m2 - 1, d2);
        })
        .forEach(k => { ordenados[k] = dias[k]; });
    return ordenados;
}

// dias exibidos na tela e no PDF
function obterDiasHorario() {
    if (apenasSabados()) return sabadosLetivos();
    const sem = document.getElementById('selectSemana').value;
    return semanasAgrupadas[sem]?.dias || {};
}

// ===== item K: "Quero ver apenas as aulas vagas" =====
function apenasVagas() {
    return !!document.getElementById('apenasVagas')?.checked;
}

function alternarApenasVagas() {
    const marcado = apenasVagas();
    // sábado não tem aula vaga: as duas caixas não ficam marcadas juntas
    const sab = document.getElementById('apenasSabados');
    if (marcado && sab?.checked) { sab.checked = false; alternarApenasSabados(true); }
    if (typeof limparPainelAlteracoes === "function") limparPainelAlteracoes();
    renderizarTabela();
    window.avisarLeitor?.(marcado ? "Mostrando apenas as aulas vagas da semana" : "Mostrando o horário completo");
}

function alternarApenasSabados(silencioso) {
    const vg = document.getElementById('apenasVagas');
    if (apenasSabados() && vg?.checked) vg.checked = false;
    const marcado = apenasSabados();
    const semana = document.getElementById('selectSemana');
    if (semana) {
        semana.disabled = marcado;
        semana.closest('.campo')?.classList.toggle('campo-desativado', marcado);
    }
    if (silencioso === true) return;
    if (typeof limparPainelAlteracoes === "function") limparPainelAlteracoes();
    renderizarTabela();
    window.avisarLeitor?.(marcado ? "Mostrando apenas os sábados letivos" : "Mostrando a semana selecionada");
}

function irParaProximoSabado() {
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const alvo = [...document.querySelectorAll('#tabelaHorario .day-divider')].find(tr => {
        const m = tr.textContent.match(/(\d{2})\/(\d{2})\/(\d{4})/);
        return m && new Date(+m[3], +m[2] - 1, +m[1]) >= hoje;
    });
    if (alvo) {
        alvo.scrollIntoView({ block: "start" });
        window.scrollBy(0, -16);
    }
}

function renderizarTabela(){

    const sem = document.getElementById('selectSemana').value;
    const dias = obterDiasHorario();
    const container = document.getElementById('tabelaHorario');

    const modalidade =
        document.getElementById('selectModalidade').value;

    let alerta = '';

    if (
        modalidade === 'INTEGRADO' &&
        (
            sem === '22/06/2026' ||
            sem === '29/06/2026' ||
            sem === '30/11/2026' ||
            sem === '07/12/2026'
        )
    ) {
        alerta = `
        <div style="
            background:#fff3cd;
            border:3px solid #ff9800;
            color:#7a4f00;
            padding:15px;
            margin-bottom:10px;
            border-radius:8px;
            font-weight:bold;
            text-align:center;
            font-size:0.6875rem;
        ">
            ⚠️ ATENÇÃO: ESTA É UMA SEMANA DE RECUPERAÇÃO DOS CURSOS TÉCNICOS INTEGRADOS
        </div>`;
    }

    if (
        modalidade === 'SUPERIOR' &&
        (
            sem === '29/06/2026' ||
            sem === '07/12/2026'
        )
    ) {
        alerta = `
        <div style="
            background:#ffebee;
            border:3px solid #d32f2f;
            color:#b71c1c;
            padding:15px;
            margin-bottom:10px;
            border-radius:8px;
            font-weight:bold;
            text-align:center;
            font-size:0.6875rem;
        ">
            🚨 ATENÇÃO: ESTA É UMA SEMANA DE EXAMES DOS CURSOS SUPERIORES
        </div>`;
    }

    const campoSem = document.getElementById('campoSemestreSabados');
    if (campoSem) campoSem.hidden = !semestreSabadosAtivo();

    if (apenasSabados()) {
        const qtd = Object.keys(dias).length;
        const semTxt = semestreSabadosAtivo() ? ` no ${semestreSabadosAtivo()}º semestre` : " no ano";
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        const proximo = Object.keys(dias).find(d => {
            const [dd, mm, aa] = d.split('/').map(Number);
            return new Date(aa, mm - 1, dd) >= hoje;
        });
        alerta = `
        <div class="aviso-sabados" role="status">
            <span><strong>${qtd} ${qtd === 1 ? "sábado letivo" : "sábados letivos"}</strong>${semTxt}${proximo ? `; o próximo é <strong>${proximo}</strong>` : ""}.</span>
            ${proximo ? `<button type="button" onclick="irParaProximoSabado()">Ir para o próximo sábado</button>` : ""}
        </div>`;
    }

    document.getElementById('alertaSemanaEspecial').innerHTML = alerta;

    const busca =
        normalizarTexto(
            document.getElementById('searchProf')?.value || ''
        );

    let turmasAtivas =
        modalidade === "SUPERIOR"
            ? getTurmasAtivasNaSemana(dias)
            : [...turmasDaPlanilha];

    // ======================================================
    // 🔥 FILTRO - OCULTAR TURMAS SEM OCORRÊNCIA
    // ======================================================

    if (busca) {

        turmasAtivas = turmasAtivas.filter(turma => {

            const idx =
                dadosGlobais[0].indexOf(turma);

            return Object.values(dias).some(linhas => {

                return linhas.some(r => {

                    let val =
                        (r[idx] || "").trim();

                    // 🔥 NOVO: ignora célula que só contém o nome da turma
                    if (normalizarTexto(val) === normalizarTexto(turma)) {
                        val = "";
                    }

                    const valNorm =
                        normalizarTexto(val);

                    return valNorm.includes(busca);

                });

            });

        });

    }

    const nomes = [
        "DOMINGO",
        "SEGUNDA-FEIRA",
        "TERÇA-FEIRA",
        "QUARTA-FEIRA",
        "QUINTA-FEIRA",
        "SEXTA-FEIRA",
        "SÁBADO"
    ];

    const regrasDestaque = [
        { match: v => v.includes("RESERVA ENSINO"), classe: "reserva-ensino" },
        { match: v => v.includes("PPS/ATENDIMENTO"), classe: "pps" },
        { match: v => v.includes("ESTUDOS INDIVIDUAIS"), classe: "estudos" },
        { match: v => v.includes("REUNIAO DE SERVIDORES"), classe: "reuniao" },
        { match: v => v.includes("CAED") || v.includes("PRE-CONSELHO"), classe: "caed" },
        { match: v => v.includes("_REP -"), classe: "reposicao" }
    ];

    let html = "";

    Object.keys(dias).forEach(dia => {

        const p = dia.split('/');
        const dObj = new Date(
            p[2],
            p[1] - 1,
            p[0]
        );

        // ======================================================
        // 🔥 FILTRO - OCULTAR HORÁRIOS SEM OCORRÊNCIA
        // ======================================================

        let linhas = dias[dia];

        if (busca) {

            linhas = linhas.filter(r => {

                return turmasAtivas.some(turma => {

                    const idx =
                        dadosGlobais[0].indexOf(turma);

                    let val =
                        (r[idx] || "").trim();

                    if (normalizarTexto(val) === normalizarTexto(turma)) {
                        val = "";
                    }

                    return normalizarTexto(val).includes(busca);

                });

            });

            // 🔥 OCULTA DIA INTEIRO
            if (!linhas.length) {
                return;
            }

        }

        if (isFeriado(dia)) {

            html += `
            <table>
                <tr class="day-divider">
                    <td colspan="${turmasAtivas.length + 1}">
                        <span class="dia-fixo">${nomes[dObj.getDay()]} - ${dia}</span>
                    </td>
                </tr>

                <tr>
                    <td colspan="${turmasAtivas.length + 1}" class="feriado">
                        FERIADO
                    </td>
                </tr>
            </table><br>`;

            return;
        }

        html += `<table>`;

        const mapaVagas = apenasVagas() ? mapaVagasDoDia(dia, linhas, turmasAtivas) : null;
        const qtdVagas = mapaVagas ? Object.keys(mapaVagas).length : 0;

        html += `
        <tr class="day-divider">
            <td colspan="${turmasAtivas.length + 1}">
                <span class="dia-fixo">${tituloDoDia(dia, dias[dia])}${mapaVagas
                    ? ` · ${qtdVagas} ${qtdVagas === 1 ? "aula vaga" : "aulas vagas"}`
                    : ""}</span>
            </td>
        </tr>`;

        // v22: eventos do dia que atingem as turmas exibidas
        if (typeof eventosDoDia === "function") {
            eventosDoDia(dia, turmasAtivas, modalidade).forEach(ev => {
                const d = evt_descricao(ev);
                html += `
        <tr class="evento-faixa${ev.conta ? "" : " evento-nao-conta"}">
            <td colspan="${turmasAtivas.length + 1}"><span class="dia-fixo"><strong>Evento: ${evt_esc(ev.nome)}</strong> · ${evt_esc(d.hora)} · ${evt_esc(d.turmas)} · ${d.conta}</span></td>
        </tr>`;
            });
        }

        html += `
        <tr>
            <th class="time-col">Horário</th>`;

        turmasAtivas.forEach(t => {

            html += `
            <th
    class="${getCursoInfo(t).cl}"
    title="${t}"
    style="width:180px;${estiloCursoAuto(t, true)}"
>
                ${typeof abreviarTurma === 'function'
                    ? abreviarTurma(t)
                    : t}
            </th>`;
        });

        html += `</tr>`;

        linhas.forEach((r, iLinha) => {

            const horario = r[1] || "";

            const isInt =
                horario.toUpperCase().includes("INTERVALO");

            // intervalo vira uma faixa única (a palavra não se repete em cada turma)
            if (isInt && turmasAtivas.every(t => {
                const v = normalizarTexto((r[dadosGlobais[0].indexOf(t)] || "").trim());
                return !v || v === "INTERVALO" || v === normalizarTexto(t);
            })) {
                html += `
                <tr class="intervalo intervalo-faixa">
                    <td colspan="${turmasAtivas.length + 1}"><span class="dia-fixo">INTERVALO</span></td>
                </tr>`;
                return;
            }

            html += `
            <tr class="${isInt ? 'intervalo' : ''}">
                <td class="time-col">${horarioQuebravel(horario)}</td>`;

            turmasAtivas.forEach(turma => {

                const idx =
                    dadosGlobais[0].indexOf(turma);

                let val =
                    (r[idx] || "").trim();

                // ======================================================
                // 🔥 NOVO: se a célula só contém o nome da turma
                // (preenchimento automático da planilha sem aula real),
                // trata como vazia
                // ======================================================
                if (normalizarTexto(val) === normalizarTexto(turma)) {
                    val = "";
                }

                const valNorm =
                    normalizarTexto(val);

                let classesExtras = [];

                const contemBusca =
                    busca &&
                    valNorm.includes(busca);

                regrasDestaque.forEach(regra => {

                    if (regra.match(valNorm)) {
                        classesExtras.push(regra.classe);
                    }

                });

                if (
                    val.includes("[+]") ||
                    val.includes("*") ||
                    val.includes("[R]") ||
                    valNorm.includes("INTERVALO")
                ) {
                    classesExtras.push("marcacao-extra");
                }

                // ======================================================
                // 🔥 MESMO EFEITO DOS SÁBADOS
                // ======================================================

                let conteudo = val;

                // v22: horário tomado por evento
                const ev = typeof eventoDaCelula === "function" ? eventoDaCelula(dia, horario, turma, modalidade) : null;
                if (ev && !mapaVagas) {
                    const conflito = !ev.conta && ehAulaValida(val);
                    classesExtras = classesExtras.filter(c => c !== "marcacao-extra");
                    classesExtras.push(conflito ? "cel-evento-conflito" : "cel-evento");
                    conteudo = `<span class="evento-rotulo">${evt_esc(ev.nome)}</span>` +
                        (val ? `<span class="evento-aula">${val}</span>` : "") +
                        (conflito ? `<span class="evento-alerta">Aula em horário de evento que não conta</span>` : "");
                }

                if (mapaVagas) {
                    // só vagas: vaga destacada, o resto apagado (como na busca)
                    const tipoVaga = mapaVagas[`${iLinha}|${turma}`];
                    const casaBusca = !busca || normalizarTexto(`${turma} ${val}`).includes(busca);
                    if (tipoVaga && casaBusca) {
                        classesExtras = classesExtras.filter(c => c !== "marcacao-extra");
                        classesExtras.push("cel-vaga");
                        if (!val) conteudo = `<span class="vaga-rotulo">Horário vago</span>`;
                    } else {
                        classesExtras.push("opaco");
                    }
                } else if (busca) {

                    if (contemBusca) {
                        classesExtras.push("highlight");
                    } else {
                        classesExtras.push("opaco");
                    }

                }

                html += `
                <td class="
                    aula-cell
                    ${getCursoInfo(turma).cl}
                    ${classesExtras.join(" ")}
                " style="${classesExtras.length ? "" : estiloCursoAuto(turma)}">
                    ${conteudo}
                </td>`;
            });

            html += `</tr>`;

        });

        html += `</table><br>`;

    });

    if (!html) {

        html = `
        <div class="relatorio-placeholder">
            ${apenasSabados() && !Object.keys(dias).length
                ? "Nenhum sábado letivo encontrado nesta modalidade."
                : "Nenhum resultado encontrado."}
        </div>`;
    }

container.innerHTML = html;

// mensagens prontas de aulas vagas: só aparecem com "apenas as aulas vagas"
// (tela mais limpa; no modo sábados não há aula vaga)
if (apenasVagas() && !apenasSabados()) {
    criarBotoesDias();
} else {
    document.getElementById('botoesRelatorio').innerHTML = "";
}

}

/* ======================================================
   🔥 PDF DO HORÁRIO (semana ou só sábados)
   • 2 dias por folha (A4 paisagem), quando couberem
   • cada curso tem sua cor: faixa forte no cabeçalho
     agrupando as turmas e tom claro nas colunas
   • cabeçalho, rodapé e verde iguais aos demais PDFs
====================================================== */

const PDF_CURSOS = {
    "c-agroec":   { nome: "AGROECOLOGIA", forte: [27, 94, 32] },
    "c-agropec":  { nome: "AGROPECUÁRIA", forte: [21, 101, 192] },
    "c-info":     { nome: "INFORMÁTICA",  forte: [191, 54, 12] },
    "c-geo":      { nome: "GEOGRAFIA",    forte: [106, 27, 154] },
    "c-mat":      { nome: "MATEMÁTICA",   forte: [0, 110, 120] },
    "c-agroneg":  { nome: "AGRONEGÓCIO",  forte: [93, 64, 55] },
    "c-zoo":      { nome: "ZOOTECNIA",    forte: [173, 20, 87] },
    "c-agron":    { nome: "AGRONOMIA",    forte: [51, 105, 30] },
    "":           { nome: "",             forte: [84, 110, 122] }
};

// cores das marcações especiais (as mesmas de antes)
const PDF_MARCACOES = {
    "vaga":           { cor: [255, 214, 102], rotulo: "Aula vaga" },
    "reserva-ensino": { cor: [212, 237, 218], rotulo: "Reserva ensino" },
    "pps":            { cor: [11, 61, 145],   rotulo: "PPS/Atendimento", branco: true },
    "estudos":        { cor: [255, 229, 180], rotulo: "Estudos individuais" },
    "reuniao":        { cor: [208, 235, 255], rotulo: "Reunião de servidores" },
    "caed":           { cor: [255, 243, 205], rotulo: "CAED/Pré-conselho" },
    "reposicao":      { cor: [30, 126, 52],   rotulo: "Reposição", branco: true },
    "marcacao-extra": { cor: [228, 228, 228], rotulo: "[R] [+] * marcações" },
    "evento":          { cor: [225, 213, 245], rotulo: "Evento", texto: [62, 30, 110] },
    "evento-conflito": { cor: [255, 205, 210], rotulo: "Aula em evento que não conta", texto: [140, 20, 20] }
};

function detectarMarcacaoPDF(valor) {
    const v = normalizarTexto(valor);
    if (!v) return null;
    if (v.includes("RESERVA ENSINO")) return "reserva-ensino";
    if (v.includes("PPS/ATENDIMENTO")) return "pps";
    if (v.includes("ESTUDOS INDIVIDUAIS")) return "estudos";
    if (v.includes("REUNIAO DE SERVIDORES")) return "reuniao";
    if (v.includes("CAED") || v.includes("PRE-CONSELHO")) return "caed";
    if (v.includes("_REP -")) return "reposicao";
    if (v.includes("[+]") || v.includes("*") || v.includes("[R]")) return "marcacao-extra";
    return null;
}

// "1-A-AGROPECUÁRIA" → "1-A" (o curso já aparece na faixa de cima)
function rotuloTurmaPDF(t) {
    const curto = String(t)
        .replace(/[\s\-–]*\b(AGROECOLOGIA|AGROPECU[AÁ]RIA|INFORM[AÁ]TICA|GEOGRAFIA|MATEM[AÁ]TICA|AGRONEG[OÓ]CIO|ZOOTECNIA|AGRONOMIA)\b[\s\-–]*/gi, " ")
        .trim();
    return curto || t;
}

function exportarPDF(){
const { jsPDF } = window.jspdf;
const pdf = new jsPDF('l','mm','a4');

const sem = document.getElementById('selectSemana').value;
const diasObj = obterDiasHorario();   // semana selecionada ou só os sábados
const sabados = apenasSabados();
const soVagas = apenasVagas() && !sabados;
const mod = document.getElementById('selectModalidade').value;

const turmasAtivas = mod === "SUPERIOR"
    ? getTurmasAtivasNaSemana(diasObj)
    : turmasDaPlanilha;

const nomes = ["DOMINGO","SEGUNDA-FEIRA","TERÇA-FEIRA","QUARTA-FEIRA","QUINTA-FEIRA","SEXTA-FEIRA","SÁBADO"];
const modalidadePDF = mod === "SUPERIOR" ? "CURSOS SUPERIORES" : "CURSOS INTEGRADOS";
const dias = Object.keys(diasObj);

/* ---------- textos do cabeçalho ---------- */
const curtaData = d => d.split('/').slice(0, 2).join('/');
let linhaInfo;
if (sabados) {
    linhaInfo = `${modalidadePDF} | ${dias.length} ${dias.length === 1 ? "sábado letivo" : "sábados letivos"} no ano`;
} else if (dias.length) {
    linhaInfo = `${modalidadePDF} | Semana de ${curtaData(dias[0])} a ${dias[dias.length - 1]}`;
} else {
    linhaInfo = `${modalidadePDF} | Semana: ${sem}`;
}
const semSab = semestreSabadosAtivo();
if (semSab) linhaInfo = `${modalidadePDF} | ${semSab}º SEMESTRE | ${dias.length} ${dias.length === 1 ? "sábado letivo" : "sábados letivos"}`;
const tituloPDF = sabados ? "SÁBADOS LETIVOS" : (soVagas ? "AULAS VAGAS" : "HORÁRIO SEMANAL");
const cabecalho = () => pdfCabecalho(pdf, tituloPDF, [linhaInfo], { compacto: true, margem: 6 });

/* ---------- medidas da folha ---------- */
const M = 6;                                   // margem lateral
const larguraPag = pdf.internal.pageSize.getWidth();
const alturaPag = pdf.internal.pageSize.getHeight();
const topo = cabecalho();                      // y onde o conteúdo começa
const limite = alturaPag - 20;                 // acima da legenda e do rodapé
const ESPACO = 5;                              // entre um dia e outro
const BARRA = 6.5;                             // faixa verde com o dia
const meiaFolha = (limite - topo - ESPACO) / 2;

/* ---------- grupos de curso (colunas vizinhas do mesmo curso) ---------- */
const infoTurma = turmasAtivas.map(t => {
    const ci = getCursoInfo(t);
    const cl = ci.cl || "";
    const base = PDF_CURSOS[cl] && cl ? PDF_CURSOS[cl]
        : (ci.auto ? { nome: ci.nome, forte: ci.forte } : PDF_CURSOS[""]);
    // chave do grupo: classe conhecida ou nome do curso descoberto
    return { t, cl, grupo: cl || (ci.auto ? "auto:" + ci.nome : ""), claro: ci.rgb, ...base };
});
const grupos = [];
infoTurma.forEach(info => {
    const ult = grupos[grupos.length - 1];
    if (ult && ult.grupo === info.grupo && info.grupo) ult.n++;
    else grupos.push({ cl: info.cl, grupo: info.grupo, n: 1, nome: info.nome || info.t, forte: info.forte });
});

/* ---------- tabela de um dia ---------- */
function montarTabela(dia, p) {

    const head = [
        [
            { content: "Horário", rowSpan: 2,
              styles: { fillColor: PDF_PADRAO.verde, textColor: [255,255,255], valign: 'middle' } },
            ...grupos.map(g => ({
                content: g.nome, colSpan: g.n,
                styles: { fillColor: g.forte, textColor: [255,255,255], fontSize: p.fs + 0.6 }
            }))
        ],
        infoTurma.map(info => ({
            content: rotuloTurmaPDF(info.t),
            styles: { fillColor: info.claro, textColor: info.forte }
        }))
    ];

    const mapaVagas = soVagas ? mapaVagasDoDia(dia, diasObj[dia], turmasAtivas) : null;
    const body = diasObj[dia].map((r, iLinha) => {
        const celulas = turmasAtivas.map(t => {
            const idx = dadosGlobais[0].indexOf(t);
            let val = (r[idx] || "").trim();
            // mesma regra da tela: célula só com o nome da turma fica vazia
            if (normalizarTexto(val) === normalizarTexto(t)) val = "";
            return val;
        });

        // intervalo vira uma faixa única (economiza espaço)
        const ehIntervalo = normalizarTexto(r[1]).includes("INTERVALO") &&
            celulas.every(v => !v || normalizarTexto(v) === "INTERVALO");
        if (ehIntervalo) {
            return [{
                content: "INTERVALO", colSpan: turmasAtivas.length + 1,
                styles: { fillColor: [240, 240, 240], textColor: [110, 110, 110],
                          fontStyle: 'bold', fontSize: p.fs - 1, cellPadding: 0.35 }
            }];
        }
        if (!mapaVagas && typeof eventoDaCelula === "function") {
            const comEvento = celulas.map((v, k) => {
                const ev = eventoDaCelula(dia, r[1], turmasAtivas[k], mod);
                if (!ev) return v;
                const conflito = !ev.conta && ehAulaValida(v);
                return { content: `${ev.nome}${v ? `\n${v}` : ""}${conflito ? "\n(AULA NÃO CONTA)" : ""}`, evento: conflito ? "conflito" : "evento" };
            });
            if (comEvento.some(c => c && typeof c === "object")) return [r[1], ...comEvento];
        }
        if (mapaVagas) {
            return [r[1], ...celulas.map((v, k) => {
                const tipo = mapaVagas[`${iLinha}|${turmasAtivas[k]}`];
                return tipo ? { content: v || "Horário vago", vaga: tipo } : v;
            })];
        }
        return [r[1], ...celulas];
    });

    return {
        head, body,
        theme: 'grid',
        margin: { top: topo, left: M, right: M, bottom: PDF_PADRAO.margemInferior + 5 },
        tableLineColor: [255, 255, 255],
        tableLineWidth: 0,
        styles: {
            fontSize: p.fs, halign: 'center', valign: 'middle',
            cellPadding: p.pad, lineColor: [255, 255, 255], lineWidth: 0.35,
            textColor: PDF_PADRAO.texto, overflow: 'linebreak'
        },
        headStyles: { fontStyle: 'bold', fontSize: p.fs, cellPadding: p.pad },
        // colunas das turmas com a mesma largura
        columnStyles: Object.assign(
            { 0: { cellWidth: 19, fontStyle: 'bold', fillColor: PDF_PADRAO.verdeClaro, textColor: PDF_PADRAO.verde } },
            Object.fromEntries(turmasAtivas.map((_, k) =>
                [k + 1, { cellWidth: (larguraPag - 2 * M - 19) / Math.max(1, turmasAtivas.length) }]))
        ),
        didParseCell: (data) => {
            if (data.section !== 'body') return;
            const linha = data.row.raw;
            if (linha.length === 1) return;                 // faixa do intervalo
            const col = data.column.index;

            const vazia = linha.slice(1).every(v => !v || (typeof v === "string" && !v.trim()));
            if (vazia) {                                    // linha sem aula: bem baixa
                data.cell.styles.minCellHeight = 1.5;
                data.cell.styles.fontSize = Math.max(3.5, p.fs - 2);
                data.cell.styles.cellPadding = 0.3;
            }
            if (col === 0) return;

            if (soVagas) {                                  // só vagas: vaga forte, aula apagada
                if (data.cell.raw && data.cell.raw.vaga) {
                    data.cell.styles.fillColor = [255, 214, 102];
                    data.cell.styles.textColor = [60, 40, 0];
                    data.cell.styles.fontStyle = 'bold';
                    if (!medindo) marcasUsadas(pdf.internal.getCurrentPageInfo().pageNumber).add("vaga");
                } else {
                    data.cell.styles.fillColor = [247, 247, 247];
                    data.cell.styles.textColor = [185, 185, 185];
                }
                return;
            }

            data.cell.styles.fillColor = infoTurma[col - 1].claro;   // cor do curso
            if (data.cell.raw && data.cell.raw.evento) {             // v22: evento
                const m = PDF_MARCACOES[data.cell.raw.evento === "conflito" ? "evento-conflito" : "evento"];
                data.cell.styles.fillColor = m.cor;
                data.cell.styles.textColor = m.texto;
                data.cell.styles.fontStyle = 'bold';
                if (!medindo) marcasUsadas(pdf.internal.getCurrentPageInfo().pageNumber).add(data.cell.raw.evento === "conflito" ? "evento-conflito" : "evento");
                return;
            }
            const marca = detectarMarcacaoPDF(data.cell.raw);
            if (marca) {
                const m = PDF_MARCACOES[marca];
                data.cell.styles.fillColor = m.cor;
                if (m.branco) { data.cell.styles.textColor = [255,255,255]; data.cell.styles.fontStyle = 'bold'; }
                if (!medindo) marcasUsadas(pdf.internal.getCurrentPageInfo().pageNumber).add(marca);
            }
        }
    };
}

/* legendas: só as marcações que aparecem em cada folha */
const legendaPorPagina = {};
let medindo = false;
function marcasUsadas(pag) { return (legendaPorPagina[pag] = legendaPorPagina[pag] || new Set()); }

/* mede a altura de um dia sem desenhar no PDF de verdade */
function medir(dia, p) {
    if (isFeriado(dia)) return BARRA + 18;
    const rascunho = new jsPDF('l','mm','a4');
    medindo = true;
    rascunho.autoTable({ ...montarTabela(dia, p), startY: topo });
    medindo = false;
    if (rascunho.getNumberOfPages() > 1) return Infinity;
    return BARRA + 1.5 + (rascunho.lastAutoTable.finalY - topo);
}

/* escolhe a maior letra em que 2 dias cabem na mesma folha */
const n = turmasAtivas.length;
const tamanhos = [
    { fs: 7,   pad: 1.2 }, { fs: 6.5, pad: 1.1 }, { fs: 6,   pad: 1 },
    { fs: 5.5, pad: 0.9 }, { fs: 5,   pad: 0.75 }, { fs: 4.6, pad: 0.6 }
].filter(p => n <= 8 || p.fs <= 6.5);
let escolha = tamanhos[tamanhos.length - 1];
for (const p of tamanhos) {
    if (dias.every(d => medir(d, p) <= meiaFolha)) { escolha = p; break; }
}

/* ---------- desenha ---------- */
function barraDoDia(dia, y) {
    const [d, m, a] = dia.split('/');
    const dObj = new Date(a, m - 1, d);
    pdf.setFillColor(...PDF_PADRAO.verde);
    pdf.roundedRect(M, y, larguraPag - 2 * M, BARRA, 1.3, 1.3, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(255, 255, 255);
    const ref = referenciaDoSabado(dia, diasObj[dia] || []);
    pdf.text(ref ? `${nomes[dObj.getDay()]} - REFERENTE A ${ref}` : nomes[dObj.getDay()], M + 3, y + 4.4);
    let direita = dia;
    if (soVagas) {
        const n = vagasDoDia(dia, diasObj[dia] || [], turmasAtivas).length;
        direita = `${n} ${n === 1 ? "aula vaga" : "aulas vagas"} · ${dia}`;
    }
    pdf.text(direita, larguraPag - M - 3, y + 4.4, { align: 'right' });
    pdf.setTextColor(0, 0, 0);
    pdf.setFont('helvetica', 'normal');
}

let y = topo;
dias.forEach((dia, i) => {
    const altura = medir(dia, escolha);
    if (i > 0 && y + altura > limite) {
        pdf.addPage();
        y = cabecalho();
    }

    barraDoDia(dia, y);

    if (isFeriado(dia)) {
        pdf.setFillColor(...PDF_PADRAO.verdeClaro);
        pdf.roundedRect(M, y + BARRA + 1.5, larguraPag - 2 * M, 16, 1.3, 1.3, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(16);
        pdf.setTextColor(...PDF_PADRAO.verde);
        pdf.text("FERIADO", larguraPag / 2, y + BARRA + 12, { align: 'center' });
        pdf.setTextColor(0, 0, 0);
        pdf.setFont('helvetica', 'normal');
        y += BARRA + 18 + ESPACO;
        return;
    }

    pdf.autoTable({
        ...montarTabela(dia, escolha),
        startY: y + BARRA + 1.5,
        didDrawPage: () => cabecalho()      // se um dia não couber numa folha
    });
    y = pdf.lastAutoTable.finalY + ESPACO;
});

/* ---------- legenda das marcações (rodapé de cada folha) ---------- */
const total = pdf.getNumberOfPages();
for (let pag = 1; pag <= total; pag++) {
    const marcas = [...(legendaPorPagina[pag] || [])];
    if (!marcas.length) continue;
    pdf.setPage(pag);
    let x = M;
    const yl = alturaPag - 17.5;
    pdf.setFontSize(6.5);
    pdf.setFont('helvetica', 'normal');
    Object.keys(PDF_MARCACOES).filter(k => marcas.includes(k)).forEach(k => {
        const m = PDF_MARCACOES[k];
        pdf.setFillColor(...m.cor);
        pdf.roundedRect(x, yl - 2.4, 3.2, 3.2, 0.6, 0.6, 'F');
        pdf.setTextColor(...PDF_PADRAO.texto);
        pdf.text(m.rotulo, x + 4.4, yl);
        x += 4.4 + pdf.getTextWidth(m.rotulo) + 6;
    });
    pdf.setTextColor(0, 0, 0);
}

/* rodapé padrão (todas as páginas) */
pdfRodape(pdf, { margem: M });

const nomeArquivo = soVagas
    ? `AULAS VAGAS ${mod} - SEMANA DE ${sem}`
    : sabados
    ? `SÁBADOS LETIVOS ${mod}${semSab ? ` ${semSab}º SEMESTRE` : ""}`
    : `HORÁRIO ${mod} - SEMANA DE ${sem}`;
pdf.save(nomeArquivo);
}
