/* =====================================================
   geracao-exportar.js — Fase 3 (item AR, nº 322)
   Leva a matriz para as planilhas semanais de horário.

   Planilhas de horário (uma por modalidade, criadas pelo SAGA):
     • uma aba por semana: "SEM 01.02.27"
         linha 1  título
         linha 2  DATA | HORÁRIO | turmas…
         linha 3… os 6 dias (segunda a sábado), sempre com o
                   mesmo número de linhas por dia (LAYOUT)
     • GERAL     linha 1 = "" | "" | turmas; da linha 2 em diante
                 junta as abas semanais (fórmula) — é a aba que o
                 SAGA lê pela planilha mestra
     • _ESPELHO  o que o SAGA escreveu da última vez (mesmo
                 formato da GERAL, só valores). Célula da semana
                 diferente do espelho = editada à mão: fica como
                 está e vai para a lista.
     • MODELO    aba semanal vazia (para criar semana que falte)

   Regras da exportação
     • nunca mexe em data que já passou (antes de hoje);
     • só escreve dentro do intervalo escolhido e dentro do
       período letivo da modalidade;
     • feriado e evento que NÃO conta aula: célula vazia
       (regra da planilha EVENTOS);
     • sábado letivo: aulas do dia de referência (SABADOS_*);
       sábado que não é letivo fica vazio;
     • recuperação e exame (geracao-recexame.js): nos dias deles
       entram só as aulas [REC]/[EX] montadas (ctx.recex);
     • texto da célula: "Disciplina - Professor",
       laboratório "Disciplina_Lab 4 - Professor",
       aula não presencial "Disciplina_ANP - Professor".
   Funciona no navegador (EXPH) e no Node (testes).
===================================================== */
(function (raiz) {
    "use strict";

    const DIAS = ["SEG", "TER", "QUA", "QUI", "SEX", "SAB"];
    const NOMES = ["SEGUNDA-FEIRA", "TERÇA-FEIRA", "QUARTA-FEIRA", "QUINTA-FEIRA", "SEXTA-FEIRA", "SÁBADO"];

    // linhas de cada dia ("" = linha em branco entre os turnos)
    const MANHA = ["07:30 - 08:20", "08:20 - 09:10", "INTERVALO", "09:30 - 10:20", "10:20 - 11:10", "11:10 - 12:00", ""];
    const TARDE = ["13:00 - 13:50", "13:50 - 14:40", "14:40 - 15:30", "INTERVALO", "15:50 - 16:40", "16:40 - 17:30", "17:30 - 18:20", ""];
    const NOITE = ["19:00 - 19:50", "19:50 - 20:40", "INTERVALO", "20:50 - 21:40", "21:40 - 22:30", ""];
    const LAYOUT = {
        INTEGRADO: MANHA.concat(TARDE),
        SUPERIOR: MANHA.concat(TARDE, NOITE)
    };
    const layout = mod => LAYOUT[String(mod || "").toUpperCase()] || LAYOUT.SUPERIOR;
    const linhasPorSemana = mod => layout(mod).length * 6;

    /* ---------- datas ---------- */
    const pad = n => String(n).padStart(2, "0");
    const br = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    function data(txt) {
        if (txt instanceof Date) return new Date(txt.getFullYear(), txt.getMonth(), txt.getDate());
        const m = String(txt || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
    }
    function segunda(d) { const x = data(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    function maisDias(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

    // "SEM 01.02.27"
    function nomeAba(seg) {
        const d = data(seg);
        return `SEM ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
    }

    // segundas-feiras das semanas que têm algum dia entre ini e fim
    function semanas(ini, fim) {
        const out = [];
        for (let s = segunda(ini); s <= data(fim); s = maisDias(s, 7)) out.push(new Date(s));
        return out;
    }

    // a semana tem dia letivo? (dentro de algum período e não é tudo feriado/férias)
    function semanaLetiva(seg, periodos, ctx) {
        for (let i = 0; i < 6; i++) {
            const d = maisDias(seg, i);
            if (!periodos.some(p => d >= data(p.inicio) && d <= data(p.fim))) continue;
            if (i === 5) { if (ctx.refSabado && ctx.refSabado(br(d))) return true; continue; }
            if (ctx.isFeriado && ctx.isFeriado(br(d))) continue;
            if (ctx.diaSemAula && ctx.diaSemAula(br(d))) continue;
            return true;
        }
        return false;
    }

    /* ---------- texto da célula ---------- */
    function textoCelula(l, curto) {
        let d = String(l.disciplina || "").trim();
        const amb = String(l.ambiente || "").toUpperCase().replace(/\s+/g, "");
        const lab = amb.match(/^LAB(?:INF)?(\d+)$/);
        if (String(l.anp || "").toUpperCase() === "SIM") d += "_ANP";
        else if (lab) d += "_Lab " + lab[1];
        const p = (curto ? curto(l.professor) : l.professor) || l.professor || "";
        return `${d} - ${String(p).trim()}`;
    }

    /* ---------- índice da matriz: DIA|HORARIO|TURMA → texto ---------- */
    function indiceMatriz(linhas, curto) {
        const idx = {};
        (linhas || []).forEach(l => {
            const k = `${String(l.dia).slice(0, 3).toUpperCase()}|${String(l.horario).trim()}|${String(l.turma).trim()}`;
            const t = textoCelula(l, curto);
            // duas aulas no mesmo lugar (não deveria): junta com " / "
            idx[k] = idx[k] && idx[k] !== t ? idx[k] + " / " + t : t;
        });
        return idx;
    }

    /* ---------- grade de uma semana ----------
       ctx = { mod, turmas[], linhas (matriz), periodos [{inicio,fim}],
               de, ate (intervalo pedido), hoje,
               isFeriado(dia), refSabado(dia) → "SEG"…|null,
               naoConta(dia, horario, turma) → bool,
               diaSemAula(dia) → bool (dia todo sem aula), curto(nome) }
       devolve { aba, titulo, valores[][], escrever[][] (bool), dias[] } */
    function gradeSemana(seg, ctx) {
        const L = layout(ctx.mod);
        const idx = ctx._idx || (ctx._idx = indiceMatriz(ctx.linhas, ctx.curto));
        const hoje = data(ctx.hoje || new Date());
        const de = data(ctx.de), ate = data(ctx.ate);
        const valores = [], escrever = [], dias = [];
        for (let i = 0; i < 6; i++) {
            const d = maisDias(seg, i), dia = br(d);
            const noPeriodo = (ctx.periodos || []).some(p => d >= data(p.inicio) && d <= data(p.fim));
            const noPedido = (!de || d >= de) && (!ate || d <= ate);
            const podeEscrever = noPeriodo && noPedido && d >= hoje;
            let ref = DIAS[i], situacao = "LETIVO";
            if (!noPeriodo) situacao = "FORA";
            else if (i === 5) {
                const r = ctx.refSabado ? ctx.refSabado(dia) : null;
                if (r) ref = String(r).slice(0, 3).toUpperCase(); else situacao = "SEM_AULA";
            } else if (ctx.isFeriado && ctx.isFeriado(dia)) situacao = "FERIADO";
            else if (ctx.diaSemAula && ctx.diaSemAula(dia)) situacao = "SEM_AULA";
            const sn = ctx.recex && (ctx.recex.semNormal || {})[String(ctx.mod).toUpperCase()] || [];
            const semNormal = sn.some(j => d >= data(j[0]) && d <= data(j[1]));
            dias.push({ dia, situacao, ref, escreve: podeEscrever, recex: semNormal });
            L.forEach((h, j) => {
                const linha = [j === 0 ? dia : "", h], marca = [false, false];
                ctx.turmas.forEach(t => {
                    let v = "";
                    if (h === "INTERVALO") v = "INTERVALO";
                    else if (h && situacao === "LETIVO") {
                        // recuperação/exame: nesses dias só vale o que foi montado para eles
                        if (semNormal) v = (ctx.recex.celulas || {})[`${dia}|${h}|${t}`] || "";
                        else v = idx[`${ref}|${h}|${t}`] || "";
                        if (v && ctx.naoConta && ctx.naoConta(dia, h, t)) v = "";
                    }
                    linha.push(v);
                    // intervalo e linha em branco são estrutura: sempre iguais ao modelo
                    marca.push(podeEscrever && h !== "" && h !== "INTERVALO");
                });
                valores.push(linha); escrever.push(marca);
            });
        }
        const fimSem = maisDias(seg, 5);
        return {
            aba: nomeAba(seg),
            titulo: `HORÁRIO ${String(ctx.mod).toUpperCase()} – SEMANA DE ${br(seg)} A ${br(fimSem)}`,
            valores, escrever, dias
        };
    }

    // aba semanal vazia (estrutura) para criar as planilhas
    function semanaVazia(seg, mod, turmas) {
        const g = gradeSemana(seg, { mod, turmas, linhas: [], periodos: [], hoje: "01/01/1900" });
        return { aba: g.aba, titulo: g.titulo, valores: g.valores };
    }

    // fórmula da GERAL: junta as abas semanais em ordem
    function colunaLetra(n) { let s = ""; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }
    function formulaGeral(abas, mod, nTurmas) {
        const ult = colunaLetra(1 + nTurmas), n = linhasPorSemana(mod);
        return "={" + abas.map(a => `'${a}'!A3:${ult}${2 + n}`).join(";") + "}";
    }

    /* ---------- comparação com o que está na planilha ----------
       atual / espelho: matrizes do mesmo tamanho da grade.
       Devolve { escrever: [[lin, col, valor]], mantidas: [{dia, horario, turma, atual, novo}] } */
    function comparar(grade, atual, espelho, turmas) {
        const esc = [], mant = [];
        let diaAtual = "";
        grade.valores.forEach((linha, r) => {
            if (linha[0]) diaAtual = linha[0];
            for (let c = 2; c < linha.length; c++) {
                if (!grade.escrever[r][c]) continue;
                const novo = linha[c];
                const a = String((atual[r] || [])[c] ?? "").trim();
                const e = String((espelho[r] || [])[c] ?? "").trim();
                if (a === novo) continue;
                if (a !== "" && a !== e) { mant.push({ dia: diaAtual, horario: linha[1], turma: turmas[c - 2], atual: a, novo }); continue; }
                esc.push([r, c, novo]);
            }
        });
        return { escrever: esc, mantidas: mant };
    }

    const API = { DIAS, NOMES, LAYOUT, layout, linhasPorSemana, nomeAba, semanas, semanaLetiva, textoCelula, indiceMatriz,
        gradeSemana, semanaVazia, formulaGeral, colunaLetra, comparar, br, data, segunda };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    else raiz.EXPH = API;
})(typeof window !== "undefined" ? window : globalThis);
