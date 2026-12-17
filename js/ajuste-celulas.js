/* =====================================================
   ajuste-celulas.js — v26 (item T, pedidos nº 167–168)

   Nomes de disciplina sem quebra no meio da palavra, sem mexer
   na largura das colunas (que continuam fixas e iguais):
   • a linha só quebra entre palavras ou logo depois da "/";
   • se uma palavra não cabe inteira, a letra daquela célula
     diminui aos poucos, até ~75% do tamanho normal;
   • se nem assim couber, hifenização do português (último recurso).
   Vale para a tela (Horário, Sábados, Turma, Professor,
   Laboratórios) e para os PDFs dessas grades.
   ===================================================== */

const AJ_MIN = 0.75, AJ_PASSO = 0.05;
const AJ_SELETOR = "#tabelaHorario td.aula-cell, #containerSabados td.aula-cell, #tabelaTurma td:not(:first-child), #tabelaProfessor td:not(:first-child), #tabelaLaboratorio td:not(:first-child)";

// permite quebrar logo depois da "/" (espaço de largura zero, invisível)
function aj_quebraNaBarra(td) {
    if (td.dataset.ajBarra) return;
    td.dataset.ajBarra = "1";
    const w = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
    const nos = [];
    while (w.nextNode()) if (/[^\s\/]\/[^\s\/]/.test(w.currentNode.nodeValue)) nos.push(w.currentNode);
    nos.forEach(n => { n.nodeValue = n.nodeValue.replace(/([^\s\/])\/(?=[^\s\/])/g, "$1/​"); });
}

const aj_estoura = td => td.scrollWidth > td.clientWidth + 1;

function aj_ajustar(raiz) {
    const celulas = [...(raiz || document).querySelectorAll(AJ_SELETOR)].filter(td => td.offsetParent && td.textContent.trim());
    // 1) prepara tudo e mede de uma vez (uma leitura de layout só)
    celulas.forEach(td => { td.style.fontSize = ""; td.classList.remove("aj-hifen"); td.classList.add("aj-sem-quebra"); aj_quebraNaBarra(td); });
    const estouradas = celulas.filter(aj_estoura);
    // 2) só as que estouram: letra menor aos poucos
    estouradas.forEach(td => {
        let f = 1;
        while (aj_estoura(td) && f - AJ_PASSO >= AJ_MIN - 1e-9) {
            f = +(f - AJ_PASSO).toFixed(2);
            td.style.fontSize = `${Math.round(f * 100)}%`;
        }
        if (aj_estoura(td)) td.classList.add("aj-hifen");   // último recurso
    });
    return estouradas.length;
}

let aj_pendente = 0;
function aj_agendar() {
    cancelAnimationFrame(aj_pendente);
    aj_pendente = requestAnimationFrame(() => { try { aj_ajustar(); } catch (e) { console.warn("Ajuste de células:", e); } });
}

(function () {
    ["renderizarTabela", "renderTurma", "renderProfessor", "renderLaboratorio", "alternarApenasSabados"].forEach(nome => {
        const orig = window[nome];
        if (typeof orig !== "function") return;
        window[nome] = function (...a) { const r = orig.apply(this, a); aj_agendar(); return r; };
    });
    let t = 0;
    window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(aj_agendar, 200); });
    // ao trocar de aba a grade pode ter sido desenhada escondida (sem medidas)
    document.addEventListener("click", e => { if (e.target.closest?.(".tab, .nav-inferior button")) setTimeout(aj_agendar, 60); });
})();

/* ---------- PDFs das grades ----------
   Chame pdf_semQuebra(pdf) logo depois de criar o jsPDF de uma grade.
   Nas células do corpo com coluna de largura fixa, a fonte diminui até
   ~75% para que nenhuma palavra seja cortada no meio; palavras com "/"
   podem quebrar logo depois da barra. */
function pdf_semQuebra(pdf) {
    pdf.__semQuebra = true;
    const api = window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API;
    if (!api || typeof api.autoTable !== "function" || api.autoTable.__semQuebra) return;
    const orig = api.autoTable;
    const nova = function (opcoes, ...resto) {
        if (!this.__semQuebra || !opcoes || typeof opcoes !== "object") return orig.call(this, opcoes, ...resto);
        const doc = this, user = opcoes.didParseCell, cols = opcoes.columnStyles || {};
        const o = Object.assign({}, opcoes, {
            didParseCell(data) {
                if (typeof user === "function") user(data);
                try { pdf_ajustarCelula(doc, data, cols); } catch (e) { }
            }
        });
        return orig.call(this, o, ...resto);
    };
    nova.__semQuebra = true;
    api.autoTable = nova;
}

function pdf_ajustarCelula(doc, data, cols) {
    if (data.section !== "body") return;
    const largura = (data.cell.colSpan || 1) === 1 ? +(cols[data.column.index] || {}).cellWidth : NaN;
    if (!largura) return;
    const st = data.cell.styles;
    const pad = typeof st.cellPadding === "number" ? st.cellPadding * 2
        : ((st.cellPadding?.left ?? st.cellPadding?.horizontal ?? 1) + (st.cellPadding?.right ?? st.cellPadding?.horizontal ?? 1));
    const util = largura - pad - 0.3;
    const base = st.fontSize || 8;
    doc.setFont(undefined, st.fontStyle || "normal");
    const larg = (txt, fs) => doc.getStringUnitWidth(txt) * fs / doc.internal.scaleFactor;
    // palavras que não cabem com "/" quebram depois da barra
    let linhas = (Array.isArray(data.cell.text) ? data.cell.text : [String(data.cell.text || "")]);
    linhas = linhas.map(l => l.split(/\s+/).map(p => (larg(p, base) > util && /[^\/]\/[^\/]/.test(p)) ? p.replace(/([^\/])\/(?=[^\/])/g, "$1/\n") : p).join(" "));
    data.cell.text = linhas.join("\n").split("\n");
    const palavras = data.cell.text.join(" ").split(/\s+/).filter(Boolean);
    if (!palavras.length) return;
    const maior = Math.max(...palavras.map(p => larg(p, 1)));
    if (maior * base <= util) return;
    st.fontSize = Math.max(base * AJ_MIN, Math.floor((util / maior) * 10) / 10);
}
