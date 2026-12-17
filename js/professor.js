function montarIndiceProfessores() {

    INDEX_PROFESSOR = {};
    INDEX_TURMA = {};
    BASE_GERAL.forEach(item => {

        const valor = (item.valor || "").trim();

        // =====================================================
        // ÍNDICE DE TURMAS (ENTRA TUDO)
        // =====================================================

        const turma = item.turma || "";

        // v25: célula com aulas juntas entra uma vez só no índice da turma, com o texto inteiro
        if (turma && item.parte > 0) { /* já entrou com a parte 0 */ }
        else if (turma && item.partes > 1) {
            if (!INDEX_TURMA[turma]) INDEX_TURMA[turma] = [];
            const pares = separarAulasJuntas(item.celula).map(p => p.split(" - "));
            INDEX_TURMA[turma].push({
                data: item.data, horario: item.horario, turma: item.turma, valor: item.celula,
                disciplina: [...new Set(pares.map(x => (x[0] || "").trim()))].join(" + "),
                professor: pares.map(x => x.slice(1).join(" - ").trim()).filter(Boolean).join(" + "),
                modalidade: item.modalidade
            });
        }
        else if (turma) {

            if (!INDEX_TURMA[turma]) {
                INDEX_TURMA[turma] = [];
            }

            let disciplina = "";
            let professor = "";

            if (valor.includes(" - ")) {

                const partes = valor.split(" - ");

                disciplina = partes[0].trim();
                professor = partes.slice(1).join(" - ").trim();

            }

            INDEX_TURMA[turma].push({
                data: item.data,
                horario: item.horario,
                turma: item.turma,
                valor: item.valor,
                disciplina,
                professor,
                modalidade: item.modalidade
            });

        }

        // =====================================================
        // ÍNDICE DE PROFESSORES (APENAS AULAS)
        // =====================================================

        if (!valor.includes(" - ")) {
            return;
        }

        const partes = valor.split(" - ");

        const disciplina = partes[0].trim();
        const professor = partes.slice(1).join(" - ").trim();

        if (!professor) return;

        const profNorm = normalizarProfessor(professor);

        if (!INDEX_PROFESSOR[profNorm]) {
            INDEX_PROFESSOR[profNorm] = [];
        }

        INDEX_PROFESSOR[profNorm].push({
            data: item.data,
            horario: item.horario,
            turma: item.turma,
            valor: item.valor,
            disciplina,
            professor,
            modalidade: item.modalidade
        });

    });

    console.log(
        "PROF INDEX OK:",
        Object.keys(INDEX_PROFESSOR).length
    );

    console.log(
        "TURMA INDEX OK:",
        Object.keys(INDEX_TURMA).length
    );
}

function normalizarProfessor(nome) {
    if (!nome) return "";
    return nome
        .toString()
        .toUpperCase()
        // remove [R], [EX], [REP], [+] etc
        .replace(/\[.*?\]/g, "")
        // remove *
        .replace(/\*/g, "")
        // remove espaços duplicados
        .replace(/\s+/g, " ")
        .trim();
}

function carregarListaProfessores() {

    const select =
        document.getElementById("selectProfessor");

    if (!select) return;

    select.innerHTML =
        '<option value="">Selecione um professor</option>';

    // Professores que realmente possuem aulas
    const professoresAtivos =
        Object.keys(INDEX_PROFESSOR);

    dadosProfessores
        .slice(1)
        .sort((a, b) =>
            (a[0] || "")
                .localeCompare(
                    b[0] || "",
                    "pt-BR"
                )
        )
        .forEach(linha => {

            const nomeCompleto =
                (linha[0] || "").trim();

            if (!nomeCompleto) return;

            const nomeCurto =
                normalizarProfessor(
                    linha[1] || nomeCompleto
                );

            // Só mostra quem possui aulas
            if (
                !professoresAtivos.includes(
                    nomeCurto
                )
            ) {
                return;
            }

            select.innerHTML += `
                <option value="${nomeCompleto}">
                    ${nomeCompleto}
                </option>
            `;
        });

    console.log(
        "Professores ativos:",
        professoresAtivos.length
    );
}

function traduzirProfessor(nomeCompleto) {
    if (!nomeCompleto) return "";
    const nomeNorm = normalizarProfessor(nomeCompleto);
    for (let i = 1; i < dadosProfessores.length; i++) {
        const nomeExibicao = normalizarProfessor(
                dadosProfessores[i][0]
            );

        const variacao = normalizarProfessor(
                dadosProfessores[i][1]
            );

        if (nomeExibicao === nomeNorm) {
            return variacao;
        }
    }
    return nomeNorm;
}

