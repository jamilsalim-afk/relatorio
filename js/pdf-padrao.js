/* =====================================================
   pdf-padrao.js — CABEÇALHO, RODAPÉ E CORES DOS PDFs

   Todos os PDFs do sistema usam estas funções, para que
   fiquem idênticos em cabeçalho, rodapé e cores.
   O CONTEÚDO de cada relatório continua no seu arquivo.

   Uso:
     const topo = pdfCabecalho(pdf, "TÍTULO", ["Linha 1", "Linha 2"]);
     ...desenha o conteúdo a partir de "topo"...
     pdfRodape(pdf);       // antes de pdf.save()

   Faixas ocupadas (retrato e paisagem):
     • cabeçalho normal   : até 27 + 5 × (nº de linhas) mm
       (1 linha → conteúdo a partir de 32 mm)
     • cabeçalho compacto : grades em paisagem, conteúdo
       a partir de 26 mm (1 linha)
     • rodapé             : últimos 13 mm da página
===================================================== */

const PDF_PADRAO = {
    verde: [46, 125, 50],
    verdeClaro: [232, 245, 233],
    texto: [33, 33, 33],
    cinza: [90, 90, 90],
    linha: [200, 200, 200],

    instituicao: "INSTITUTO FEDERAL DE EDUCAÇÃO, CIÊNCIA E TECNOLOGIA DE RONDÔNIA - IFRO",
    campus: "CAMPUS CACOAL - Departamento de Apoio ao Ensino - DAPE",
    endereco: "IFRO - Campus Cacoal | BR 364, Km 228, Lote 2-A | (69) 3443-2445 | dape.cacoal@ifro.edu.br",

    // cabeçalho das tabelas (autoTable → headStyles)
    cabecalhoTabela: {
        fillColor: [46, 125, 50],
        textColor: [255, 255, 255],
        fontStyle: "bold"
    },

    // margem inferior mínima das tabelas (não invade o rodapé)
    margemInferior: 15
};

/* Altura (mm) onde o conteúdo pode começar, sem desenhar nada */
function pdfAlturaCabecalho(qtdLinhas = 1, compacto = false) {
    return compacto
        ? 21.5 + 4.5 * qtdLinhas
        : 27 + 5 * qtdLinhas;
}

/* Desenha o cabeçalho padrão e devolve o Y onde o conteúdo começa */
function pdfCabecalho(pdf, titulo, linhas = [], opcoes = {}) {

    const compacto = !!opcoes.compacto;
    const largura = pdf.internal.pageSize.getWidth();
    const margem = opcoes.margem ?? (compacto ? 4 : 12);
    const centro = largura / 2;

    linhas = (linhas || []).filter(Boolean);

    // Desenha só uma vez por página. Relatórios com várias tabelas
    // chamam o cabeçalho em cada tabela (didDrawPage); sem isto o
    // texto era impresso várias vezes por cima e ficava "borrado".
    const pagina = pdf.internal.getCurrentPageInfo().pageNumber;
    pdf.__paginasComCabecalho = pdf.__paginasComCabecalho || new Set();

    if (pdf.__paginasComCabecalho.has(pagina)) {
        return pdfAlturaCabecalho(linhas.length, compacto);
    }

    pdf.__paginasComCabecalho.add(pagina);

    // instituição
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(compacto ? 7.5 : 8.5);
    pdf.setTextColor(...PDF_PADRAO.texto);

    const y1 = compacto ? 7 : 9;
    pdf.text(PDF_PADRAO.instituicao, centro, y1, { align: "center" });
    pdf.text(PDF_PADRAO.campus, centro, y1 + (compacto ? 3.5 : 4), { align: "center" });

    // título
    let y = compacto ? 16.5 : 20;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(compacto ? 11.5 : 12);
    pdf.setTextColor(...PDF_PADRAO.verde);
    pdf.text(String(titulo || ""), centro, y, { align: "center" });

    // linhas de identificação (professor, turma, semana...)
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(compacto ? 8 : 9);
    pdf.setTextColor(...PDF_PADRAO.texto);

    linhas.forEach(l => {
        y += compacto ? 4.5 : 5;
        pdf.text(String(l), centro, y, { align: "center" });
    });

    // filete verde
    const yFilete = y + (compacto ? 2.5 : 3);
    pdf.setDrawColor(...PDF_PADRAO.verde);
    pdf.setLineWidth(0.5);
    pdf.line(margem, yFilete, largura - margem, yFilete);

    // devolve o estado padrão
    pdf.setLineWidth(0.2);
    pdf.setDrawColor(0, 0, 0);
    pdf.setTextColor(0, 0, 0);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);

    return yFilete + (compacto ? 2.5 : 4);
}

/* Rodapé padrão em TODAS as páginas (chamar antes de pdf.save) */
function pdfRodape(pdf, opcoes = {}) {

    const total = pdf.getNumberOfPages();
    const agora = new Date();
    const emitido =
        agora.toLocaleDateString("pt-BR") + " às " +
        agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

    for (let i = 1; i <= total; i++) {

        pdf.setPage(i);

        const largura = pdf.internal.pageSize.getWidth();
        const altura = pdf.internal.pageSize.getHeight();
        const margem = opcoes.margem ?? 12;

        pdf.setDrawColor(...PDF_PADRAO.verde);
        pdf.setLineWidth(0.3);
        pdf.line(margem, altura - 12, largura - margem, altura - 12);

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7.5);
        pdf.setTextColor(...PDF_PADRAO.texto);
        pdf.text(PDF_PADRAO.endereco, largura / 2, altura - 8, { align: "center" });

        pdf.setFontSize(7);
        pdf.setTextColor(...PDF_PADRAO.cinza);
        pdf.text(`Emitido em ${emitido}`, margem, altura - 4.5);
        pdf.text(`Página ${i} de ${total}`, largura - margem, altura - 4.5, { align: "right" });
    }

    pdf.setLineWidth(0.2);
    pdf.setDrawColor(0, 0, 0);
    pdf.setTextColor(0, 0, 0);
}
