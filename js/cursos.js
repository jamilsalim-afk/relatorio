/* =====================================================
   cursos.js — v26 (item U, pedidos nº 169–170)

   Aba CURSOS por ano (planilha mestra, chave CURSOS), desenhada
   como tabela de banco de dados — uma linha por curso:
     CHAVE            como o curso aparece no título da turma (única)
     NOME             nome completo
     ABREVIACAO       usada nos sábados e onde falta espaço
     MODALIDADE       chave da modalidade (opcional)
     COR              cor forte (#rrggbb): faixas do PDF e borda do cabeçalho
     COR_FUNDO        cor clara das células (opcional: deduzida da COR)
     COR_FUNDO_ESCURO fundo no tema escuro (opcional: deduzido da COR)
   O curso é reconhecido pelo NOME INTEIRO (sem pedaços como "MAT"
   ou "GEO"). Curso fora da aba: nome e cor automáticos, estáveis.
   ===================================================== */

let CURSOS_TAB = null;            // Map: chave normalizada → curso
const CUR_AVISOS = [];            // para o Diagnóstico

const cur_norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

function cur_hex(h) {
    const m = String(h || "").trim().match(/^#?([0-9a-f]{6})$/i);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const cur_mistura = (a, b, t) => a.map((x, i) => Math.round(x * (1 - t) + b[i] * t));

function cur_carregar(linhas) {
    CUR_AVISOS.length = 0;
    if (!linhas || linhas.length < 2) { CURSOS_TAB = null; return; }
    const cab = linhas[0].map(cur_norm);
    const col = n => cab.indexOf(n);
    const iC = col("CHAVE"), iN = col("NOME"), iA = col("ABREVIACAO"), iM = col("MODALIDADE"),
        iCor = col("COR"), iF = col("COR_FUNDO"), iE = col("COR_FUNDO_ESCURO"), iT = col("TURNOS");   // v27 (item AQ): turnos do curso
    if (iC < 0) { CUR_AVISOS.push({ tipo: "erro", texto: "A aba CURSOS não tem a coluna CHAVE." }); CURSOS_TAB = null; return; }
    const mapa = new Map(), cores = new Map();
    linhas.slice(1).forEach((l, i) => {
        const chave = String(l[iC] || "").trim();
        if (!chave) return;
        const k = cur_norm(chave);
        if (mapa.has(k)) { CUR_AVISOS.push({ tipo: "erro", texto: `CURSOS, linha ${i + 2}: a chave "${chave}" está repetida.` }); return; }
        const corTxt = iCor >= 0 ? String(l[iCor] || "").trim() : "";
        let forte = cur_hex(corTxt);
        if (corTxt && !forte) CUR_AVISOS.push({ tipo: "aviso", texto: `CURSOS, linha ${i + 2}: a cor "${corTxt}" não é válida (use #rrggbb). Ficou a cor automática.` });
        const auto = cursoAutomatico(chave);
        forte = forte || auto.forte;
        const claro = cur_hex(iF >= 0 ? l[iF] : "") || (cur_hex(corTxt) ? cur_mistura(forte, [255, 255, 255], 0.88) : auto.rgb);
        const escuro = cur_hex(iE >= 0 ? l[iE] : "") || cur_mistura(forte, [18, 18, 18], 0.75);
        const sig = forte.join(",");
        if (cur_hex(corTxt) && cores.has(sig)) CUR_AVISOS.push({ tipo: "aviso", texto: `CURSOS: "${chave}" e "${cores.get(sig)}" têm a mesma cor; ficam difíceis de diferenciar.` });
        if (cur_hex(corTxt)) cores.set(sig, chave);
        mapa.set(k, {
            chave, nome: (iN >= 0 && String(l[iN] || "").trim()) || chave,
            abrev: (iA >= 0 && String(l[iA] || "").trim()) || "",
            modalidade: iM >= 0 ? cur_norm(l[iM]) : "",
            turnos: iT >= 0 ? String(l[iT] || "").trim() : "",
            forte, claro, escuro
        });
    });
    CURSOS_TAB = mapa.size ? mapa : null;
    CUR_CACHE.clear();
}

// parte do título da turma que é o curso: "1-A-AGROPECUÁRIA" → "AGROPECUÁRIA"
function cur_nomeNaTurma(t) {
    return String(t || "").toUpperCase()
        .replace(/\b\d+\s*(º|°|O)?\s*(SEMESTRE|SEM|ANO|PERIODO|PERÍODO|MÓDULO|MODULO)?\b/g, " ")
        .replace(/\b(SEMESTRE|ANO|TURMA)\b/g, " ")
        .replace(/(^|[\s\-])[A-Z](?=[\s\-]|$)/g, " ")
        .replace(/[\-_]+/g, " ").replace(/\s+/g, " ").trim() || String(t || "").toUpperCase();
}

const CUR_CACHE = new Map();
function cur_daTurma(t) {
    if (!CURSOS_TAB) return null;
    const nome = cur_norm(cur_nomeNaTurma(t));
    if (CURSOS_TAB.has(nome)) return CURSOS_TAB.get(nome);
    // a chave pode vir junto de turno/sufixo ("ZOOTECNIA NOTURNO"): vale a palavra inteira
    let achado = null;
    CURSOS_TAB.forEach((c, k) => {
        if (new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(nome) && (!achado || k.length > cur_norm(achado.chave).length)) achado = c;
    });
    return achado;
}

/* getCursoInfo (substitui a lista fixa de cursos): sempre devolve
   cl "c-tab" e as cores; a cor vai em variáveis CSS na célula. */
window.getCursoInfo = function (t) {
    const k = String(t || "");
    if (CUR_CACHE.has(k)) return CUR_CACHE.get(k);
    const c = cur_daTurma(k);
    let info;
    if (c) info = { cl: "c-tab", rgb: c.claro, forte: c.forte, escuro: c.escuro, nome: c.chave.toUpperCase(), chave: c.chave, nomeCompleto: c.nome, abrev: c.abrev, auto: false };
    else {
        const a = cursoAutomatico(k);
        info = { cl: "c-tab", rgb: a.rgb, forte: a.forte, escuro: cur_mistura(a.forte, [18, 18, 18], 0.75), nome: a.nome, chave: a.nome, nomeCompleto: a.nome, abrev: "", auto: true };
    }
    CUR_CACHE.set(k, info);
    return info;
};

// variáveis CSS da cor do curso (tema claro, escuro e alto contraste ficam no CSS)
window.estiloCursoAuto = function (turma) {
    const c = getCursoInfo(turma);
    return `--curso-claro:rgb(${c.rgb.join(",")});--curso-escuro:rgb(${c.escuro.join(",")});--curso-forte:rgb(${c.forte.join(",")});`;
};

// "1-A-AGROPECUÁRIA" → "1-A" (o curso já aparece na faixa de cima do PDF)
window.rotuloTurmaPDF = function (t) {
    const c = getCursoInfo(t);
    const tokens = new Set(cur_norm(c.chave).split(" "));
    const curto = String(t).replace(/[A-Za-zÀ-ÿ]+/g, w => tokens.has(cur_norm(w)) ? "" : w)
        .replace(/\s*[-–]\s*[-–]+\s*/g, "-").replace(/^[\s\-–]+|[\s\-–]+$/g, "").replace(/\s+/g, " ").trim();
    return curto || t;
};

// abreviação do curso na turma (sábados): da aba; sem ela, o nome inteiro
function cur_abreviarTurma(nome) {
    const c = getCursoInfo(nome);
    let t = String(nome || "").toUpperCase().replace(/\b(\d+)\s*(SEMESTRE|ANO|PERIODO|PERÍODO)\b/g, "$1º");
    if (c.abrev) {
        const tokens = cur_norm(c.chave).split(" ");
        let posto = false;
        t = t.replace(/[A-ZÀ-Ÿ]+/g, w => {
            if (!tokens.includes(cur_norm(w))) return w;
            if (posto) return "";
            posto = true; return c.abrev.toUpperCase();
        });
    }
    return t.replace(/\s+/g, " ").trim();
}

// carrega a aba CURSOS junto com as outras planilhas opcionais
(function () {
    const orig = window.carregarPlanilhasOpcionais;
    if (typeof orig !== "function") return;
    window.carregarPlanilhasOpcionais = async function (...a) {
        const [r, cursos] = await Promise.all([orig.apply(this, a), typeof inst_ler === "function" ? inst_ler("CURSOS") : null]);
        try { cur_carregar(cursos); } catch (e) { console.warn("Cursos:", e); }
        return r;
    };
})();