function obterNomeCompletoProfessor(nome) {
    if (!nome) return "";
    const nomeNorm = normalizarProfessor(nome);
    for (let i = 1; i < dadosProfessores.length; i++) {
        const nomeCompleto = (dadosProfessores[i][0] || "").trim();
        const nomeCurto = normalizarProfessor(
                dadosProfessores[i][1]
            );
        if (nomeCurto === nomeNorm) {
            return nomeCompleto;
        }
    }
    return nome;
}
  
function getDadosProfessor(professor, semana) {
    const profCurto = traduzirProfessor(professor);
    return (
        INDEX_PROFESSOR[profCurto] || []
    ).filter(aula => {
        const data = aula.data;
        const semanaAula = obterInicioSemana(data);
        return semanaAula === semana;
    });
}
  
function carregarSemanasProfessor(){
    const origem = document.getElementById('selectSemana');
    const destino = document.getElementById('selectSemanaProfessor');
    if(!origem || !destino) return;
    destino.innerHTML = origem.innerHTML;
    // 🔥 IMPORTANTE: evita disparo automático de onchange
    destino.value = origem.value;
    // 🔥 BLOQUEIA render automático nessa etapa
    destino.dataset.ready = "true";
}

function montarGradeProfessor(dados, professorSelecionado, semanaSelecionada) {
    const aulas = getDadosProfessor(
            professorSelecionado,
            semanaSelecionada
        );

    console.log("AULAS ENCONTRADAS:", aulas.length);
    const dias = [
        "SEGUNDA",
        "TERÇA",
        "QUARTA",
        "QUINTA",
        "SEXTA",
        "SÁBADO"
    ];

    const horarios = grade_horarios();   // v26 (item AB): horários das planilhas, sem lista fixa

    // ==============================
    // 🔥 GRADE BASE (TUDO ARRAY)
    // ==============================
    const grade = {};
    horarios.forEach(h => {
        grade[h] = {};
        dias.forEach(d => {
            grade[h][d] = [];
        });
    });

    // ==============================
    // 🔥 PREENCHIMENTO
    // ==============================
    aulas.forEach(aula => {
        const [d, m, a] = aula.data.split("/");
        const dt = new Date(a, m - 1, d);
        const diaSemana =
            [
                "DOMINGO",
                "SEGUNDA",
                "TERÇA",
                "QUARTA",
                "QUINTA",
                "SEXTA",
                "SÁBADO"
            ][dt.getDay()];

        // normaliza horário (evita erro de espaço)
        const horario = horarios.find(h =>
            h.trim() === (aula.horario || "").trim()
        );

        if (!horario) return;
        if (!grade[horario]) return;
        if (!grade[horario][diaSemana]) {
            grade[horario][diaSemana] = [];
        }

        const turma = aula.turma || "";
        const disciplina = aula.disciplina || "";
        grade[horario][diaSemana].push(`
            <div style="
                margin-bottom:4px;
                padding:3px;
                border-left:3px solid #15803d;
            ">
                <b>${turma}</b><br>
                ${disciplina}
                ${typeof evt_rotuloHTML === "function" ? evt_rotuloHTML(aula) : ""}
            </div>
        `);
    });

    return {
        dias,
        horarios,
        grade
    };
}

