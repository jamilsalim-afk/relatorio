/* =====================================================
   marcacoes.js — v26 (item AD, pedidos nº 187–188)

   Aba MARCACOES por ano (planilha mestra, chave MARCACOES),
   tabela de banco de dados — uma linha por marcação especial:
     TEXTO            como aparece na célula (ex.: RESERVA ENSINO)
     ROTULO           nome na legenda e nas mensagens
     COR              cor do texto na tela (#rrggbb)
     COR_FUNDO        cor de fundo (tela e PDF; opcional)
     COR_PDF          cor da célula no PDF, se for diferente (opcional)
     CONTA_COMO_AULA  SIM ou NAO
     LEGENDA          SIM ou NAO (aparece na legenda do PDF)
   Substitui as listas fixas (Reserva ensino, PPS, Estudos
   individuais, Reunião, CAED…). Ficam no código só as palavras
   de estrutura do horário: INTERVALO, ALMOÇO, JANTAR, FERIADO,
   RECESSO e EVENTO.
   ===================================================== */

let MARC_TAB = [];
const MARC_ESTRUTURA = ["INTERVALO", "ALMOCO", "JANTAR", "FERIADO", "RECESSO", "EVENTO"];

const marc_norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const marc_hex = h => { const m = String(h || "").trim().match(/^#?([0-9a-f]{6})$/i); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const marc_sim = v => /^(SIM|S|TRUE|1|X)$/i.test(String(v || "").trim());

function marc_carregar(linhas) {
    MARC_TAB = [];
    if (linhas && linhas.length > 1) {
        const cab = linhas[0].map(marc_norm), c = n => cab.indexOf(n);
        linhas.slice(1).forEach(l => {
            const texto = String(l[c("TEXTO")] || "").trim();
            if (!texto) return;
            MARC_TAB.push({
                texto, norm: marc_norm(texto),
                rotulo: String(l[c("ROTULO")] || "").trim() || texto.charAt(0) + texto.slice(1).toLowerCase(),
                cor: marc_hex(l[c("COR")]), fundo: marc_hex(l[c("COR_FUNDO")]), pdf: marc_hex(l[c("COR_PDF")]),
                conta: c("CONTA_COMO_AULA") >= 0 ? marc_sim(l[c("CONTA_COMO_AULA")]) : false,
                legenda: c("LEGENDA") >= 0 ? marc_sim(l[c("LEGENDA")]) : true
            });
        });
        // a mais longa primeiro ("PPS/ATENDIMENTO" antes de "PPS")
        MARC_TAB.forEach((m, i) => m.classe = `marc-${i}`);
        MARC_TAB.sort((a, b) => b.norm.length - a.norm.length);
    }
    marc_estilos();
    marc_pdf();
}

// marcação de uma célula (texto já normalizado ou não)
function marc_daCelula(valor) {
    const v = marc_norm(valor);
    if (!v) return null;
    return MARC_TAB.find(m => v.includes(m.norm)) || null;
}

// "não é aula": só se a marcação disser CONTA_COMO_AULA = NAO
function marc_naoEhAula(discNorm) {
    const d = marc_norm(discNorm);
    if (MARC_ESTRUTURA.includes(d)) return true;
    return MARC_TAB.some(m => !m.conta && (d === m.norm || d.includes(m.norm)));
}

// classes e cores na tela (temas claro, escuro e alto contraste)
function marc_estilos() {
    let el = document.getElementById("marcacoesEstilo");
    if (!el) { el = document.createElement("style"); el.id = "marcacoesEstilo"; document.head.appendChild(el); }
    const rgb = c => `rgb(${c.join(",")})`;
    const claro = c => c.map(x => Math.round(x + (255 - x) * 0.55));
    el.textContent = MARC_TAB.map(m => [
        m.cor ? `.${m.classe}{ color:${rgb(m.cor)}; font-weight:700; }` : "",
        m.fundo ? `.${m.classe}{ background:${rgb(m.fundo)} !important; }` : "",
        m.cor ? `[data-theme="dark"] .${m.classe}{ color:${rgb(claro(m.cor))}; }` : "",
        m.fundo ? `[data-theme="dark"] .${m.classe}{ background:${rgb(m.fundo.map(x => Math.round(x * 0.22)))} !important; }` : "",
        `[data-contraste="alto"] .${m.classe}{ color:#ffe600; text-decoration:underline; background:#000 !important; }`
    ].join("\n")).join("\n");
}

// cores e rótulos na legenda dos PDFs
function marc_pdf() {
    if (typeof PDF_MARCACOES === "undefined") return;
    Object.keys(PDF_MARCACOES).filter(k => k.startsWith("marc-")).forEach(k => delete PDF_MARCACOES[k]);
    MARC_TAB.forEach(m => {
        const cor = m.pdf || m.fundo || (m.cor ? m.cor.map(x => Math.round(x + (255 - x) * 0.8)) : [235, 235, 235]);
        const escura = cor.reduce((s, x, i) => s + x * [0.299, 0.587, 0.114][i], 0) < 140;
        PDF_MARCACOES[m.classe] = { cor, rotulo: m.rotulo, branco: escura, legenda: m.legenda };
    });
}

(function () {
    const orig = window.carregarPlanilhasOpcionais;
    if (typeof orig !== "function") return;
    window.carregarPlanilhasOpcionais = async function (...a) {
        const [r, tab] = await Promise.all([orig.apply(this, a), typeof inst_ler === "function" ? inst_ler("MARCACOES") : null]);
        try { marc_carregar(tab); } catch (e) { console.warn("Marcações:", e); }
        return r;
    };
})();
