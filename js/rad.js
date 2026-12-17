/* =====================================================
   rad.js — RELATÓRIO DE CARGA HORÁRIA SEMANAL (RAD)

   Seleciona-se o PROFESSOR e o PERÍODO (ANUAL, 1º ou 2º
   semestre) e o
   sistema calcula, a partir da BASE_GERAL (Integrado +
   Superior):

   • aulas por semana (Integrado / Superior / Total)
   • dias trabalhados em cada semana
   • total de aulas no período (e por modalidade)
   • no ANUAL: os dois semestres consolidados, com subtotais
   • média semanal de aulas (para a declaração da RAD)

   Regras de contagem (as mesmas do relatório "Professor"):
   • conta toda célula "DISCIPLINA - PROFESSOR" do professor
     (aulas normais, reposições [R]/[REP], extras [+] e sábados)
   • RECUPERAÇÃO [REC] e EXAME [EX] são aulas ministradas:
     ENTRAM no total e aparecem também em colunas
     separadas para conferência
   • semestre por data: 1º = 01/01 a 15/07 | 2º = 16/07 a 31/12
     (mesma divisão de CALENDARIO_RELATORIO_SUPERIOR)
   • "semanas letivas" = semanas do período em que houve
     qualquer aula no campus (de qualquer professor).
     Semanas em que o professor não deu aula entram com 0.
   INSTALAÇÃO (só isso):
   1) copie este arquivo para a pasta js/
   2) no index.html, logo ABAIXO da linha
        <script src="js/relatorios.js"></script>
      acrescente:
        <script src="js/rad.js"></script>

   Este arquivo NÃO exige alterar nenhum outro arquivo:
   ele mesmo cria a opção no menu de relatórios, o seletor
   de semestre, a área de resumo e o CSS necessário.
===================================================== */

const RAD_DIAS_ABREV = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// guarda o último relatório calculado (usado pelo PDF)
let RAD_ULTIMO = null;

// -----------------------------------------------------
// Utilidades
// -----------------------------------------------------

function rad_parseData(str) {
    const [d, m, a] = (str || "").split("/");
    const dt = new Date(+a, +m - 1, +d);
    dt.setHours(0, 0, 0, 0);
    return dt;
}