function renderProfessor(){
    const semanaEl = document.getElementById("selectSemanaProfessor");
    if (
        semanaEl &&
        semanaEl.dataset.ready !== "true"
    ){
        return;
    }

    const professor = document.getElementById("selectProfessor")?.value;
    const semana = semanaEl?.value;
    if (!professor || !semana) return;
    const container = document.getElementById("tabelaProfessor");
    const { dias, horarios, grade } =
        montarGradeProfessor(
            BASE_GERAL,
            professor,
            semana
        );
    
    const aulas = getDadosProfessor(
            professor,
            semana
        );

// ========================================
// Datas da semana (segunda até sábado)
// ========================================

const datasSemana = {};

const [diaIni, mesIni, anoIni] = semana.split("/");

const dataBase = new Date(
    anoIni,
    mesIni - 1,
    diaIni
);

const nomesDias = [
    "SEGUNDA",
    "TERÇA",
    "QUARTA",
    "QUINTA",
    "SEXTA",
    "SÁBADO"
];

for (let i = 0; i < 6; i++) {

    const data = new Date(dataBase);

    data.setDate(dataBase.getDate() + i);

    const dia = String(data.getDate()).padStart(2, "0");
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const ano = data.getFullYear();

    datasSemana[nomesDias[i]] =
        `${dia}/${mes}/${ano}`;

}
    
    const totalAulas = aulas.length;
    const totalTurmas = new Set(
            aulas.map(a => a.turma)
        ).size;

    const totalDias = new Set(
            aulas.map(a => a.data)
        ).size;

    let html = `

    <div style="
        display:flex;
        gap:15px;
        margin-bottom:15px;
        flex-wrap:wrap;
    ">

        <div style="
            background:var(--surface);
            color:var(--text);
            padding:15px;
            border-radius:10px;
            box-shadow:0 2px 6px rgba(0,0,0,.15);
            min-width:160px;
            text-align:center;
        ">
            <div style="font-size:0.75rem;color:var(--text-soft)">
                TOTAL DE AULAS
            </div>
            <div style="
                font-size:1.25rem;
                font-weight:bold;
                color:#2e7d32;
            ">
                ${totalAulas}
            </div>
        </div>

        <div style="
            background:var(--surface);
            color:var(--text);
            padding:15px;
            border-radius:10px;
            box-shadow:0 2px 6px rgba(0,0,0,.15);
            min-width:160px;
            text-align:center;
        ">
            <div style="font-size:0.75rem;color:var(--text-soft)">
                TURMAS
            </div>
            <div style="
                font-size:1.25rem;
                font-weight:bold;
                color:#1565c0;
            ">
                ${totalTurmas}
            </div>
        </div>

        <div style="
            background:var(--surface);
            color:var(--text);
            padding:15px;
            border-radius:10px;
            box-shadow:0 2px 6px rgba(0,0,0,.15);
            min-width:160px;
            text-align:center;
        ">
            <div style="font-size:0.75rem;color:var(--text-soft)">
                DIAS COM AULA
            </div>
            <div style="
                font-size:1.25rem;
                font-weight:bold;
                color:#ef6c00;
            ">
                ${totalDias}
            </div>
        </div>
    </div>

    <table style="
    width:100%;
    border-collapse:collapse;
    background:var(--surface);
    color:var(--text);
    font-size:0.625rem;
">

    <thead>

    <tr style="
        background:#15803d;
        color:white;
    ">
        <th style="padding:8px;border:1px solid #ccc">
            HORÁRIO
        </th>
    `;

    dias.forEach(d => {

    html += `
        <th style="
            padding:8px;
            border:1px solid #ccc;
            text-align:center;
            line-height:1.2;
        ">
            <div style="font-weight:bold">
                ${d}
            </div>
            <div style="
                font-size:0.5625rem;
                font-weight:normal;
            ">
                ${datasSemana[d] || ""}
            </div>
        </th>
    `;

});
    
    html += `
        </tr>
        </thead>
        <tbody>
    `;

    horarios.forEach(h => {
        if (grade_ehSeparador(h)) {   // v26 (item AB): separadores com os horários reais
            const idx = horarios.indexOf(h);
            html += `
            <tr style="
            background:var(${grade_ehRefeicao(h) ? "--caed" : "--intervalo"});
            color:var(--text);
            font-weight:bold;
            text-align:center;
            ">
            <td>${grade_rotuloSeparador(horarios, idx)}</td>
            <td colspan="6">${grade_nomeSeparador(h)}</td>
            </tr>
            `;
            return;
        }

        html += `<tr>`;
        html += `
            <td style="
                border:1px solid #ccc;
                padding:6px;
                font-weight:bold;
                text-align:center;
                background:var(--time-bg);
                color:var(--text);
            ">
                ${h}
            </td>
        `;

        dias.forEach(d => {

    const conteudo = grade[h]?.[d] || [];

    html += `
        <td style="
            border:1px solid #ccc;
            padding:6px;
            vertical-align:top;
            min-height:50px;
        ">
            ${Array.isArray(conteudo)
                ? conteudo.join("")
                : conteudo}
        </td>
    `;
});

        html += `</tr>`;
    });

    const aulasPorDia = {
        "SEGUNDA":0,
        "TERÇA":0,
        "QUARTA":0,
        "QUINTA":0,
        "SEXTA":0,
        "SÁBADO":0
    };

    aulas.forEach(aula => {
        const [d,m,a] = aula.data.split("/");
        const dt = new Date(a,m-1,d);
        const dia =
            [
                "DOMINGO",
                "SEGUNDA",
                "TERÇA",
                "QUARTA",
                "QUINTA",
                "SEXTA",
                "SÁBADO"
            ][dt.getDay()];

        if(aulasPorDia[dia] !== undefined){
            aulasPorDia[dia]++;
        }
    });

    html += `
    <tr style="
        background:var(--intervalo);
        color:var(--text);
        font-weight:bold;
        text-align:center;
    ">
        <td>AULAS / DIA</td>
        <td>${aulasPorDia["SEGUNDA"]}</td>
        <td>${aulasPorDia["TERÇA"]}</td>
        <td>${aulasPorDia["QUARTA"]}</td>
        <td>${aulasPorDia["QUINTA"]}</td>
        <td>${aulasPorDia["SEXTA"]}</td>
        <td>${aulasPorDia["SÁBADO"]}</td>
    </tr>
    `;

    html += `
        </tbody>
        </table>
    `;
    container.innerHTML = html;
}

