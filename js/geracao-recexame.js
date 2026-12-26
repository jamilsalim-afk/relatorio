/* =====================================================
   geracao-recexame.js — Fase 3 (item AR, nº 322)
   Monta a RECUPERAÇÃO (Integrado) e o EXAME (Integrado e Superior)
   a partir da matriz, da designação e do calendário (planilha DATAS).

   Regras (nº 245 e seção "Geração de horário" do histórico)
   • Recuperação só no Integrado: 10% da CH dividida nas duas
     (CH ÷ 20 aulas em cada: 40 h = 2, 80 h = 4, 120 h = 6, 160 h = 8),
     em blocos de 2 aulas seguidas; adianta para os primeiros dias e
     junta as aulas do professor nos dias em que ele já vem.
     Usa todas as aulas + 13:00 (nunca 17:30); sem PPS nem bloqueios
     das turmas; as demandas dos professores não bloqueiam.
   • Exame (Integrado e Superior): disciplina com 2+ aulas semanais = 2
     aulas; com 1 = 1. É montado primeiro; a recuperação da disciplina
     termina pelo menos 48 h antes da prova.
   • Mesma disciplina da mesma série (Integrado: 1º, 2º, 3º ano;
     Superior: mesmo semestre): mesmo professor = uma aula só para
     todas as turmas; professores diferentes = mesmo horário.
   • Regras de ouro continuam: professor, turma e laboratório/quadra em
     um lugar só; até 7 aulas por dia; 2 turnos seguidos (nunca manhã e
     noite); jornada de 9 h; descanso de 11 h entre um dia e outro.
     As aulas normais do Superior nesses dias também contam.
   • No Superior, junta as noites de cada professor (menos dias).
   • REC_EXAME (DAPE): linha TURMA | DISCIPLINA | ETAPA | SITUACAO = RETIRADA
     tira aquela recuperação (REC1/REC2) ou exame (EXAME) da montagem.
   Texto da célula: "Disciplina - Professor [REC]" / "[EX]"
   (laboratório e quadra continuam com o ambiente no nome).
===================================================== */
(function (raiz) {
    "use strict";
    const X = (typeof module !== "undefined" && module.exports) ? require("./geracao-exportar.js") : raiz.EXPH;

    const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
    const min = h => { const m = String(h).match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; };
    const DSEM = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"];

    const SLOTS = {
        M: ["07:30 - 08:20", "08:20 - 09:10", "09:30 - 10:20", "10:20 - 11:10", "11:10 - 12:00"],
        T: ["13:00 - 13:50", "13:50 - 14:40", "14:40 - 15:30", "15:50 - 16:40", "16:40 - 17:30"],
        TS: ["17:30 - 18:20"],
        N: ["19:00 - 19:50", "19:50 - 20:40", "20:50 - 21:40", "21:40 - 22:30"]
    };
    const turnoDe = h => { const m = min(h); return m < 12 * 60 + 30 ? "M" : m < 18 * 60 + 40 ? "T" : "N"; };
    const fimDe = h => { const m = String(h).match(/-\s*(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : min(h) + 50; };

    // série: Integrado "1-A-AGROPECUÁRIA" → 1; Superior "3 SEMESTRE ZOOTECNIA" → 3
    const serie = t => (String(t).match(/^(\d+)/) || [])[1] || "";

    /* ---------- dias de um intervalo que têm aula ---------- */
    function diasDoIntervalo(ini, fim, mod, ctx) {
        const out = [];
        for (let d = X.data(ini); d <= X.data(fim); d.setDate(d.getDate() + 1)) {
            const dia = X.br(d), wd = d.getDay();
            if (wd === 0) continue;
            if (wd === 6 && !(ctx.refSabado && ctx.refSabado(dia, mod))) continue;
            if (ctx.isFeriado && ctx.isFeriado(dia)) continue;
            if (ctx.diaSemAula && ctx.diaSemAula(dia, mod)) continue;
            out.push(dia);
        }
        return out;
    }

    /* ---------- itens (o que montar) ----------
       linhas da designação: {disciplina, professor, turma, ch, aulas, ambiente, anp, mod} */
    function itens(desig, tipo, mod, retiradas) {
        const fora = new Set((retiradas || []).map(r => [norm(r.turma), norm(r.disciplina), norm(r.etapa)].join("|")));
        const grupos = {};
        desig.filter(l => l.mod === mod && l.professor && +l.ch > 0).forEach(l => {
            if (fora.has([norm(l.turma), norm(l.disciplina), norm(tipo)].join("|"))) return;
            let k;
            if (tipo === "EXAME") {
                k = `${norm(l.disciplina)}|${serie(l.turma)}`;
            } else k = `${norm(l.disciplina)}|${norm(l.professor)}|${serie(l.turma)}`;
            (grupos[k] = grupos[k] || []).push(l);
        });
        return Object.values(grupos).map(g => {
            const ls = g.slice().sort((a, b) => a.turma.localeCompare(b.turma, "pt-BR"));
            const semanais = Math.max(...ls.map(l => +l.aulas || 0));
            const n = tipo === "EXAME" ? (semanais >= 2 ? 2 : 1) : Math.max(1, Math.round((+ls[0].ch || 0) / 20));
            // na recuperação, mesmo professor + mesma série = juntas; no exame, todos juntos no mesmo horário
            return { tipo, mod, linhas: ls, n, profs: [...new Set(ls.map(l => l.professor))],
                turmas: ls.map(l => l.turma), amb: ls.map(l => l.ambiente || "") };
        });
    }

    /* ---------- ocupação ---------- */
    function novaOcupacao() { return { prof: {}, turma: {}, amb: {} }; }
    function ocupar(O, dia, h, profs, turmas, ambs) {
        profs.forEach(p => { const k = `${norm(p)}|${dia}`; (O.prof[k] = O.prof[k] || []).push(h); });
        turmas.forEach(t => { O.turma[`${t}|${dia}|${h}`] = true; });
        ambs.filter(Boolean).forEach(a => { O.amb[`${a}|${dia}|${h}`] = true; });
    }
    function anterior(dia) { const d = X.data(dia); d.setDate(d.getDate() - 1); return X.br(d); }
    function seguinte(dia) { const d = X.data(dia); d.setDate(d.getDate() + 1); return X.br(d); }

    // o professor pode ficar com estas aulas neste dia?
    function profPode(O, p, dia, hs, regras) {
        const k = `${norm(p)}|${dia}`, tem = O.prof[k] || [];
        if (hs.some(h => tem.includes(h))) return false;
        const todas = tem.concat(hs);
        if (todas.length > (regras.maxAulasDia || 7)) return false;
        const turnos = new Set(todas.map(turnoDe));
        if (turnos.has("M") && turnos.has("N")) return false;
        if (turnos.size > (regras.maxTurnos || 2)) return false;
        const ini = Math.min(...todas.map(min)), fim = Math.max(...todas.map(fimDe));
        if (fim - ini > (regras.jornadaMin || 540)) return false;
        const ontem = O.prof[`${norm(p)}|${anterior(dia)}`] || [], amanha = O.prof[`${norm(p)}|${seguinte(dia)}`] || [];
        if (ontem.length && (24 * 60 - Math.max(...ontem.map(fimDe)) + ini) < (regras.interMin || 660)) return false;
        if (amanha.length && (24 * 60 - fim + Math.min(...amanha.map(min))) < (regras.interMin || 660)) return false;
        return true;
    }

    /* ---------- montagem ----------
       ctx: { desig[], matriz[] (linhas da versão), datas{CHAVE: dd/mm/aaaa}, semestre 1|2,
              isFeriado, refSabado(dia, mod), diaSemAula(dia, mod), curto(nome),
              retiradas[], turnosTurma(turma) → ["M","T"…], regras{} }
       devolve { celulas: {"dia|h|turma": texto}, semNormal: {INTEGRADO:[ini,fim][], SUPERIOR:[…]},
                 naoCoube: [{tipo, turmas, disciplina, profs, faltam, motivo}], resumo } */
    function montar(ctx) {
        const D = ctx.datas || {}, s = ctx.semestre || 1, regras = ctx.regras || {};
        const O = novaOcupacao(), celulas = {}, naoCoube = [], marcadas = [];
        const curto = ctx.curto || (n => n);
        const janelas = {
            REC: s === 1 ? [D.RECUPERACAO_INTEGRADO_1_INICIO, D.RECUPERACAO_INTEGRADO_1_FIM] : [D.RECUPERACAO_INTEGRADO_2_INICIO, D.RECUPERACAO_INTEGRADO_2_FIM],
            EXI: s === 2 ? [D.EXAME_INTEGRADO_INICIO, D.EXAME_INTEGRADO_FIM] : [D.EXAME_INTEGRADO_1_INICIO, D.EXAME_INTEGRADO_1_FIM],
            EXS: s === 1 ? [D.EXAME_SUPERIOR_1_INICIO, D.EXAME_SUPERIOR_1_FIM] : [D.EXAME_SUPERIOR_2_INICIO, D.EXAME_SUPERIOR_2_FIM]
        };
        const ok = j => j && j[0] && j[1];
        const semNormal = { INTEGRADO: [], SUPERIOR: [] };
        if (ok(janelas.REC)) semNormal.INTEGRADO.push(janelas.REC);
        if (ok(janelas.EXI)) semNormal.INTEGRADO.push(janelas.EXI);
        if (ok(janelas.EXS)) semNormal.SUPERIOR.push(janelas.EXS);
        const dentro = (dia, js) => js.some(j => X.data(dia) >= X.data(j[0]) && X.data(dia) <= X.data(j[1]));

        // aulas normais que continuam acontecendo nesses dias (ex.: Superior até o fim do semestre)
        const todosDias = new Set();
        Object.values(janelas).filter(ok).forEach(j => ["INTEGRADO", "SUPERIOR"].forEach(m => diasDoIntervalo(j[0], j[1], m, ctx).forEach(d => todosDias.add(d))));
        const fim = { INTEGRADO: D[`INTEGRADO_${s}_FIM`], SUPERIOR: D[`SUPERIOR_${s}_FIM`] };
        todosDias.forEach(dia => ["INTEGRADO", "SUPERIOR"].forEach(m => {
            if (dentro(dia, semNormal[m])) return;
            if (fim[m] && X.data(dia) > X.data(fim[m])) return;
            if (!diasDoIntervalo(dia, dia, m, ctx).length) return;
            const wd = X.data(dia).getDay();
            const ref = wd === 6 ? String(ctx.refSabado(dia, m) || "").slice(0, 3) : DSEM[wd];
            (ctx.matriz || []).filter(l => l.mod === m && String(l.dia).slice(0, 3) === ref)
                .forEach(l => ocupar(O, dia, l.horario, [l.professor], [l.turma], [l.ambiente]));
        }));

        const texto = (l, tag) => X.textoCelula(l, curto) + " " + tag;
        const slotsDe = (it, tipo) => {
            const tur = it.turmas.map(t => (ctx.turnosTurma ? ctx.turnosTurma(t) : null) || (it.mod === "INTEGRADO" ? ["M", "T"] : ["N"]));
            // turnos em comum de todas as turmas do grupo
            const comum = ["M", "T", "N"].filter(t => tur.every(x => x.includes(t)));
            const usar = comum.length ? comum : tur[0];
            let hs = [];
            usar.forEach(t => { hs = hs.concat(SLOTS[t]); if (t === "T" && it.mod === "SUPERIOR" && tipo === "EX") hs = hs.concat(SLOTS.TS); });
            if (it.mod === "SUPERIOR") hs = hs.filter(h => h !== "13:00 - 13:50" || usar.includes("T"));
            return hs;
        };
        // blocos seguidos de k aulas dentro do mesmo turno (intervalo não separa)
        const blocos = (hs, k) => {
            const out = [];
            for (let i = 0; i + k <= hs.length; i++) {
                const b = hs.slice(i, i + k);
                if (new Set(b.map(turnoDe)).size === 1) out.push(b);
            }
            return out;
        };
        const cabe = (it, dia, b) => {
            if (it.turmas.some(t => b.some(h => O.turma[`${t}|${dia}|${h}`]))) return false;
            if (it.amb.filter(Boolean).some(a => b.some(h => O.amb[`${a}|${dia}|${h}`]))) return false;
            return it.profs.every(p => profPode(O, p, dia, b, regras));
        };
        const marcar = (it, dia, b, tag) => {
            b.forEach(h => {
                it.profs.forEach(p => { const k = `${norm(p)}|${dia}`; (O.prof[k] = O.prof[k] || []).push(h); });
                it.linhas.forEach(l => {
                    O.turma[`${l.turma}|${dia}|${h}`] = true;
                    if (l.ambiente) O.amb[`${l.ambiente}|${dia}|${h}`] = true;
                    celulas[`${dia}|${h}|${l.turma}`] = texto(l, tag);
                });
            });
            marcadas.push({ tipo: tag, dia, hs: b, it });
        };
        // turmas do grupo sem turno em comum (ex.: Agronomia de dia e Agronegócio à noite): separa
        const turnosDe = t => (ctx.turnosTurma ? ctx.turnosTurma(t) : null) || [];
        const separar = lista => {
            const out = [];
            lista.forEach(it => {
                const por = {};
                it.linhas.forEach(l => { const k = turnosDe(l.turma).slice().sort().join(","); (por[k] = por[k] || []).push(l); });
                const ks = Object.keys(por);
                if (ks.length < 2) { out.push(it); return; }
                ks.forEach(k => { const ls = por[k]; out.push({ ...it, linhas: ls, profs: [...new Set(ls.map(l => l.professor))], turmas: ls.map(l => l.turma), amb: ls.map(l => l.ambiente || "") }); });
            });
            return out;
        };
        const diasProf = (it, dias) => dias.filter(d => it.profs.some(p => (O.prof[`${norm(p)}|${d}`] || []).length));

        /* 1º) EXAMES (os dois, primeiro: a recuperação depende da data da prova) */
        const provas = {};   // "DISC|serie|INTEGRADO" → menor data/hora da prova
        const exames = [];
        if (ok(janelas.EXS)) exames.push(["SUPERIOR", janelas.EXS]);
        if (ok(janelas.EXI)) exames.push(["INTEGRADO", janelas.EXI]);
        exames.forEach(([mod, j]) => {
            const dias = diasDoIntervalo(j[0], j[1], mod, ctx);
            const lista = separar(itens(ctx.desig || [], "EXAME", mod, ctx.retiradas))
                .sort((a, b) => b.turmas.length - a.turmas.length || b.profs.length - a.profs.length || b.n - a.n);
            lista.forEach(it => {
                const hs = slotsDe(it, "EX");
                // professores: primeiro os dias em que já vêm (junta as noites); depois do mais cedo ao mais tarde
                const ordem = diasProf(it, dias).concat(dias.filter(d => !diasProf(it, dias).includes(d)));
                let feito = false;
                for (const dia of ordem) {
                    for (const b of blocos(hs, it.n)) if (cabe(it, dia, b)) { marcar(it, dia, b, "[EX]"); feito = true; break; }
                    if (feito) {
                        const k = `${norm(it.linhas[0].disciplina)}|${serie(it.turmas[0])}|${mod}`;
                        const t = X.data(dia).getTime() + min(marcadas[marcadas.length - 1].hs[0]) * 60000;
                        provas[k] = Math.min(provas[k] || Infinity, t);
                        break;
                    }
                }
                if (!feito) naoCoube.push({ tipo: "EXAME", mod, turmas: it.turmas, disciplina: it.linhas[0].disciplina, profs: it.profs, faltam: it.n, motivo: "sem horário livre para todas as turmas e professores juntos" });
            });
        });

        /* 2º) RECUPERAÇÃO do Integrado (blocos de 2, adiantando e juntando o professor) */
        if (ok(janelas.REC)) {
            const dias = diasDoIntervalo(janelas.REC[0], janelas.REC[1], "INTEGRADO", ctx);
            const lista = separar(itens(ctx.desig || [], s === 1 ? "REC1" : "REC2", "INTEGRADO", ctx.retiradas))
                .map(it => ({ ...it, tipo: "REC" }))
                .sort((a, b) => b.turmas.length - a.turmas.length || b.n - a.n);
            // professores com mais aulas de recuperação primeiro (os mais difíceis)
            const carga = {};
            lista.forEach(it => it.profs.forEach(p => { carga[p] = (carga[p] || 0) + it.n; }));
            lista.sort((a, b) => (carga[b.profs[0]] || 0) - (carga[a.profs[0]] || 0) || b.turmas.length - a.turmas.length);
            lista.forEach(it => {
                const k = `${norm(it.linhas[0].disciplina)}|${serie(it.turmas[0])}|INTEGRADO`;
                const limite = provas[k] ? provas[k] - 48 * 3600000 : Infinity;
                const hs = slotsDe(it, "REC").filter(h => h !== "17:30 - 18:20");
                let falta = it.n;
                const usados = new Set();
                while (falta > 0) {
                    const k2 = falta >= 2 ? 2 : 1;
                    // dias: os que o professor já vem, do mais cedo ao mais tarde; depois os outros
                    const ja = diasProf(it, dias), ordem = ja.concat(dias.filter(d => !ja.includes(d)));
                    let feito = false;
                    for (const dia of ordem) {
                        if (usados.has(dia) && ordem.length > usados.size) continue;   // espalha: um bloco por dia, se der
                        for (const b of blocos(hs, k2)) {
                            const fimAula = X.data(dia).getTime() + fimDe(b[b.length - 1]) * 60000;
                            if (fimAula > limite) continue;
                            if (cabe(it, dia, b)) { marcar(it, dia, b, "[REC]"); usados.add(dia); feito = true; break; }
                        }
                        if (feito) break;
                    }
                    if (!feito && k2 === 2) {
                        // não coube de 2 em 2: tenta 1 aula por vez
                        for (const dia of ordem) {
                            for (const b of blocos(hs, 1)) {
                                const fimAula = X.data(dia).getTime() + fimDe(b[0]) * 60000;
                                if (fimAula > limite) continue;
                                if (cabe(it, dia, b)) { marcar(it, dia, b, "[REC]"); usados.add(dia); feito = true; falta += 1; break; }
                            }
                            if (feito) break;
                        }
                    }
                    if (!feito) { naoCoube.push({ tipo: "RECUPERAÇÃO", mod: "INTEGRADO", turmas: it.turmas, disciplina: it.linhas[0].disciplina, profs: it.profs, faltam: falta, motivo: provas[k] ? "sem horário livre até 48 h antes da prova" : "sem horário livre" }); break; }
                    falta -= k2;
                }
            });
        }

        const conta = t => marcadas.filter(m => m.tipo === t).reduce((s2, m) => s2 + m.hs.length, 0);
        return { celulas, semNormal, naoCoube, janelas, resumo: { rec: conta("[REC]"), ex: conta("[EX]"), naoCoube: naoCoube.length } };
    }

    const API = { montar, itens, SLOTS, serie, diasDoIntervalo, profPode };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    else raiz.RECEX = API;
})(typeof window !== "undefined" ? window : globalThis);