function rad_formatarCurto(dt) {
    return dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// 1 ou 2, a partir da data (independe do ano selecionado)
function rad_semestreDaData(str) {
    const dt = rad_parseData(str);
    const mes = dt.getMonth() + 1;
    const dia = dt.getDate();
    // corte vem da planilha DATAS (CORTE_SEMESTRE); padrão 15/07
    const c = typeof corteDoSemestre === "function" ? corteDoSemestre() : { d: 15, m: 7 };
    return (mes < c.m || (mes === c.m && dia <= c.d)) ? 1 : 2;
}

// rótulos do período selecionado ("ANUAL", "1" ou "2")
function rad_rotuloPeriodo(periodo, ano) {
    return periodo === "ANUAL"
        ? `Ano letivo de ${ano || ""}`.trim()
        : `${periodo}º semestre de ${ano || ""}`.trim();
}

function rad_termoPeriodo(periodo) {
    return periodo === "ANUAL" ? "no ano" : "no semestre";
}

// formata número com vírgula (pt-BR), sem casas se for inteiro
function rad_num(valor, casas = 2) {
    if (Number.isInteger(valor)) return String(valor);
    return valor.toLocaleString("pt-BR", {
        minimumFractionDigits: casas,
        maximumFractionDigits: casas
    });
}

// é uma célula de aula válida? (DISCIPLINA - PROFESSOR, sem bloqueados)
function rad_ehAula(valor) {
    return !!obterDisciplinaRelatorio(valor) && !!obterProfessorRelatorio(valor);
}

// -----------------------------------------------------
// Seletor de semestre
// -----------------------------------------------------

function carregarSemestresRAD() {

    const select = document.getElementById("selectSemestreRelatorio");
    if (!select) return;

    select.innerHTML = `
        <option value="ANUAL">ANUAL</option>
        <option value="1">1º SEMESTRE</option>
        <option value="2">2º SEMESTRE</option>
    `;

    // padrão = ANUAL (mantém a última escolha, se houver)
    select.value = Relatorio.semestre || "ANUAL";
    Relatorio.semestre = select.value;

    select.onchange = () => {
        Relatorio.semestre = select.value;
        gerarRelatorio();
    };
}

// -----------------------------------------------------
// Cálculo
// -----------------------------------------------------

function calcularRAD(professor, periodo) {

    periodo = String(periodo || "ANUAL").toUpperCase();
    const anual = periodo === "ANUAL";
    const sem = anual ? null : Number(periodo);
    const profAlvo = (professor || "").toUpperCase().trim();

    // 1) semanas letivas do semestre (qualquer aula no campus)
    const semanasLetivas = new Set();

    // 2) aulas do professor
    const semanas = {};      // chave = segunda-feira (dd/mm/aaaa)
    const disciplinas = {};  // detalhamento por disciplina/turma

    const totais = {
        integrado: 0,
        superior: 0,
        total: 0,
        rec: 0,
        ex: 0,
        sabados: 0
    };

    BASE_GERAL.forEach(a => {

        if (!a.valor || !a.data) return;
        if (!rad_ehAula(a.valor)) return;
        const semAula = rad_semestreDaData(a.data);
        if (!anual && semAula !== sem) return;

        const inicioSemana = obterInicioSemana(a.data);
        semanasLetivas.add(inicioSemana);

        const prof = obterProfessorRelatorio(a.valor);
        if (prof.toUpperCase().trim() !== profAlvo) return;

        if (!semanas[inicioSemana]) {
            semanas[inicioSemana] = {
                dias: new Set(),
                integrado: 0,
                superior: 0,
                total: 0,
                rec: 0,
                ex: 0
            };
        }

        const s = semanas[inicioSemana];
        const tipo = classificarTipoRelatorio(a.valor, null, a);

        const disc = obterDisciplinaRelatorio(a.valor);
        // Integrado é anual; no Superior a disciplina pertence ao semestre
        const periodoDisc = a.modalidade === "INTEGRADO" ? "Anual" : `${semAula}º Sem`;
        const chaveDisc = `${disc}|${a.turma}|${a.modalidade}|${periodoDisc}`;

        if (!disciplinas[chaveDisc]) {
            disciplinas[chaveDisc] = {
                disciplina: disc,
                turma: a.turma,
                modalidade: a.modalidade,
                periodo: periodoDisc,
                total: 0,
                rec: 0,
                ex: 0
            };
        }

        // recuperação e exame são aulas ministradas: contam no total
        // e também ficam nas colunas REC / EX para conferência
        if (tipo === "RECUPERAÇÃO") {
            s.rec++; totais.rec++; disciplinas[chaveDisc].rec++;
        }

        if (tipo === "EXAME") {
            s.ex++; totais.ex++; disciplinas[chaveDisc].ex++;
        }

        // aula que conta na carga horária
        s.dias.add(a.data);
        s.total++;
        totais.total++;
        disciplinas[chaveDisc].total++;

        if (a.modalidade === "INTEGRADO") {
            s.integrado++; totais.integrado++;
        } else {
            s.superior++; totais.superior++;
        }

        if (rad_parseData(a.data).getDay() === 6) totais.sabados++;
    });

    // monta as linhas semanais (inclui semanas letivas com 0 aulas)
    const linhas = ordenarDatasBR([...semanasLetivas]).map(seg => {

        const s = semanas[seg] || {
            dias: new Set(), integrado: 0, superior: 0, total: 0, rec: 0, ex: 0
        };

        const inicio = rad_parseData(seg);
        const fim = new Date(inicio);
        fim.setDate(fim.getDate() + 5); // até sábado

        const diasOrdenados = ordenarDatasBR([...s.dias]);

        return {
            semana: seg,
            semestre: rad_semestreDaData(seg),
            periodo: `${rad_formatarCurto(inicio)} a ${rad_formatarCurto(fim)}`,
            diasTexto: diasOrdenados
                .map(d => RAD_DIAS_ABREV[rad_parseData(d).getDay()])
                .join(", ") || "—",
            qtdDias: diasOrdenados.length,
            integrado: s.integrado,
            superior: s.superior,
            total: s.total,
            rec: s.rec,
            ex: s.ex
        };
    });

    // resumo de um conjunto de semanas (usado no total e nos subtotais)
    function resumir(ls) {
        const t = ls.reduce((acc, l) => {
            acc.integrado += l.integrado; acc.superior += l.superior;
            acc.total += l.total; acc.rec += l.rec; acc.ex += l.ex;
            acc.dias += l.qtdDias;
            return acc;
        }, { integrado: 0, superior: 0, total: 0, rec: 0, ex: 0, dias: 0 });
        const n = ls.length;
        const nCom = ls.filter(l => l.total > 0).length;
        return {
            ...t,
            semanasLetivas: n,
            semanasComAula: nCom,
            mediaSemanal: n ? t.total / n : 0,
            mediaIntegrado: n ? t.integrado / n : 0,
            mediaSuperior: n ? t.superior / n : 0,
            mediaDias: nCom ? t.dias / nCom : 0
        };
    }

    // subtotais por semestre (só faz sentido no ANUAL)
    const porSemestre = anual
        ? [1, 2].map(n => ({ semestre: n, ...resumir(linhas.filter(l => l.semestre === n)) }))
                .filter(x => x.semanasLetivas > 0)
        : [];

    const qtdSemanasLetivas = linhas.length;
    const semanasComAula = linhas.filter(l => l.total > 0);
    const qtdSemanasComAula = semanasComAula.length;
    const totalDias = linhas.reduce((acc, l) => acc + l.qtdDias, 0);

    const resumo = {
        ...totais,
        semanasLetivas: qtdSemanasLetivas,
        semanasComAula: qtdSemanasComAula,
        diasTrabalhados: totalDias,
        mediaSemanal: qtdSemanasLetivas ? totais.total / qtdSemanasLetivas : 0,
        mediaSemanalComAula: qtdSemanasComAula ? totais.total / qtdSemanasComAula : 0,
        mediaIntegrado: qtdSemanasLetivas ? totais.integrado / qtdSemanasLetivas : 0,
        mediaSuperior: qtdSemanasLetivas ? totais.superior / qtdSemanasLetivas : 0,
        mediaDias: qtdSemanasComAula ? totalDias / qtdSemanasComAula : 0,
        primeiraSemana: linhas[0]?.semana || "",
        ultimaSemana: linhas[linhas.length - 1]?.semana || ""
    };

    const detalhamento = Object.values(disciplinas).sort((a, b) =>
        a.modalidade.localeCompare(b.modalidade, "pt-BR") ||
        a.periodo.localeCompare(b.periodo, "pt-BR") ||
        a.disciplina.localeCompare(b.disciplina, "pt-BR") ||
        a.turma.localeCompare(b.turma, "pt-BR")
    );

    return { professor, periodo, anual, linhas, resumo, porSemestre, detalhamento };
}

// -----------------------------------------------------
// Renderização na tela
// -----------------------------------------------------

function limparResumoRAD() {
    const box = document.getElementById("resumoRAD");
    if (box) {
        box.innerHTML = "";
        box.style.display = "none";
    }
}

function gerarRelatorioRAD() {

    limparResumoRAD();
    RAD_ULTIMO = null;

    if (!Relatorio.professor || !Relatorio.semestre) return;

    const r = calcularRAD(Relatorio.professor, Relatorio.semestre);
    RAD_ULTIMO = r;

    const box = document.getElementById("resumoRAD");
    const res = r.resumo;
    const rotulo = rad_rotuloPeriodo(r.periodo, anoSelecionado);
    const termo = rad_termoPeriodo(r.periodo);

    if (!r.linhas.length) {
        box.style.display = "block";
        box.innerHTML = `
            <div class="relatorio-placeholder">
                Não há semanas letivas registradas — ${rotulo}.
            </div>`;
        return;
    }

    // ---------- quadro por semestre (só ANUAL) ----------
    const quadroSemestres = r.anual && r.porSemestre.length ? `
        <div class="table-responsive rad-semestres">
            <table class="rad-tabela-semestres">
                <thead>
                    <tr>
                        <th>Período</th>
                        <th>Semanas letivas</th>
                        <th>Integrado</th>
                        <th>Superior</th>
                        <th>Total de aulas</th>
                        <th>Média Integrado</th>
                        <th>Média Superior</th>
                        <th>Média semanal</th>
                    </tr>
                </thead>
                <tbody>
                    ${r.porSemestre.map(s => `
                    <tr>
                        <td>${s.semestre}º Semestre</td>
                        <td>${s.semanasLetivas}</td>
                        <td>${s.integrado}</td>
                        <td>${s.superior}</td>
                        <td>${s.total}</td>
                        <td>${rad_num(s.mediaIntegrado)}</td>
                        <td>${rad_num(s.mediaSuperior)}</td>
                        <td><strong>${rad_num(s.mediaSemanal)}</strong></td>
                    </tr>`).join("")}
                    <tr class="rad-linha-total">
                        <td>ANUAL</td>
                        <td>${res.semanasLetivas}</td>
                        <td>${res.integrado}</td>
                        <td>${res.superior}</td>
                        <td>${res.total}</td>
                        <td>${rad_num(res.mediaIntegrado)}</td>
                        <td>${rad_num(res.mediaSuperior)}</td>
                        <td>${rad_num(res.mediaSemanal)}</td>
                    </tr>
                </tbody>
            </table>
        </div>` : "";

    // ---------- médias em destaque (ANUAL): 1º sem, 2º sem e anual ----------
    const semN = n => r.porSemestre.find(s => s.semestre === n);
    const cardMedia = (titulo, s, destaque) => `
        <div class="estat-card ${destaque ? "rad-destaque" : ""}">
            <small class="rad-card-titulo">${titulo}</small>
            <span>${s ? rad_num(s.mediaSemanal) : "—"}</span>
            <small>aulas/semana</small>
            ${s ? `<small class="rad-card-detalhe">
                Integrado ${rad_num(s.mediaIntegrado)} · Superior ${rad_num(s.mediaSuperior)}<br>
                ${s.total} aulas em ${s.semanasLetivas} semanas
            </small>` : `<small class="rad-card-detalhe">sem semanas letivas</small>`}
        </div>`;

    const cardsMedias = r.anual ? `
        <div class="estatistica-cards rad-cards rad-medias">
            ${cardMedia("MÉDIA SEMANAL — 1º SEMESTRE", semN(1), false)}
            ${cardMedia("MÉDIA SEMANAL — 2º SEMESTRE", semN(2), false)}
            ${cardMedia("MÉDIA SEMANAL ANUAL (base p/ RAD)", {
                mediaSemanal: res.mediaSemanal,
                mediaIntegrado: res.mediaIntegrado,
                mediaSuperior: res.mediaSuperior,
                total: res.total,
                semanasLetivas: res.semanasLetivas
            }, true)}
        </div>` : "";

    // ---------- cards de resumo ----------
    box.style.display = "block";
    box.innerHTML = `
        <div class="rad-titulo">
            <strong>${r.professor}</strong> — ${rotulo}
            <small>(semanas de ${res.primeiraSemana} a ${res.ultimaSemana})</small>
        </div>

        ${cardsMedias}

        <div class="estatistica-cards rad-cards">
            ${r.anual ? "" : `
            <div class="estat-card rad-destaque">
                <span>${rad_num(res.mediaSemanal)}</span>
                <small>Média semanal de aulas<br>(base p/ RAD)</small>
            </div>`}
            <div class="estat-card">
                <span>${res.total}</span>
                <small>Total de aulas ${termo}</small>
            </div>
            <div class="estat-card">
                <span>${res.integrado}</span>
                <small>Aulas Integrado<br>(média ${rad_num(res.mediaIntegrado)}/sem)</small>
            </div>
            <div class="estat-card">
                <span>${res.superior}</span>
                <small>Aulas Superior<br>(média ${rad_num(res.mediaSuperior)}/sem)</small>
            </div>
            <div class="estat-card">
                <span>${res.semanasLetivas}</span>
                <small>Semanas letivas<br>(${res.semanasComAula} com aula)</small>
            </div>
            <div class="estat-card">
                <span>${rad_num(res.mediaDias)}</span>
                <small>Média de dias trabalhados por semana</small>
            </div>
        </div>

        ${quadroSemestres}

        <p class="rad-nota">
            Média semanal = total de aulas ÷ semanas letivas ${r.anual ? "do ano (1º + 2º semestre)" : "do semestre"}.
            Considerando apenas as semanas em que o professor teve aula:
            <strong>${rad_num(res.mediaSemanalComAula)}</strong> aulas/semana.
            Recuperação (${res.rec}) e exame (${res.ex}) são aulas ministradas e já estão somadas no total.
        </p>
    `;

    // ---------- tabela semanal ----------
    const t1 = document.getElementById("tabelaResumoRelatorio");
    const th1 = t1.querySelector("thead");
    const tb1 = t1.querySelector("tbody");

    th1.innerHTML = `
        <tr>
            <th class="col-mes">Nº</th>
            <th class="col-texto">Semana</th>
            <th class="col-texto">Dias com aula</th>
            <th class="col-mes">Dias trab.</th>
            <th class="col-mes">Integrado</th>
            <th class="col-mes">Superior</th>
            <th class="col-mes">Total</th>
            <th class="col-mes">Normais</th>
            <th class="col-mes">REC</th>
            <th class="col-mes">EX</th>
        </tr>`;

    // v24 (nº 108): Total = Normais + REC + EX (aulas dadas pelo professor)
    const normais = o => (o.total || 0) - (o.rec || 0) - (o.ex || 0);

    const linhaSemana = (l, i) => `
        <tr class="${l.total === 0 ? "rad-semana-vazia" : ""}">
            <td class="col-mes">${i + 1}</td>
            <td class="col-texto">${l.periodo}</td>
            <td class="col-texto">${l.diasTexto}</td>
            <td class="col-mes">${l.qtdDias}</td>
            <td class="col-mes">${l.integrado}</td>
            <td class="col-mes">${l.superior}</td>
            <td class="col-mes"><strong>${l.total}</strong></td>
            <td class="col-mes">${normais(l)}</td>
            <td class="col-mes">${l.rec}</td>
            <td class="col-mes">${l.ex}</td>
        </tr>`;

    const linhaSubtotal = s => `
        <tr class="rad-linha-subtotal">
            <td class="col-mes" colspan="3"><strong>SUBTOTAL ${s.semestre}º SEMESTRE</strong>
                <small>(média ${rad_num(s.mediaSemanal)}/sem)</small></td>
            <td class="col-mes">${s.dias}</td>
            <td class="col-mes">${s.integrado}</td>
            <td class="col-mes">${s.superior}</td>
            <td class="col-mes">${s.total}</td>
            <td class="col-mes">${normais(s)}</td>
            <td class="col-mes">${s.rec}</td>
            <td class="col-mes">${s.ex}</td>
        </tr>`;

    let corpo = "";
    let n = 0;

    if (r.anual) {
        r.porSemestre.forEach(s => {
            corpo += `<tr class="rad-separador"><td colspan="10">${s.semestre}º SEMESTRE</td></tr>`;
            r.linhas.filter(l => l.semestre === s.semestre)
                .forEach(l => { corpo += linhaSemana(l, n++); });
            corpo += linhaSubtotal(s);
        });
    } else {
        r.linhas.forEach(l => { corpo += linhaSemana(l, n++); });
    }

    tb1.innerHTML = corpo + `
        <tr class="rad-linha-total">
            <td class="col-mes" colspan="3"><strong>TOTAL ${r.anual ? "ANUAL" : "DO SEMESTRE"}</strong></td>
            <td class="col-mes">${res.diasTrabalhados}</td>
            <td class="col-mes">${res.integrado}</td>
            <td class="col-mes">${res.superior}</td>
            <td class="col-mes">${res.total}</td>
            <td class="col-mes">${normais(res)}</td>
            <td class="col-mes">${res.rec}</td>
            <td class="col-mes">${res.ex}</td>
        </tr>
        <tr class="rad-linha-total">
            <td class="col-mes" colspan="3"><strong>MÉDIA SEMANAL</strong></td>
            <td class="col-mes">${rad_num(res.mediaDias)}</td>
            <td class="col-mes">${rad_num(res.mediaIntegrado)}</td>
            <td class="col-mes">${rad_num(res.mediaSuperior)}</td>
            <td class="col-mes">${rad_num(res.mediaSemanal)}</td>
            <td class="col-mes" colspan="3"></td>
        </tr>`;

    // ---------- detalhamento por disciplina ----------
    const t2 = document.getElementById("tabelaDetalhadaRelatorio");
    const th2 = t2.querySelector("thead");
    const tb2 = t2.querySelector("tbody");

    th2.innerHTML = `
        <tr>
            <th class="col-texto">Modalidade</th>
            <th class="col-texto">Período</th>
            <th class="col-texto">Disciplina</th>
            <th class="col-texto">Turma</th>
            <th class="col-mes">Total</th>
            <th class="col-mes">Normais</th>
            <th class="col-mes">REC</th>
            <th class="col-mes">EX</th>
        </tr>`;

    tb2.innerHTML = r.detalhamento.map(d => `
        <tr>
            <td class="col-texto">${d.modalidade}</td>
            <td class="col-texto">${d.periodo}</td>
            <td class="col-texto">${d.disciplina}</td>
            <td class="col-texto">${d.turma}</td>
            <td class="col-mes">${d.total}</td>
            <td class="col-mes">${(d.total || 0) - (d.rec || 0) - (d.ex || 0)}</td>
            <td class="col-mes">${d.rec}</td>
            <td class="col-mes">${d.ex}</td>
        </tr>`).join("");
}

// -----------------------------------------------------
// PDF
// -----------------------------------------------------

function exportarRelatorioRADPDF() {

    if (!RAD_ULTIMO) {
        alert("Selecione o professor e o período para gerar o relatório.");
        return;
    }

    const r = RAD_ULTIMO;
    const res = r.resumo;
    const rotulo = rad_rotuloPeriodo(r.periodo, anoSelecionado);
    const termo = rad_termoPeriodo(r.periodo);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const verde = [46, 125, 50];
    const verdeClaro = [232, 245, 233];
    const margem = { top: 33, left: 15, right: 15, bottom: 18 };

    // cabeçalho padrão (js/pdf-padrao.js)
    function cabecalho() {
        pdfCabecalho(
            pdf,
            "RELATÓRIO DE CARGA HORÁRIA SEMANAL DE AULAS (RAD)",
            [`Professor(a): ${r.professor}   |   ${rotulo}`]
        );
    }

    // ---------- resumo ----------
    const corpoResumo = [
        ["Período considerado", `Semanas de ${res.primeiraSemana} a ${res.ultimaSemana}`],
        [`Semanas letivas ${termo}`, `${res.semanasLetivas} (${res.semanasComAula} com aula do professor)`],
        [`Total de aulas ${termo}`, String(res.total)],
        ["Aulas no Ensino Médio Integrado", String(res.integrado)],
        ["Aulas no Ensino Superior", String(res.superior)],
        [`Dias trabalhados ${termo}`, `${res.diasTrabalhados} (média de ${rad_num(res.mediaDias)} dias/semana)`],
    ];

    const destaques = [];
    if (r.anual) {
        r.porSemestre.forEach(s => {
            corpoResumo.push([`MÉDIA SEMANAL — ${s.semestre}º SEMESTRE`,
                `${rad_num(s.mediaSemanal)}  (Integrado ${rad_num(s.mediaIntegrado)} | Superior ${rad_num(s.mediaSuperior)})`]);
            destaques.push(corpoResumo.length - 1);
        });
        corpoResumo.push(["MÉDIA SEMANAL ANUAL",
            `${rad_num(res.mediaSemanal)}  (Integrado ${rad_num(res.mediaIntegrado)} | Superior ${rad_num(res.mediaSuperior)})`]);
    } else {
        corpoResumo.push(["MÉDIA SEMANAL DE AULAS",
            `${rad_num(res.mediaSemanal)}  (Integrado ${rad_num(res.mediaIntegrado)} | Superior ${rad_num(res.mediaSuperior)})`]);
    }
    const idxDestaque = corpoResumo.length - 1;
    corpoResumo.push(["Média semanal (apenas semanas com aula)", rad_num(res.mediaSemanalComAula)]);

    pdf.autoTable({
        startY: 33,
        margin: margem,
        theme: "grid",
        head: [[r.anual ? "RESUMO ANUAL" : "RESUMO DO SEMESTRE", ""]],
        body: corpoResumo,
        styles: { fontSize: 9, cellPadding: 1.8 },
        headStyles: { fillColor: verde, textColor: 255, fontStyle: "bold" },
        columnStyles: { 0: { cellWidth: 85, fontStyle: "bold" } },
        didParseCell: d => {
            if (d.section !== "body") return;
            if (d.row.index === idxDestaque) {
                d.cell.styles.fillColor = [200, 230, 201];
                d.cell.styles.fontStyle = "bold";
            } else if (destaques.includes(d.row.index)) {
                d.cell.styles.fillColor = verdeClaro;
                d.cell.styles.fontStyle = "bold";
            }
        },
        didDrawPage: cabecalho
    });

    // ---------- quadro por semestre (ANUAL) ----------
    if (r.anual && r.porSemestre.length) {
        const corpo = r.porSemestre.map(s => [
            `${s.semestre}º Semestre`, s.semanasLetivas, s.integrado, s.superior, s.total,
            rad_num(s.mediaIntegrado), rad_num(s.mediaSuperior), rad_num(s.mediaSemanal)
        ]);
        corpo.push(["ANUAL", res.semanasLetivas, res.integrado, res.superior, res.total,
            rad_num(res.mediaIntegrado), rad_num(res.mediaSuperior), rad_num(res.mediaSemanal)]);

        pdf.autoTable({
            startY: pdf.lastAutoTable.finalY + 6,
            margin: margem,
            theme: "grid",
            head: [["Período", "Semanas letivas", "Aulas Integrado", "Aulas Superior", "Total de aulas", "Média Integrado", "Média Superior", "Média semanal"]],
            body: corpo,
            styles: { fontSize: 8, cellPadding: 1.5, halign: "center", valign: "middle" },
            headStyles: { fillColor: verde, textColor: 255, fontStyle: "bold" },
            columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 24 } },
            didParseCell: d => {
                if (d.section === "body" && d.row.index === corpo.length - 1) {
                    d.cell.styles.fillColor = verdeClaro;
                    d.cell.styles.fontStyle = "bold";
                }
            },
            didDrawPage: cabecalho
        });
    }

    // ---------- semanas ----------
    const corpoSemanas = [];
    const tipos = []; // "semana" | "vazia" | "sep" | "sub" | "total"
    let n = 0;

    const addSemana = l => {
        corpoSemanas.push([++n, l.periodo, l.diasTexto, l.qtdDias, l.integrado, l.superior, l.total, l.total - (l.rec || 0) - (l.ex || 0), l.rec || 0, l.ex || 0]);
        tipos.push(l.total === 0 ? "vazia" : "semana");
    };

    if (r.anual) {
        r.porSemestre.forEach(s => {
            corpoSemanas.push([{ content: `${s.semestre}º SEMESTRE`, colSpan: 10 }]);
            tipos.push("sep");
            r.linhas.filter(l => l.semestre === s.semestre).forEach(addSemana);
            corpoSemanas.push([
                { content: `SUBTOTAL ${s.semestre}º SEMESTRE (média ${rad_num(s.mediaSemanal)}/sem)`, colSpan: 3 },
                s.dias, s.integrado, s.superior, s.total, s.total - (s.rec || 0) - (s.ex || 0), s.rec || 0, s.ex || 0
            ]);
            tipos.push("sub");
        });
    } else {
        r.linhas.forEach(addSemana);
    }

    corpoSemanas.push(
        [{ content: r.anual ? "TOTAL ANUAL" : "TOTAL DO SEMESTRE", colSpan: 3 }, res.diasTrabalhados, res.integrado, res.superior, res.total, res.total - (res.rec || 0) - (res.ex || 0), res.rec || 0, res.ex || 0],
        [{ content: "MÉDIA SEMANAL", colSpan: 3 }, rad_num(res.mediaDias), rad_num(res.mediaIntegrado), rad_num(res.mediaSuperior), rad_num(res.mediaSemanal), { content: "", colSpan: 3 }]
    );
    tipos.push("total", "total");

    pdf.autoTable({
        startY: pdf.lastAutoTable.finalY + 6,
        margin: margem,
        theme: "grid",
        head: [["Nº", "Semana", "Dias com aula", "Dias trab.", "Integrado", "Superior", "Total", "Normais", "REC", "EX"]],
        body: corpoSemanas,
        styles: { fontSize: 8, cellPadding: 1.4, halign: "center", valign: "middle" },
        headStyles: { fillColor: verde, textColor: 255, fontStyle: "bold" },
        columnStyles: {
            0: { cellWidth: 10 },
            1: { cellWidth: 32, halign: "left" },
            2: { halign: "left" }
        },
        didParseCell: d => {
            if (d.section !== "body") return;
            const t = tipos[d.row.index];
            if (t === "total" || t === "sub") {
                d.cell.styles.fontStyle = "bold";
                d.cell.styles.fillColor = verdeClaro;
            } else if (t === "sep") {
                d.cell.styles.fontStyle = "bold";
                d.cell.styles.fillColor = [200, 230, 201];
                d.cell.styles.halign = "left";
            } else if (t === "vazia") {
                d.cell.styles.textColor = [150, 150, 150];
            }
        },
        didDrawPage: cabecalho
    });

    // ---------- detalhamento ----------
    pdf.autoTable({
        startY: pdf.lastAutoTable.finalY + 6,
        margin: margem,
        theme: "grid",
        head: [["Modalidade", "Período", "Disciplina", "Turma", "Total", "Normais", "REC", "EX"]],
        body: r.detalhamento.map(d => [d.modalidade, d.periodo, d.disciplina, d.turma, d.total, d.total - (d.rec || 0) - (d.ex || 0), d.rec || 0, d.ex || 0]),
        styles: { fontSize: 8, cellPadding: 1.4, valign: "middle" },
        headStyles: { fillColor: verde, textColor: 255, fontStyle: "bold" },
        columnStyles: {
            0: { cellWidth: 24 },
            1: { cellWidth: 18 },
            4: { cellWidth: 14, halign: "center" },
            5: { cellWidth: 16, halign: "center" },
            6: { cellWidth: 12, halign: "center" },
            7: { cellWidth: 12, halign: "center" }
        },
        didDrawPage: cabecalho
    });

    // ---------- observações + assinatura ----------
    let y = pdf.lastAutoTable.finalY + 8;
    if (y > pageHeight - 55) { pdf.addPage(); cabecalho(); y = 40; }

    pdf.setFontSize(7.5);
    pdf.setFont("helvetica", "italic");
    const obs = pdf.splitTextToSize(
        "Observações: contabilizadas as aulas registradas no horário semanal (inclusive reposições, " +
        "aulas extras, sábados letivos, recuperações e exames)" +
        (res.rec || res.ex ? ` (REC: ${res.rec} | EX: ${res.ex}, já incluídas no total).` : ".") +
        ` Média semanal = total de aulas ÷ semanas letivas ${r.anual ? "do ano (1º + 2º semestre)" : "do semestre"}.`,
        pageWidth - 30
    );
    pdf.text(obs, 15, y);
    y += obs.length * 3.5 + 18;

    const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    const cidade = (typeof INSTITUICAO !== "undefined" && INSTITUICAO.CIDADE) || "";   // v26 (item AC)
    pdf.text(`${cidade ? cidade + ", " : ""}${hoje}.`, pageWidth / 2, y, { align: "center" });

    y += 18;
    pdf.line(pageWidth / 2 - 45, y, pageWidth / 2 + 45, y);
    pdf.text("Departamento de Apoio ao Ensino - DAPE", pageWidth / 2, y + 5, { align: "center" });

    // ---------- rodapé padrão ----------
    pdfRodape(pdf);

    const nomeArq = r.professor.normalize("NFD").replace(/[̀-ͯ]/g, "")
        .replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();
    const sufixo = r.anual ? "ANUAL" : `${r.periodo}SEM`;

    pdf.save(`RAD_${nomeArq}_${sufixo}_${anoSelecionado || ""}.pdf`);
}

