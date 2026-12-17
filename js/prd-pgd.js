/* =====================================================
   prd-pgd.js — PRD (Preparação Didática) e PGD
   (Programa de Gestão de Desempenho / trabalho remoto)

   Planilha de PROFESSORES, em um destes formatos:
   A) colunas PRD 1, PRD 2, PGD 1, PGD 2
      valores "SEGUNDA CEDO", "SEGUNDA TARDE" ... "SEXTA TARDE"
      (aceita também MANHÃ/MATUTINO e VESPERTINO)
   B) (v23.2, formato do IFRO Cacoal) uma coluna por dia e turno,
      marcada com X: "PRD - SEG M", "PRD - SEG T", "PRD TER M" …
      "PGD SEX T" (M = manhã, T = tarde)
   • duas marcações no mesmo dia = dia inteiro
   • não existe PRD/PGD à noite
   • PRD e PGD podem estar na mesma semana, nunca no
     mesmo turno (aviso de erro de cadastro para o DAPE)
   • aula num turno de PRD/PGD aparece em outra cor
     (conflito), a não ser que venha de um pedido de
     aula vaga APROVADO pelo DAPE: aí é aula regular
===================================================== */

const PP_DIAS = ["", "SEGUNDA", "TERÇA", "QUARTA", "QUINTA", "SEXTA"];
const PP_DIAS_LONGO = ["", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira"];
const PP_TURNO = { manha: "manhã", tarde: "tarde" };

function pp_chave(nome) {
    const completo = (typeof obterNomeCompletoProfessor === "function" && obterNomeCompletoProfessor(nome)) || nome || "";
    return normalizarTexto(String(completo).replace(/\[.*?\]/g, "").trim());
}

// "SEGUNDA CEDO" → {dia:1, turno:"manha"} | {erro}
function pp_lerMarcacao(txt) {
    const t = normalizarTexto(txt || "");
    if (!t) return null;
    const dias = { SEG: 1, TER: 2, QUA: 3, QUI: 4, SEX: 5 };
    const d = Object.keys(dias).find(k => t.includes(k));
    let turno = null;
    if (/CEDO|MANHA|MATUTINO/.test(t)) turno = "manha";
    else if (/TARDE|VESPERTINO/.test(t)) turno = "tarde";
    else if (/NOITE|NOTURNO/.test(t)) return { erro: `"${txt}": não existe PRD/PGD à noite` };
    if (!d || !turno) return { erro: `"${txt}": use o dia e CEDO ou TARDE (ex.: SEGUNDA CEDO)` };
    return { dia: dias[d], turno };
}

/* Mapa: chave do professor → { nome, PRD:[{dia,turno}], PGD:[...], erros:[] } */
function mapaPrdPgd() {
    const dados = typeof dadosProfessores !== "undefined" ? dadosProfessores : [];
    if (!dados || dados.length < 2) return {};
    const cab = dados[0].map(c => normalizarTexto(c).replace(/\s+/g, " "));
    const col = (tipo, n) => cab.findIndex(c => c === `${tipo} ${n}` || c === `${tipo}${n}` || c === `${tipo} - ${n}`);
    const cols = { PRD: [col("PRD", 1), col("PRD", 2)], PGD: [col("PGD", 1), col("PGD", 2)] };
    // formato B: uma coluna por dia/turno, marcada com X
    const DIAS_X = { SEG: 1, TER: 2, QUA: 3, QUI: 4, SEX: 5 };
    const grade = [];
    cab.forEach((c, i) => {
        const m = c.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim()
            .match(/^(PRD|PGD) (SEG|TER|QUA|QUI|SEX)[A-Z]* (M|T|MANHA|TARDE|CEDO|MATUTINO|VESPERTINO)$/);
        if (m) grade.push({ i, tipo: m[1], dia: DIAS_X[m[2]], turno: /^(T|TARDE|VESPERTINO)$/.test(m[3]) ? "tarde" : "manha" });
    });
    if ([...cols.PRD, ...cols.PGD].every(i => i < 0) && !grade.length) return {};

    const mapa = {};
    dados.slice(1).forEach(l => {
        const nome = (l[0] || "").trim();
        if (!nome) return;
        const reg = { nome, PRD: [], PGD: [], erros: [] };
        ["PRD", "PGD"].forEach(tipo => {
            cols[tipo].forEach(i => {
                if (i < 0) return;
                const m = pp_lerMarcacao(l[i]);
                if (!m) return;
                if (m.erro) reg.erros.push(`${tipo}: ${m.erro}`);
                else if (!reg[tipo].some(x => x.dia === m.dia && x.turno === m.turno)) reg[tipo].push(m);
            });
        });
        grade.forEach(g => {
            if (!String(l[g.i] || "").trim()) return;
            if (!reg[g.tipo].some(x => x.dia === g.dia && x.turno === g.turno)) reg[g.tipo].push({ dia: g.dia, turno: g.turno });
        });
        reg.PRD.forEach(a => {
            if (reg.PGD.some(b => b.dia === a.dia && b.turno === a.turno)) {
                reg.erros.push(`PRD e PGD no mesmo turno (${PP_DIAS_LONGO[a.dia]}, ${PP_TURNO[a.turno]})`);
            }
        });
        if (reg.PRD.length || reg.PGD.length || reg.erros.length) mapa[pp_chave(nome)] = reg;
    });
    return mapa;
}

// texto curto: "Segunda (dia inteiro)" / "Terça (manhã) e Quinta (tarde)"
function pp_descrever(lista) {
    const porDia = {};
    lista.forEach(m => { (porDia[m.dia] = porDia[m.dia] || []).push(m.turno); });
    return Object.keys(porDia).sort().map(d => {
        const t = porDia[d];
        const quando = t.includes("manha") && t.includes("tarde") ? "dia inteiro" : PP_TURNO[t[0]];
        return `${PP_DIAS_LONGO[d].replace("-feira", "")} (${quando})`;
    }).join(" e ");
}

// "PRD" | "PGD" | null para professor, dia da semana (1–5) e turno
function pp_marcadoEm(reg, dia, turno) {
    if (!reg) return null;
    if (reg.PRD.some(m => m.dia === dia && m.turno === turno)) return "PRD";
    if (reg.PGD.some(m => m.dia === dia && m.turno === turno)) return "PGD";
    return null;
}

/* ---------- pedidos aprovados (área restrita) ---------- */
const PP_APROVADAS = { lista: null, quando: 0 };

async function pp_carregarAprovadas() {
    if (PP_APROVADAS.lista && Date.now() - PP_APROVADAS.quando < 60000) return PP_APROVADAS.lista;
    if (typeof window.apiAreaRestrita !== "function") return [];
    const r = await window.apiAreaRestrita("aprovadas");
    PP_APROVADAS.lista = r && r.ok ? (r.aprovadas || []) : [];
    PP_APROVADAS.quando = Date.now();
    return PP_APROVADAS.lista;
}

function pp_ehAprovada(aprovadas, prof, data, horario, turma) {
    const k = pp_chave(prof);
    return (aprovadas || []).some(a =>
        a.data === data && normalizarTexto(a.horario) === normalizarTexto(horario) &&
        normalizarTexto(a.turma) === normalizarTexto(turma) && pp_chave(a.professor) === k);
}

/* Aulas de um professor em turno de PRD/PGD numa semana:
   [{data, horario, turma, disciplina, tipo, aprovada}] */
function pp_conflitosDaSemana(prof, reg, semana, aprovadas) {
    if (!reg) return [];
    const curto = typeof traduzirProfessor === "function" ? traduzirProfessor(prof) : prof;
    const aulas = (INDEX_PROFESSOR[curto] || INDEX_PROFESSOR[prof] || [])
        .filter(a => obterInicioSemana(a.data) === semana);
    const out = [];
    aulas.forEach(a => {
        const [d, m, y] = a.data.split("/").map(Number);
        const dia = new Date(y, m - 1, d).getDay();
        const turno = turnoDoHorario(a.horario);
        const tipo = pp_marcadoEm(reg, dia, turno);
        if (!tipo) return;
        out.push({ ...a, tipo, aprovada: pp_ehAprovada(aprovadas, reg.nome, a.data, a.horario, a.turma) });
    });
    return out;
}

/* ---------- ficha do professor (tela) ---------- */
async function pp_marcarFicha() {
    const prof = document.getElementById("selectProfessor")?.value;
    const semana = document.getElementById("selectSemanaProfessor")?.value;
    const box = document.getElementById("tabelaProfessor");
    if (!prof || !semana || !box) return;

    document.querySelectorAll(".pp-resumo").forEach(e => e.remove());
    const reg = mapaPrdPgd()[pp_chave(prof)];
    if (!reg) return;

    const aprovadas = await pp_carregarAprovadas();
    const tabela = box.querySelector("table");

    // resumo acima da grade
    const partes = [];
    if (reg.PRD.length) partes.push(`<span class="pp-selo pp-prd">PRD</span> ${pp_descrever(reg.PRD)}`);
    if (reg.PGD.length) partes.push(`<span class="pp-selo pp-pgd">PGD</span> ${pp_descrever(reg.PGD)}`);
    const conflitos = pp_conflitosDaSemana(prof, reg, semana, aprovadas).filter(c => !c.aprovada);
    const resumo = document.createElement("div");
    resumo.className = "pp-resumo";
    resumo.innerHTML = `
        <p class="pp-linha">${partes.join(" &nbsp;·&nbsp; ") || ""}</p>
        ${conflitos.length ? `<p class="pp-alerta" role="note">⚠ ${conflitos.length} aula${conflitos.length > 1 ? "s" : ""} em turno de PRD/PGD nesta semana — confirmar com o professor.</p>` : ""}
        ${reg.erros.length ? `<p class="pp-alerta" role="note">Cadastro: ${reg.erros.map(ch_escPP).join("; ")}</p>` : ""}`;
    box.parentNode.insertBefore(resumo, box);

    if (!tabela) return;
    // colunas 1..5 = segunda..sexta; linha → turno pelo horário da 1ª célula
    [...tabela.querySelectorAll("tbody tr")].forEach(tr => {
        const tds = tr.querySelectorAll("td");
        if (tds.length < 6) return;
        const horario = tds[0].textContent.trim();
        const turno = turnoDoHorario(horario);
        if (turno !== "manha" && turno !== "tarde") return;
        for (let dia = 1; dia <= 5; dia++) {
            const td = tds[dia];
            const tipo = pp_marcadoEm(reg, dia, turno);
            if (!td || !tipo) continue;
            td.classList.add(tipo === "PRD" ? "cel-prd" : "cel-pgd");
            const temAula = td.textContent.trim().length > 0;
            if (temAula) {
                const dataDia = tabela.querySelectorAll("thead th")[dia]?.textContent.match(/\d{2}\/\d{2}\/\d{4}/)?.[0];
                const pendente = conflitos.some(c => c.data === dataDia && normalizarTexto(c.horario) === normalizarTexto(horario));
                if (pendente) {
                    td.classList.add("cel-conflito");
                    td.setAttribute("title", `Aula em turno de ${tipo}: confirmar com o professor`);
                } else {
                    // veio de pedido de aula vaga aprovado pelo DAPE: é aula regular
                    td.insertAdjacentHTML("beforeend", `<div class="pp-tag pp-ok">aula vaga aprovada</div>`);
                }
            }
            td.insertAdjacentHTML("afterbegin", `<div class="pp-tag">${tipo}</div>`);
        }
    });
}

function ch_escPP(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- relatórios de PRD e de PGD ---------- */
async function gerarRelatorioPrdPgd(tipo) {
    const box = document.getElementById("resumoCH");
    if (!box) return;
    box.style.display = "block";
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Montando o relatório de ${tipo}…</div>`;

    const mapa = mapaPrdPgd();
    const semana = getSemanaAtual();
    const aprovadas = await pp_carregarAprovadas();

    const regs = Object.values(mapa);
    if (!regs.length) {
        box.innerHTML = `<p class="ch-aviso" role="note">A planilha de professores ainda não tem as colunas
            <strong>PRD 1, PRD 2, PGD 1 e PGD 2</strong> (valores como "SEGUNDA CEDO" ou "QUINTA TARDE").</p>`;
        window.PP_ULTIMO = null;
        return;
    }

    const porDia = {};
    for (let d = 1; d <= 5; d++) porDia[d] = [];
    regs.forEach(reg => {
        const lista = reg[tipo];
        const dias = [...new Set(lista.map(m => m.dia))];
        dias.forEach(d => {
            const turnos = lista.filter(m => m.dia === d).map(m => m.turno);
            const quando = turnos.includes("manha") && turnos.includes("tarde") ? "Dia inteiro" : (turnos[0] === "manha" ? "Manhã" : "Tarde");
            const conflitos = pp_conflitosDaSemana(reg.nome, reg, semana, aprovadas)
                .filter(c => c.tipo === tipo && !c.aprovada && new Date(c.data.split("/").reverse().join("-") + "T12:00").getDay() === d);
            porDia[d].push({ professor: reg.nome, quando, conflitos });
        });
    });
    Object.values(porDia).forEach(l => l.sort((a, b) => a.professor.localeCompare(b.professor, "pt-BR")));

    const erros = regs.filter(r => r.erros.length);
    window.PP_ULTIMO = { tipo, porDia, semana, erros };

    const nomeTipo = tipo === "PRD" ? "Preparação Didática (PRD)" : "Programa de Gestão de Desempenho (PGD)";
    let html = `
        <div class="rad-titulo"><strong>${nomeTipo}</strong> — quem está em ${tipo} em cada dia
            <small>(conflitos conferidos na semana de ${semana})</small></div>`;
    if (erros.length) {
        html += `<p class="ch-aviso" role="note"><strong>Conferir cadastro:</strong> ${erros.map(r => `${ch_escPP(r.nome)} — ${r.erros.map(ch_escPP).join("; ")}`).join(" | ")}</p>`;
    }
    html += `<div class="table-responsive"><table class="rad-tabela-semestres ch-tabela">
        <thead><tr><th>Dia</th><th>Professor</th><th>Turno</th><th>Situação na semana</th></tr></thead><tbody>`;
    for (let d = 1; d <= 5; d++) {
        const l = porDia[d];
        html += `<tr class="rad-separador"><td colspan="4">${PP_DIAS_LONGO[d]} — ${l.length} professor${l.length === 1 ? "" : "es"}</td></tr>`;
        if (!l.length) html += `<tr><td data-rotulo="Dia">${PP_DIAS_LONGO[d]}</td><td class="col-texto" colspan="3" data-rotulo="Professor">Ninguém em ${tipo}.</td></tr>`;
        l.forEach(x => {
            const sit = x.conflitos.length
                ? `<span class="ch-selo ch-alerta">${x.conflitos.length} aula${x.conflitos.length > 1 ? "s" : ""} no turno — confirmar</span>`
                : `<span class="ch-selo ch-ok">Sem conflito</span>`;
            html += `<tr class="${x.conflitos.length ? "pp-linha-conflito" : ""}">
                <td data-rotulo="Dia">${PP_DIAS_LONGO[d]}</td>
                <td class="col-texto" data-rotulo="Professor">${ch_escPP(x.professor)}</td>
                <td data-rotulo="Turno">${x.quando}</td>
                <td class="col-texto" data-rotulo="Situação">${sit}</td></tr>`;
        });
    }
    html += `</tbody></table></div>`;
    box.innerHTML = html;
    window.verificarRolagemTabelas?.();
}

function exportarRelatorioPrdPgdPDF() {
    const u = window.PP_ULTIMO;
    if (!u) { alert("Gere o relatório antes de baixar o PDF."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const titulo = u.tipo === "PRD" ? "RELATÓRIO DE PRD (PREPARAÇÃO DIDÁTICA)" : "RELATÓRIO DE PGD (PROGRAMA DE GESTÃO DE DESEMPENHO)";
    const linhas = [`Quem está em ${u.tipo} em cada dia | Conflitos conferidos na semana de ${u.semana}`];
    const topo = pdfCabecalho(pdf, titulo, linhas, { margem: 10 });
    const corpo = [];
    for (let d = 1; d <= 5; d++) {
        corpo.push([{ content: `${PP_DIAS_LONGO[d].toUpperCase()} — ${u.porDia[d].length}`, colSpan: 3,
            styles: { fillColor: PDF_PADRAO.verdeClaro, textColor: PDF_PADRAO.verde, fontStyle: "bold", halign: "left" } }]);
        if (!u.porDia[d].length) corpo.push([{ content: `Ninguém em ${u.tipo}.`, colSpan: 3, styles: { textColor: PDF_PADRAO.cinza } }]);
        u.porDia[d].forEach(x => corpo.push([x.professor, x.quando,
            x.conflitos.length ? `${x.conflitos.length} aula(s) no turno — confirmar` : "Sem conflito"]));
    }
    pdf.autoTable({
        startY: topo, theme: "grid", head: [["Professor", "Turno", "Situação na semana"]], body: corpo,
        styles: { fontSize: 8, cellPadding: 1.5, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela },
        columnStyles: { 1: { cellWidth: 30, halign: "center" }, 2: { cellWidth: 60 } },
        margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior },
        didParseCell: dd => {
            if (dd.section === "body" && dd.column.index === 2 && String(dd.cell.raw).includes("confirmar")) {
                dd.cell.styles.textColor = [183, 28, 28]; dd.cell.styles.fontStyle = "bold";
            }
        },
        didDrawPage: () => pdfCabecalho(pdf, titulo, linhas, { margem: 10 })
    });
    if (u.erros.length) {
        pdf.setFontSize(7); pdf.setTextColor(183, 28, 28);
        const y = pdf.lastAutoTable.finalY + 5;
        pdf.text(pdf.splitTextToSize("Conferir cadastro: " + u.erros.map(r => `${r.nome} — ${r.erros.join("; ")}`).join(" | "), 190), 10, y);
    }
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`RELATORIO ${u.tipo}`);
}

/* Aviso ao pedir aula vaga em turno de PRD/PGD (usado em area-restrita.js) */
function pp_avisoPedido(nomeProfessor, itens) {
    const reg = mapaPrdPgd()[pp_chave(nomeProfessor)];
    if (!reg) return null;
    const achados = [];
    (itens || []).forEach(it => {
        const [d, m, y] = String(it.data).split("/").map(Number);
        const dia = new Date(y, m - 1, d).getDay();
        const turno = turnoDoHorario(it.horario);
        const tipo = pp_marcadoEm(reg, dia, turno);
        if (tipo) achados.push(`${tipo} (${PP_DIAS_LONGO[dia].replace("-feira", "").toLowerCase()} à ${PP_TURNO[turno] === "manhã" ? "manhã" : "tarde"})`);
    });
    return achados.length ? [...new Set(achados)].join(", ") : null;
}

/* ---------- instalação ---------- */
(function instalarPrdPgd() {
    // ficha do professor: marca depois de desenhar
    const origRender = window.renderProfessor;
    if (typeof origRender === "function") {
        window.renderProfessor = function (...a) {
            const r = origRender.apply(this, a);
            setTimeout(() => pp_marcarFicha(), 0);
            return r;
        };
    }

    // relatórios: dois tipos novos
    const TIPOS = { prd: "PRD — Preparação Didática (por dia)", pgd: "PGD — Gestão de Desempenho (por dia)" };
    const sel = document.getElementById("selectTipoRelatorio");
    if (sel) Object.entries(TIPOS).forEach(([v, t]) => {
        if (!sel.querySelector(`option[value="${v}"]`)) sel.insertAdjacentHTML("beforeend", `<option value="${v}">${t}</option>`);
    });

    const orig = {
        inicializar: window.inicializarRelatorio,
        gerar: window.gerarRelatorio,
        exportar: window.exportarRelatorioAcademicoPDF
    };
    const meu = t => t === "prd" || t === "pgd";

    window.inicializarRelatorio = function () {
        const s = document.getElementById("selectTipoRelatorio");
        const t = s.value;
        if (!meu(t)) { orig.inicializar(); return; }
        s.value = "";
        orig.inicializar();
        s.value = t;
        Relatorio.tipo = t;
        document.getElementById("relatorioContainer").style.display = "block";
        document.getElementById("relatorioPlaceholder").style.display = "none";
        gerarRelatorioPrdPgd(t.toUpperCase());
    };
    window.gerarRelatorio = function () {
        if (meu(Relatorio.tipo)) { gerarRelatorioPrdPgd(Relatorio.tipo.toUpperCase()); return; }
        orig.gerar();
    };
    window.exportarRelatorioAcademicoPDF = function () {
        if (meu(Relatorio.tipo)) { exportarRelatorioPrdPgdPDF(); return; }
        orig.exportar();
    };
})();