// ======================================================
// 🔥 EXPORTAR FICHA DO PROFESSOR (PDF RETRATO)
// ======================================================
function exportarFichaProfessorPDF() {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4'); if (typeof pdf_semQuebra === "function") pdf_semQuebra(pdf);   // v26 (item T)
    const pageWidth = pdf.internal.pageSize.getWidth();
    const professor = document.getElementById("selectProfessor")?.value;
    const semana = document.getElementById("selectSemanaProfessor")?.value;
    if (!professor || !semana) return;
    const { dias, horarios, grade } = montarGradeProfessor(BASE_GERAL, professor, semana);
    const aulas = getDadosProfessor(professor, semana);
    // =====================================
// Datas do cabeçalho (segunda a sábado)
// =====================================

const datasSemana = {};

const [diaIni, mesIni, anoIni] = semana.split("/");

const dataBase = new Date(
    anoIni,
    mesIni - 1,
    diaIni
);

const nomesDias = [
    "SEGUNDA",
    "TERÇA",
    "QUARTA",
    "QUINTA",
    "SEXTA",
    "SÁBADO"
];

for (let i = 0; i < 6; i++) {

    const data = new Date(dataBase);

    data.setDate(dataBase.getDate() + i);

    const dia = String(data.getDate()).padStart(2, "0");
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const ano = data.getFullYear();

    datasSemana[nomesDias[i]] =
        `${dia}/${mes}/${ano}`;
}
    const totalAulasSegSex = aulas.filter(a => {
            const [dia, mes, ano] = a.data.split("/");
            const dt = new Date(ano, mes - 1, dia);
            return (dt.getDay() >= 1 && dt.getDay() <= 5);
        }).length;
    const totalAulasSab = aulas.filter(a => {
            const [dia, mes, ano] = a.data.split("/");
            const dt = new Date(ano, mes - 1, dia);
            return dt.getDay() === 6;
        }).length;
    const totalAulas = totalAulasSegSex + totalAulasSab;
    const totalTurmas = new Set(aulas.map(a => a.turma)).size;
    const totalDias = new Set(aulas.map(a => a.data)).size;
    // =====================================
    // CABEÇALHO PADRÃO (pdf-padrao.js)
    // =====================================
    pdfCabecalho(pdf, `FICHA DO PROFESSOR: ${professor}`, [`Semana de ${semana}`]);

    // =====================================
    // ESTATÍSTICAS
    // =====================================
    pdf.setDrawColor(180);
    pdf.roundedRect(10, 33, 60, 22, 2, 2);
    pdf.roundedRect(75, 33, 60, 22, 2, 2);
    pdf.roundedRect(140, 33, 60, 22, 2, 2);
    pdf.setFontSize(8);
    pdf.text(
        "TOTAL DE AULAS", 40, 38,
        { align: "center" }
    );
    pdf.text(
        "TURMAS", 105, 38,
        { align: "center" }
    );
    pdf.text(
        "DIAS COM AULA", 170, 38,
        { align: "center" }
    );
    pdf.setFontSize(18);
    pdf.setFont(undefined, "bold");

    pdf.text(String(totalAulas), 40, 46,
        { align: "center" }
    );
    pdf.text(String(totalTurmas), 105, 46,
        { align: "center" }
    );
    pdf.text(String(totalDias), 170, 46,
        { align: "center" }
    );
    pdf.setFontSize(7);
    pdf.setFont(undefined, "normal");
    pdf.text(
        `Seg-Sex: ${totalAulasSegSex} | Sáb: ${totalAulasSab}`,
        40, 52,
        { align: "center" }
    );
    // =====================================
    // CORPO DA TABELA
    // =====================================
    const body = horarios.map(h => {
        const separadores = { [h]: grade_nomeSeparador(h) };   // v26: qualquer separador

        if (grade_ehSeparador(h)) {
            return [
                separadores[h],
                {
                    content: separadores[h],
                    colSpan: 6,
                    styles: {
                        halign: "center",
                        fontStyle: "bold",
                        fillColor: [241, 245, 249]
                    }
                }
            ];
        }
        const row = [h];
        dias.forEach(d => {
            let conteudo = grade[h]?.[d] || [];
            let texto =
                Array.isArray(conteudo)
                    ? conteudo.join(" ")
                    : String(conteudo);
            texto = texto
                .replace(/<[^>]*>/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            row.push(texto);
        });
        return row;
    });

    // =====================================
    // v25.1 (nº 166): PRD e PGD na ficha em PDF, como na tela
    // =====================================
    const ppReg = (typeof mapaPrdPgd === "function" && typeof pp_chave === "function") ? mapaPrdPgd()[pp_chave(professor)] : null;
    const ppCelula = {};   // "linha|coluna" → "PRD" | "PGD"
    if (ppReg) {
        horarios.forEach((h, li) => {
            const turno = typeof turnoDoHorario === "function" ? turnoDoHorario(h) : null;
            if (turno !== "manha" && turno !== "tarde") return;
            dias.forEach((d, di) => {
                const diaNum = ["SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA"].indexOf(d) + 1;
                const tipo = diaNum ? pp_marcadoEm(ppReg, diaNum, turno) : null;
                if (!tipo) return;
                ppCelula[`${li}|${di + 1}`] = tipo;
                const atual = body[li][di + 1];
                body[li][di + 1] = atual ? `${tipo}\n${atual}` : tipo;
            });
        });
    }

    // =====================================
    // AULAS POR DIA
    // =====================================
    const aulasPorDia = dias.map(d => {
        return aulas.filter(a => {
            const [dia, mes, ano] = a.data.split("/");
            const dt = new Date(ano, mes - 1, dia);
            const nomeDia = [
                    "DOMINGO",
                    "SEGUNDA",
                    "TERÇA",
                    "QUARTA",
                    "QUINTA",
                    "SEXTA",
                    "SÁBADO"
                ][dt.getDay()];
            return nomeDia === d;
        }).length;
    });
    body.push([
        "AULAS/DIA",
        ...aulasPorDia
    ]);
    // =====================================
    // TABELA
    // =====================================
    if (ppReg && (ppReg.PRD.length || ppReg.PGD.length)) {
        const partes = [];
        if (ppReg.PRD.length) partes.push(`PRD: ${pp_descrever(ppReg.PRD).replace(/<[^>]*>/g, "")}`);
        if (ppReg.PGD.length) partes.push(`PGD: ${pp_descrever(ppReg.PGD).replace(/<[^>]*>/g, "")}`);
        pdf.setFontSize(7.5); pdf.setFont(undefined, "bold"); pdf.setTextColor(40);
        pdf.text(partes.join("   |   "), pageWidth / 2, 59, { align: "center" });
        pdf.setFont(undefined, "normal"); pdf.setTextColor(0);
    }
    pdf.autoTable({
       head: [[

    "Horário",

    ...dias.map(d =>
        `${d}\n${datasSemana[d]}`
    )

]],
        body,
        startY: 62,
        theme: "grid",
        styles: {
            fontSize: 6,
            cellPadding: 1,
            valign: "middle",
            halign: "center",
            overflow: "linebreak"
        },
        headStyles: {
    fillColor: PDF_PADRAO.verde,
    textColor: [255, 255, 255],
    halign: "center",
    valign: "middle",
    minCellHeight: 10,
    fontStyle: "bold"
},
        columnStyles: {
        0: {cellWidth: 20,
        halign: 'center'},
        1: {cellWidth: 28},
        2: {cellWidth: 28},
        3: {cellWidth: 28},
        4: {cellWidth: 28},
        5: {cellWidth: 28},
        6: {cellWidth: 28}
        },

        didParseCell: (data) => {
            // v25.1: turnos de PRD (azul-claro) e PGD (lilás-claro)
            const ppTipo = data.section === "body" ? ppCelula[`${data.row.index}|${data.column.index}`] : null;
            if (ppTipo) {
                data.cell.styles.fillColor = ppTipo === "PRD" ? [227, 238, 252] : [240, 232, 250];
                data.cell.styles.fontStyle = "bold";
            }
            if (
                data.row.index ===
                body.length - 1
            ) {
                data.cell.styles.fillColor =
                    [232, 245, 233];
                data.cell.styles.fontStyle =
                    "bold";
            }
        }
    });

    // =====================================
    // RODAPÉ PADRÃO
    // =====================================
    pdfRodape(pdf);
    // =====================================
    // SALVAR
    // =====================================
    const nomeArquivo =
        `${professor.replace(/\s+/g, '_')}_Semana_de_${semana.replace(/\//g, '-')}.pdf`;
    pdf.save(nomeArquivo);
}