// =====================================================
// INTEGRAÇÃO AUTOMÁTICA COM A ABA "RELATÓRIOS"
// (estende as funções do relatorios.js sem editá-lo)
// =====================================================

(function instalarRelatorioRAD() {

    // ---------- CSS ----------
    const css = document.createElement("style");
    css.textContent = `
      .rad-titulo{margin:10px 20px 0;font-size:1rem;color:var(--text);}
      .rad-titulo small{color:var(--text-secondary,#777);font-size:0.8125rem;margin-left:6px;}
      .rad-cards .estat-card span{font-size:1.75rem;}
      .rad-cards .rad-destaque{border:2px solid #2e7d32;}
      .rad-nota{margin:0 20px 15px;font-size:0.75rem;color:var(--text-secondary,#777);}
      #tabelaResumoRelatorio tr.rad-semana-vazia td{opacity:.5;}
      #tabelaResumoRelatorio tr.rad-linha-total td,
      .rad-tabela-semestres tr.rad-linha-total td{font-weight:bold;background:#e8f5e9 !important;color:#1b5e20;}
      #tabelaResumoRelatorio tr.rad-linha-subtotal td{font-weight:bold;background:#f1f8e9 !important;color:#33691e;}
      #tabelaResumoRelatorio tr.rad-linha-subtotal small{font-weight:normal;margin-left:4px;}
      #tabelaResumoRelatorio tr.rad-separador td{background:#c8e6c9 !important;color:#1b5e20;font-weight:bold;text-align:left;padding-left:10px;}
      .rad-semestres{margin:0 20px 12px;}
      .rad-medias{margin-bottom:0;}
      .rad-medias .estat-card{display:flex;flex-direction:column;gap:4px;}
      .rad-medias .rad-card-titulo{font-weight:700;font-size:0.75rem;letter-spacing:.3px;color:#2e7d32;}
      .rad-medias .estat-card span{font-size:2.125rem;}
      .rad-medias .rad-card-detalhe{font-size:0.75rem;line-height:1.5;}
      .rad-tabela-semestres{width:100%;border-collapse:collapse;font-size:0.8125rem;}
      .rad-tabela-semestres th{background:#2e7d32;color:#fff;padding:8px;border:1px solid var(--border-color,#ccc);}
      .rad-tabela-semestres td{padding:7px;text-align:center;border:1px solid var(--border-color,#ccc);}
    `;
    document.head.appendChild(css);

    // ---------- elementos da tela ----------
    const tipo = document.getElementById("selectTipoRelatorio");
    if (tipo && !tipo.querySelector('option[value="rad"]')) {
        tipo.insertAdjacentHTML("beforeend",
            '<option value="rad">Carga Horária Semanal (RAD)</option>');
    }

    const selProf = document.getElementById("selectProfessorRelatorio");
    if (selProf && !document.getElementById("selectSemestreRelatorio")) {
        selProf.insertAdjacentHTML("afterend",
            '<select id="selectSemestreRelatorio" aria-label="Período do relatório" style="display:none"></select>');
    }

    const container = document.getElementById("relatorioContainer");
    if (container && !document.getElementById("resumoRAD")) {
        container.insertAdjacentHTML("afterbegin",
            '<div id="resumoRAD" style="display:none"></div>');
    }

    // ---------- extensão das funções existentes ----------
    const orig = {
        inicializar: window.inicializarRelatorio,
        gerar: window.gerarRelatorio,
        esconder: window.esconderTodosSelects,
        limpar: window.limparTabelasRelatorio,
        exportar: window.exportarRelatorioAcademicoPDF
    };

    window.esconderTodosSelects = function () {
        orig.esconder();
        const s = document.getElementById("selectSemestreRelatorio");
        if (s) s.style.display = "none";
    };

    window.limparTabelasRelatorio = function () {
        orig.limpar();
        limparResumoRAD();
    };

    window.inicializarRelatorio = function () {
        limparResumoRAD();
        RAD_ULTIMO = null;

        const t = document.getElementById("selectTipoRelatorio").value;

        if (t !== "rad") {
            orig.inicializar();
            return;
        }

        // reaproveita a preparação do tipo "professor" e acrescenta o semestre
        document.getElementById("selectTipoRelatorio").value = "professor";
        orig.inicializar();
        document.getElementById("selectTipoRelatorio").value = "rad";
        Relatorio.tipo = "rad";

        window.limparTabelasRelatorio();
        document.getElementById("selectSemestreRelatorio").style.display = "block";
        carregarSemestresRAD();
    };

    window.gerarRelatorio = function () {
        if (Relatorio.tipo === "rad") {
            window.limparTabelasRelatorio();
            gerarRelatorioRAD();
            return;
        }
        orig.gerar();
    };

    window.exportarRelatorioAcademicoPDF = function () {
        if (Relatorio.tipo === "rad") {
            exportarRelatorioRADPDF();
            return;
        }
        orig.exportar();
    };

})();
