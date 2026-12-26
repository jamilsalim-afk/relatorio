/* =====================================================
   carga-horaria.js — CARGA HORÁRIA OFICIAL, RANKING
   E AULAS DIÁRIAS (área restrita → Relatórios)

   Planilha de DESIGNAÇÃO (cadastrada na planilha mestra
   com a chave DESIGNACAO e o ano):
       DISCIPLINA | PROFESSOR | TURMA | CH
   • CH em número de aulas (40, 60, 80, 100, 120, 160...)
   • Integrado: CH do ano. Superior: CH do semestre.
   • PROFESSOR pode ser o nome completo ou o curto.

   Regras de contagem
   • aula = célula "DISCIPLINA - PROFESSOR" (ehAulaValida)
   • dada      = data até hoje, fora de feriado
   • prevista  = data depois de hoje, fora de feriado
   • perdida   = aula lançada em data de feriado
   • reposição = [R]/[REP] (já entra nas dadas)
   • projeção  = dadas + previstas; saldo = projeção − CH
   • débito    = semana a semana contra a MATRIZ (horário
                 original): aula da matriz que não aconteceu
                 na semana; [+], [R] ou outro horário contam
                 como dadas; reposições [R] abatem o débito
   • ranking   = mesmo total da RAD ANUAL (mesma regra);
                 visível para todos os autenticados

   Este arquivo só ACRESCENTA três tipos de relatório.
   Os relatórios existentes não são alterados.
===================================================== */

const CH_ESTADO = {
    designacao: null,      // [{disciplina, professor, turma, ch}]
    chaveFonte: "",        // id|gid carregado (troca de ano recarrega)
    erro: "",
    ultimo: null,          // último relatório gerado (para o PDF)
    matriz: null,          // [{modalidade, semestre, diaSemana, horario, turma, disciplina, professor}]
    chaveMatriz: ""
};

/* -----------------------------------------------------
   MATRIZ = horário semanal original (o "combinado").
   Planilha mestra: MATRIZ_INTEGRADO e MATRIZ_SUPERIOR.

   Formato = igual à planilha de horários:
     coluna A = DATA (como no horário), B = horário,
     demais colunas = turmas.
   Cada semana copiada para a matriz vale a partir da
   segunda-feira daquela semana, até a próxima semana
   que aparecer mais abaixo (nova versão da matriz).
     Ex.: semana de 09/02 → vale de 09/02 até 02/08
          semana de 03/08 → vale de 03/08 em diante
   Também aceita o dia da semana escrito (SEGUNDA...),
   sem data: nesse caso vale o ano todo.
   (Opcional: _1 / _2 no fim da chave = só no 1º / 2º
    semestre, ex. MATRIZ_SUPERIOR_1.)
----------------------------------------------------- */

const CH_MATRIZES = [
    ["MATRIZ_INTEGRADO", "INTEGRADO", null],
    ["MATRIZ_INTEGRADO_1", "INTEGRADO", 1],
    ["MATRIZ_INTEGRADO_2", "INTEGRADO", 2],
    ["MATRIZ_SUPERIOR", "SUPERIOR", null],
    ["MATRIZ_SUPERIOR_1", "SUPERIOR", 1],
    ["MATRIZ_SUPERIOR_2", "SUPERIOR", 2]
];

function ch_diaDaSemana(txt) {
    const t = normalizarTexto(txt);
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)) return ch_data(t).getDay();
    const mapa = { DOM: 0, SEG: 1, TER: 2, QUA: 3, QUI: 4, SEX: 5, SAB: 6 };
    return mapa[t.slice(0, 3)] ?? null;
}

async function carregarMatriz() {

    const fontes = CH_MATRIZES.filter(([k]) => typeof SHEETS !== "undefined" && SHEETS[k]);
    const chave = fontes.map(([k]) => `${k}:${SHEETS[k].id}|${SHEETS[k].gid}`).join(";");

    if (!fontes.length) { CH_ESTADO.matriz = null; CH_ESTADO.chaveMatriz = ""; return null; }
    if (CH_ESTADO.matriz && CH_ESTADO.chaveMatriz === chave) return CH_ESTADO.matriz;

    const itens = [];
    for (const [k, modalidade, semestre] of fontes) {
        try {
            const url = `https://docs.google.com/spreadsheets/d/${SHEETS[k].id}/export?format=csv&gid=${SHEETS[k].gid}`;
            const dados = aplicarPreenchimentoParaBaixo(parseCSV(await (await fetch(url)).text()));
            const cab = dados[0] || [];
            dados.slice(1).forEach(l => {
                const txt0 = normalizarTexto(l[0]);
                const dia = ch_diaDaSemana(l[0]);
                if (dia === null) return;
                // linha com data → versão da matriz que começa nessa semana
                const ehData = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(txt0);
                const vigencia = ehData ? obterInicioSemana(txt0) : null;
                for (let c = 2; c < l.length; c++) {
                    const v = (l[c] || "").trim();
                    if (!ehAulaValida(v)) continue;
                    itens.push({
                        modalidade, semestre, vigencia, chave: k, diaSemana: dia, horario: l[1], turma: cab[c],
                        disciplina: obterDisciplinaRelatorio(v),
                        professor: obterProfessorRelatorio(v)
                    });
                }
            });
        } catch (e) {
            console.warn("Matriz", k, e);
        }
    }

    CH_ESTADO.matriz = itens;
    CH_ESTADO.chaveMatriz = chave;
    return itens;
}

/* Débito pela matriz: semana a semana (até hoje), para cada
   disciplina/turma do professor:
     esperado = aulas dele na matriz nos dias letivos da semana
                (dia que está na planilha, ou feriado nessa semana)
     dado     = aulas dele na semana, de qualquer jeito
                (normal, [+], [R], outro horário, sábado)
     débito   = esperado − dado, quando positivo
   Reposições [R] abatem o débito. */
function calcularDebitoMatriz(professor) {

    if (!CH_ESTADO.matriz || !CH_ESTADO.matriz.length) return null;

    const alvo = ch_prof(professor);
    const hoje = ch_hoje();
    const todas = CH_ESTADO.matriz;

    // versões (datas de início) de cada chave, em ordem
    const versoes = {};
    todas.forEach(m => {
        if (!m.vigencia) return;
        (versoes[m.chave] = versoes[m.chave] || new Set()).add(m.vigencia);
    });
    Object.keys(versoes).forEach(k => {
        versoes[k] = [...versoes[k]].sort((a, b) => ch_data(a) - ch_data(b));
    });

    // linhas da matriz que valem numa semana: em cada chave, a
    // última versão que começou até essa semana (ou a sem data)
    function matrizDaSemana(mod, seg, semestre) {
        const dSeg = ch_data(seg);
        const porChave = {};
        todas.forEach(m => {
            if (m.modalidade !== mod) return;
            if (m.semestre !== null && m.semestre !== semestre) return;
            (porChave[m.chave] = porChave[m.chave] || []).push(m);
        });
        const lista = [];
        Object.entries(porChave).forEach(([k, itens]) => {
            const vs = (versoes[k] || []).filter(v => ch_data(v) <= dSeg);
            const vigente = vs.length ? vs[vs.length - 1] : null;
            itens.forEach(m => { if (m.vigencia === vigente) lista.push(m); });
        });
        return lista.filter(m => ch_prof(m.professor) === alvo);
    }

    // dias existentes na planilha de cada modalidade
    const diasPlanilha = { INTEGRADO: new Set(), SUPERIOR: new Set() };
    BASE_GERAL.forEach(a => { if (a.data) diasPlanilha[a.modalidade]?.add(a.data); });

    const semanas = {};   // modalidade|segunda → { dias:Set, reais:{chave:n} }
    const sem = (mod, seg) => (semanas[`${mod}|${seg}`] = semanas[`${mod}|${seg}`] || { mod, seg, dias: new Set(), reais: {} });

    Object.entries(diasPlanilha).forEach(([mod, dias]) => {
        dias.forEach(d => {
            if (ch_data(d) > hoje) return;
            const s = sem(mod, obterInicioSemana(d));
            const dw = ch_data(d).getDay();
            if (dw >= 1 && dw <= 5) s.dias.add(d);
        });
    });

    // feriados dentro de semanas letivas também são dias "esperados"
    Object.values(semanas).forEach(s => {
        const ini = ch_data(s.seg);
        for (let i = 0; i < 5; i++) {
            const d = new Date(ini); d.setDate(d.getDate() + i);
            const txt = d.toLocaleDateString("pt-BR");
            if (d <= hoje && isFeriado(txt)) s.dias.add(txt);
        }
    });

    // o que ele realmente deu (qualquer forma; v24: recuperação e exame não pagam aula normal)
    BASE_GERAL.forEach(a => {
        if (!a.valor || !a.data || !ehAulaValida(a.valor) || isFeriado(a.data)) return;
        { const t = ch_tipo(a.valor, a); if (t === "recuperação" || t === "exame") return; }
        if (ch_data(a.data) > hoje) return;
        if (ch_prof(obterProfessorRelatorio(a.valor)) !== alvo) return;
        const s = semanas[`${a.modalidade}|${obterInicioSemana(a.data)}`];
        if (!s) return;
        const k = ch_chave(obterDisciplinaRelatorio(a.valor), professor, a.turma);
        s.reais[k] = (s.reais[k] || 0) + 1;
    });

    const porChave = {};     // chave → débito total
    const semanasDebito = [];

    Object.values(semanas)
        .sort((x, y) => ch_data(x.seg) - ch_data(y.seg))
        .forEach(s => {
            const semestre = rad_semestreDaData(s.seg);
            const esperados = {};
            matrizDaSemana(s.mod, s.seg, semestre)
                .forEach(m => {
                    const diaM = [...s.dias].find(d => ch_data(d).getDay() === m.diaSemana);
                    if (!diaM) return;
                    // v22: horário tomado por evento que não conta não gera débito
                    if (typeof evt_naoContaEm === "function" && evt_naoContaEm(diaM, m.horario, m.turma, s.mod)) return;
                    const k = ch_chave(m.disciplina, professor, m.turma);
                    if (!esperados[k]) esperados[k] = { n: 0, disciplina: m.disciplina, turma: m.turma };
                    esperados[k].n++;
                });

            Object.entries(esperados).forEach(([k, e]) => {
                const dado = s.reais[k] || 0;
                const deb = e.n - dado;
                if (deb > 0) {
                    porChave[k] = (porChave[k] || 0) + deb;
                    semanasDebito.push({ semana: s.seg, disciplina: e.disciplina, turma: e.turma, esperado: e.n, dado, debito: deb });
                }
            });
        });

    return { porChave, semanasDebito };
}

const CH_DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const CH_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
    "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function ch_esc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function ch_data(str) {
    const [d, m, a] = String(str).split("/").map(Number);
    return new Date(a, m - 1, d);
}

function ch_hoje() {
    const h = new Date();
    h.setHours(0, 0, 0, 0);
    return h;
}

function ch_num(v, casas = 0) {
    return Number(v || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: casas, maximumFractionDigits: casas
    });
}

function ch_pct(parte, todo) {
    if (!todo) return "—";
    return ch_num((parte / todo) * 100, 0) + "%";
}

// nome completo e normalizado, para comparar professores
function ch_prof(nome) {
    const completo = obterNomeCompletoProfessor((nome || "").trim()) || nome || "";
    return normalizarTexto(String(completo).replace(/\[.*?\]/g, "").replace(/\*/g, ""));
}

function ch_chave(disc, prof, turma) {
    // nº 322: "Disciplina_Lab 4" e "Disciplina_ANP" (células exportadas da matriz) = a disciplina da designação
    const d = String(disc || "").replace(/_(LAB\s*\d*|LABINF\s*\d*|ANP|QUADRA)\b.*$/i, "");
    return [normalizarTexto(d), ch_prof(prof), normalizarTexto(turma)].join("|");
}

// "07:30 - 08:20" → minutos, para ordenar as aulas do dia
function ch_minutos(horario) {
    const m = String(horario || "").match(/(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : 9999;
}

function ch_horarioCurto(h) {
    return String(h || "").replace(/\s*-\s*/, "–");
}

function ch_tipo(valor, ctx) {
    const v = normalizarTexto(valor);
    if (typeof regra_ehRec === "function" ? regra_ehRec(valor, ctx) : v.includes("[REC]")) return "recuperação";
    if (typeof regra_ehEx === "function" ? regra_ehEx(valor, ctx) : v.includes("[EX]")) return "exame";
    if (v.includes("[+]")) return "extra";
    if (v.includes("[R]") || v.includes("[REP]")) return "reposição";
    return "";
}

/* -----------------------------------------------------
   Planilha de designação
----------------------------------------------------- */

// v27 (nº 250): período da linha da designação → "ANUAL", "1" ou "2"
function desig_periodo(v) {
    const t = normalizarTexto(String(v || ""));
    const m = t.match(/([12])/);
    return /SEMESTRE|^\d{4}\/[12]$|^[12]$/.test(t) && m ? m[1] : "ANUAL";
}
// a linha vale no período "AAAA/1" ou "AAAA/2"?
function desig_valeNoPeriodo(d, periodo) {
    const s = String(periodo || "").split("/")[1];
    return !s || !d.periodo || d.periodo === "ANUAL" || d.periodo === s;
}

async function carregarDesignacao(forcar = false) {

    const fonte = typeof SHEETS !== "undefined" ? SHEETS.DESIGNACAO : null;

    if (!fonte) {
        CH_ESTADO.designacao = null;
        CH_ESTADO.chaveFonte = "";
        CH_ESTADO.erro = "sem-planilha";
        return null;
    }

    const chave = `${fonte.id}|${fonte.gid}`;
    if (!forcar && CH_ESTADO.designacao && CH_ESTADO.chaveFonte === chave) {
        return CH_ESTADO.designacao;
    }

    try {
        const url = `https://docs.google.com/spreadsheets/d/${fonte.id}/export?format=csv&gid=${fonte.gid}`;
        const res = await fetch(url);
        const linhas = parseCSV(await res.text());

        const cab = (linhas[0] || []).map(c => normalizarTexto(c));
        const col = nomes => cab.findIndex(c => nomes.some(n => c === n || c.startsWith(n)));
        const iDisc = col(["DISCIPLINA"]);
        const iProf = col(["PROFESSOR", "DOCENTE"]);
        const iTurma = col(["TURMA"]);
        const iCH = col(["CH", "CARGA"]);

        if ([iDisc, iProf, iTurma, iCH].some(i => i < 0)) {
            throw new Error("colunas");
        }

        // v27 (item AP): colunas opcionais da geração de horário
        const opc = n => cab.findIndex(c => c === n);
        const iIni = opc("INICIO"), iFim = opc("FIM"), iJun = opc("JUNCAO"), iSep = opc("SEPARAR"), iAmb = opc("AMBIENTE"), iAnp = opc("ANP"), iPer = opc("PERIODO");
        const lidas = linhas.slice(1)
            .map(l => ({
                disciplina: (l[iDisc] || "").trim(),
                professor: (l[iProf] || "").trim(),
                turma: (l[iTurma] || "").trim(),
                ch: parseInt(String(l[iCH] || "").replace(/\D/g, ""), 10) || 0,
                inicio: iIni >= 0 ? (l[iIni] || "").trim() : "", fim: iFim >= 0 ? (l[iFim] || "").trim() : "",
                juncao: iJun >= 0 ? (l[iJun] || "").trim().toUpperCase() : "", separar: iSep >= 0 ? (l[iSep] || "").trim().toUpperCase() : "",
                ambiente: iAmb >= 0 ? (l[iAmb] || "").trim().toUpperCase() : "", anp: iAnp >= 0 ? (parseInt(l[iAnp], 10) || 0) : 0,
                // v27 (nº 250): ANUAL, SEMESTRE 1 ou SEMESTRE 2 (vazio = vale o ano todo)
                periodo: iPer >= 0 ? desig_periodo(l[iPer]) : "ANUAL"
            }));
        CH_ESTADO.designacaoSemProfessor = lidas.filter(d => d.disciplina && d.turma && !d.professor);
        CH_ESTADO.designacao = lidas.filter(d => d.disciplina && d.professor && d.turma);

        CH_ESTADO.chaveFonte = chave;
        CH_ESTADO.erro = "";

    } catch (e) {
        console.warn("Designação:", e);
        CH_ESTADO.designacao = null;
        CH_ESTADO.erro = e.message === "colunas" ? "colunas" : "leitura";
    }

    return CH_ESTADO.designacao;
}

function avisoDesignacao() {
    if (CH_ESTADO.erro === "sem-planilha") {
        return `A planilha de designação ainda não está cadastrada na planilha mestra.
            Cadastre uma linha com a chave <strong>DESIGNACAO</strong>, o ano e o link da planilha
            (colunas DISCIPLINA, PROFESSOR, TURMA e CH). Até lá, o relatório mostra só o que está no horário.`;
    }
    if (CH_ESTADO.erro === "colunas") {
        return `A planilha de designação precisa ter as colunas <strong>DISCIPLINA</strong>,
            <strong>PROFESSOR</strong>, <strong>TURMA</strong> e <strong>CH</strong> na primeira linha.`;
    }
    if (CH_ESTADO.erro === "leitura") {
        return `Não foi possível ler a planilha de designação. Confira se ela está publicada
            ("qualquer pessoa com o link pode ver") e tente atualizar.`;
    }
    return "";
}

/* -----------------------------------------------------
   Cálculo da carga horária de um professor
----------------------------------------------------- */

function calcularCargaHoraria(professor) {

    const alvo = ch_prof(professor);
    const hoje = ch_hoje();
    const linhas = {};

    const nova = (disc, turma, modalidade) => ({
        disciplina: disc, turma, modalidade,
        ch: null, designada: false,
        dadas: 0, previstas: 0, perdidas: 0, repostas: 0, extras: 0, rec: 0, ex: 0
    });

    // 1) o que está designado
    (CH_ESTADO.designacao || [])
        .filter(d => ch_prof(d.professor) === alvo)
        .forEach(d => {
            const k = ch_chave(d.disciplina, d.professor, d.turma);
            const ehSup = (turmasSuperior || []).some(t => normalizarTexto(t) === normalizarTexto(d.turma));
            if (!linhas[k]) linhas[k] = nova(d.disciplina, d.turma, ehSup ? "SUPERIOR" : "INTEGRADO");
            linhas[k].ch = (linhas[k].ch || 0) + d.ch;
            linhas[k].designada = true;
        });

    // 2) o que está no horário
    BASE_GERAL.forEach(a => {
        if (!a.valor || !a.data || !ehAulaValida(a.valor)) return;
        if (ch_prof(obterProfessorRelatorio(a.valor)) !== alvo) return;

        const disc = obterDisciplinaRelatorio(a.valor);
        const k = ch_chave(disc, professor, a.turma);
        if (!linhas[k]) linhas[k] = nova(disc, a.turma, a.modalidade);
        const l = linhas[k];
        if (!l.modalidade) l.modalidade = a.modalidade;

        if (isFeriado(a.data)) { l.perdidas++; return; }

        // v24 (nº 108): recuperação e exame são aula dada pelo professor, mas
        // NÃO entram na CH da disciplina; ficam em colunas próprias
        const tipoRE = ch_tipo(a.valor, a);
        if (tipoRE === "recuperação" || tipoRE === "exame") {
            if (ch_data(a.data) <= hoje) { if (tipoRE === "recuperação") l.rec++; else l.ex++; }
            return;
        }

        if (ch_data(a.data) <= hoje) {
            l.dadas++;
            const t = ch_tipo(a.valor, a);
            if (t === "reposição") l.repostas++;
            if (t === "extra") l.extras++;
        } else {
            l.previstas++;
        }
    });

    // débito semanal pela matriz (se a matriz estiver cadastrada)
    const deb = calcularDebitoMatriz(professor);
    Object.entries(linhas).forEach(([k, l]) => {
        l.debito = deb ? (deb.porChave[k] || 0) : null;
        l.aRepor = deb ? Math.max(0, l.debito - l.repostas) : null;
    });

    const lista = Object.values(linhas).map(l => {
        const projecao = l.dadas + l.previstas;
        const r = { ...l, projecao };

        if (l.aRepor > 0) {
            r.saldo = l.ch === null ? null : projecao - l.ch;
            r.faltam = l.ch === null ? null : Math.max(0, l.ch - l.dadas);
            r.situacao = { texto: `Repor ${l.aRepor} (débito)`, classe: "ch-alerta" };
        } else if (l.ch === null) {
            r.saldo = null; r.faltam = null;
            r.situacao = { texto: "Não designada", classe: "ch-fora" };
        } else {
            r.saldo = projecao - l.ch;
            r.faltam = Math.max(0, l.ch - l.dadas);
            if (projecao === 0) {
                r.situacao = { texto: "Sem aula no horário", classe: "ch-alerta" };
            } else if (l.dadas >= l.ch) {
                r.situacao = l.dadas > l.ch
                    ? { texto: `Cumprida (+${l.dadas - l.ch})`, classe: "ch-ok" }
                    : { texto: "Cumprida", classe: "ch-ok" };
            } else if (r.saldo < 0) {
                r.situacao = { texto: `Repor ${-r.saldo} aula${r.saldo === -1 ? "" : "s"}`, classe: "ch-alerta" };
            } else if (r.saldo > 0) {
                r.situacao = { texto: `Acima do previsto (+${r.saldo})`, classe: "ch-acima" };
            } else {
                r.situacao = { texto: "Em dia", classe: "ch-ok" };
            }
        }
        return r;
    }).sort((a, b) =>
        String(b.modalidade).localeCompare(String(a.modalidade), "pt-BR") ||
        a.disciplina.localeCompare(b.disciplina, "pt-BR") ||
        a.turma.localeCompare(b.turma, "pt-BR"));

    const designadas = lista.filter(l => l.ch !== null);
    const tot = designadas.reduce((acc, l) => {
        acc.ch += l.ch; acc.dadas += l.dadas; acc.previstas += l.previstas;
        acc.perdidas += l.perdidas; acc.repostas += l.repostas;
        acc.rec += l.rec || 0; acc.ex += l.ex || 0;
        acc.repor += Math.max(0, -(l.saldo || 0));
        return acc;
    }, { ch: 0, dadas: 0, previstas: 0, perdidas: 0, repostas: 0, repor: 0, rec: 0, ex: 0 });

    tot.temMatriz = !!deb;
    tot.debito = deb ? lista.reduce((s, l) => s + (l.debito || 0), 0) : 0;
    tot.aRepor = deb ? lista.reduce((s, l) => s + (l.aRepor || 0), 0) : 0;
    const semanasDebito = deb ? deb.semanasDebito : [];

    const foraDesignacao = lista.filter(l => l.ch === null);
    tot.foraDadas = foraDesignacao.reduce((s, l) => s + l.dadas, 0);
    tot.foraPrevistas = foraDesignacao.reduce((s, l) => s + l.previstas, 0);
    tot.projecao = tot.dadas + tot.previstas;
    tot.faltam = Math.max(0, tot.ch - tot.dadas);

    return { professor, lista, tot, hoje, semanasDebito };
}

/* -----------------------------------------------------
   Ranking (mesma contagem da RAD ANUAL)
----------------------------------------------------- */

function calcularRanking() {

    const nomes = [...new Set((listaProfessores || []).map(n => n.trim()).filter(Boolean))];
    const designacao = CH_ESTADO.designacao || [];

    const linhas = nomes.map(nome => {
        const r = calcularRAD(nome, "ANUAL").resumo;
        const alvo = ch_prof(nome);
        const ch = designacao
            .filter(d => ch_prof(d.professor) === alvo)
            .reduce((s, d) => s + d.ch, 0);
        return {
            professor: nome,
            integrado: r.integrado,
            superior: r.superior,
            total: r.total,
            media: r.mediaSemanal,
            ch
        };
    }).sort((a, b) => b.total - a.total || a.professor.localeCompare(b.professor, "pt-BR"));

    // empate = mesma posição
    let pos = 0, anterior = null;
    linhas.forEach((l, i) => {
        if (l.total !== anterior) pos = i + 1;
        l.posicao = pos;
        anterior = l.total;
    });

    return linhas;
}

/* -----------------------------------------------------
   Aulas diárias de um professor (ano inteiro)
----------------------------------------------------- */

function calcularAulasDiarias(professor) {

    const alvo = ch_prof(professor);
    const dias = {};

    BASE_GERAL.forEach(a => {
        if (!a.valor || !a.data) return;
        // aqui entram também [REC] e [EX], identificados
        const disc = obterDisciplinaRelatorio(a.valor);
        const prof = obterProfessorRelatorio(a.valor);
        if (!disc || !prof || ch_prof(prof) !== alvo) return;
        if (NAO_E_AULA.includes(normalizarTexto(disc))) return;

        (dias[a.data] = dias[a.data] || []).push({
            horario: a.horario,
            disciplina: disc,
            turma: a.turma,
            modalidade: a.modalidade,
            tipo: ch_tipo(a.valor, a)
        });
    });

    const lista = ordenarDatasBR(Object.keys(dias)).map(data => {
        const aulas = dias[data]
            .sort((x, y) => ch_minutos(x.horario) - ch_minutos(y.horario))
            .map((a, i) => ({ ...a, ordem: i + 1 }));
        const dt = ch_data(data);
        return {
            data,
            diaSemana: CH_DIAS[dt.getDay()],
            mes: dt.getMonth(),
            feriado: isFeriado(data),
            aulas
        };
    });

    const total = lista.filter(l => !l.feriado).reduce((s, l) => s + l.aulas.length, 0);

    return { professor, lista, total, dias: lista.filter(l => !l.feriado).length };
}

function ch_textoAula(a) {
    const extra = a.tipo ? ` (${a.tipo})` : "";
    return `${a.ordem}ª aula · ${ch_horarioCurto(a.horario)} · ${a.disciplina} – ${a.turma}${extra}`;
}

/* -----------------------------------------------------
   Telas
----------------------------------------------------- */

function ch_caixa() { return document.getElementById("resumoCH"); }

function limparResumoCH() {
    const box = ch_caixa();
    if (box) { box.innerHTML = ""; box.style.display = "none"; }
    CH_ESTADO.ultimo = null;
}

function ch_mostrar(html) {
    const box = ch_caixa();
    box.style.display = "block";
    box.innerHTML = html;
    window.verificarRolagemTabelas?.();
}

function ch_sessao() {
    try { return JSON.parse(sessionStorage.getItem("saga-sessao") || "null"); }
    catch (e) { return null; }
}

function ch_ehDape() {
    return document.body.classList.contains("perfil-dape") || ch_sessao()?.perfil === "DAPE";
}

async function gerarRelatorioCH() {

    limparResumoCH();
    if (!Relatorio.professor) return;

    ch_mostrar(`<div class="relatorio-placeholder" role="status">Calculando a carga horária…</div>`);
    await Promise.all([carregarDesignacao(), carregarMatriz()]);

    const r = calcularCargaHoraria(Relatorio.professor);
    CH_ESTADO.ultimo = { tipo: "ch", dados: r };
    const t = r.tot;
    const aviso = avisoDesignacao();
    const hojeTxt = r.hoje.toLocaleDateString("pt-BR");
    const temCH = t.ch > 0;

    const linha = l => `
        <tr>
            <td class="col-texto" data-rotulo="Disciplina">${ch_esc(l.disciplina)}</td>
            <td class="col-texto" data-rotulo="Turma">${ch_esc(l.turma)}</td>
            <td data-rotulo="CH oficial">${l.ch === null ? "—" : l.ch}</td>
            <td data-rotulo="Normais dadas até hoje">${l.dadas}</td>
            <td data-rotulo="REC">${l.rec || "—"}</td>
            <td data-rotulo="EX">${l.ex || "—"}</td>
            <td data-rotulo="Total dado (normais + REC + EX)">${l.dadas + (l.rec || 0) + (l.ex || 0)}</td>
            <td data-rotulo="% da CH">${l.ch ? ch_pct(l.dadas, l.ch) : "—"}</td>
            <td data-rotulo="Faltam p/ CH">${l.faltam === null ? "—" : l.faltam}</td>
            <td data-rotulo="Previstas no horário">${l.previstas}</td>
            <td data-rotulo="Projeção final">${l.projecao}</td>
            <td data-rotulo="Saldo">${l.saldo === null ? "—" : (l.saldo > 0 ? "+" : "") + l.saldo}</td>
            <td data-rotulo="${t.temMatriz ? "Débito (matriz)" : "Perdidas (feriado)"}">${(t.temMatriz ? l.debito : l.perdidas) || "—"}</td>
            <td data-rotulo="Repostas [R]">${l.repostas || "—"}</td>
            <td class="col-texto" data-rotulo="Situação"><span class="ch-selo ${l.situacao.classe}">${ch_esc(l.situacao.texto)}</span></td>
        </tr>`;

    const bloco = (titulo, itens) => itens.length ? `
        <tr class="rad-separador"><td colspan="15">${titulo}</td></tr>
        ${itens.map(linha).join("")}` : "";

    ch_mostrar(`
        <div class="rad-titulo">
            <strong>${ch_esc(r.professor)}</strong> — Carga horária oficial ${ch_esc(anoSelecionado || "")}
            <small>(posição em ${hojeTxt})</small>
        </div>

        ${aviso ? `<p class="ch-aviso" role="note">${aviso}</p>` : ""}

        <div class="estatistica-cards rad-cards">
            <div class="estat-card rad-destaque">
                <span>${temCH ? ch_pct(t.dadas, t.ch) : "—"}</span>
                <small>da carga horária oficial cumprida</small>
                ${temCH ? `<div class="ch-barra" role="img" aria-label="${ch_pct(t.dadas, t.ch)} cumprido">
                    <i style="width:${Math.min(100, (t.dadas / t.ch) * 100).toFixed(1)}%"></i></div>` : ""}
            </div>
            <div class="estat-card">
                <span>${temCH ? t.ch : "—"}</span>
                <small>Aulas designadas (CH oficial)</small>
            </div>
            <div class="estat-card">
                <span>${t.dadas}</span>
                <small>Aulas dadas até hoje<br>(${t.repostas} reposições)</small>
            </div>
            <div class="estat-card">
                <span>${temCH ? t.faltam : "—"}</span>
                <small>Faltam para atingir a CH</small>
            </div>
            <div class="estat-card">
                <span>${t.previstas}</span>
                <small>Ainda previstas no horário</small>
            </div>
            ${t.temMatriz ? `
            <div class="estat-card ${t.aRepor ? "ch-card-alerta" : ""}">
                <span>${t.aRepor}</span>
                <small>Aulas a repor (débito)<br>${t.debito} em débito − ${t.repostas} repostas</small>
            </div>` : ""}
            <div class="estat-card ${t.repor ? "ch-card-alerta" : ""}">
                <span>${temCH ? t.repor : "—"}</span>
                <small>Faltam no horário<br>(horário não fecha a CH)</small>
            </div>
        </div>

        <p class="rad-nota">
            Conta como aula a célula "DISCIPLINA - PROFESSOR". Dadas = até hoje; previstas = o que ainda está no horário.
            Saldo = (dadas + previstas) − CH oficial: negativo indica aulas a repor; positivo, acima do previsto.
            ${t.temMatriz
                ? `Débito = semana a semana, aulas da matriz (horário original) que não aconteceram; aparecer com [+], [R] ou em outro horário conta como dada. Reposições [R] abatem o débito.`
                : `Sem matriz cadastrada: aulas lançadas em feriado contam como perdidas (${t.perdidas}). Cadastre a matriz (chave MATRIZ_INTEGRADO / MATRIZ_SUPERIOR) para o débito semanal.`}
            ${t.foraDadas + t.foraPrevistas ? `Há ${t.foraDadas + t.foraPrevistas} aulas no horário de disciplinas sem designação.` : ""}
            A CH da disciplina conta só as aulas normais. Recuperação [REC] e exame [EX] ficam em colunas próprias e entram no total dado pelo professor.
        </p>

        <div class="table-responsive">
            <table class="rad-tabela-semestres ch-tabela">
                <thead>
                    <tr>
                        <th>Disciplina</th><th>Turma</th><th>CH oficial</th><th>Normais dadas até hoje</th>
                        <th>REC</th><th>EX</th><th>Total dado</th>
                        <th>% da CH</th><th>Faltam p/ CH</th><th>Previstas no horário</th>
                        <th>Projeção final</th><th>Saldo</th><th>${t.temMatriz ? "Débito (matriz)" : "Perdidas (feriado)"}</th>
                        <th>Repostas [R]</th><th>Situação</th>
                    </tr>
                </thead>
                <tbody>
                    ${bloco("Cursos integrados (CH anual)", r.lista.filter(l => l.modalidade === "INTEGRADO"))}
                    ${bloco("Cursos superiores (CH do semestre)", r.lista.filter(l => l.modalidade !== "INTEGRADO"))}
                    ${temCH ? `<tr class="rad-linha-total">
                        <td class="col-texto" colspan="2">Total designado</td>
                        <td>${t.ch}</td><td>${t.dadas}</td><td>${t.rec || "—"}</td><td>${t.ex || "—"}</td><td>${t.dadas + t.rec + t.ex}</td><td>${ch_pct(t.dadas, t.ch)}</td>
                        <td>${t.faltam}</td><td>${t.previstas}</td><td>${t.projecao}</td>
                        <td>${t.projecao - t.ch > 0 ? "+" : ""}${t.projecao - t.ch}</td>
                        <td>${(t.temMatriz ? t.debito : t.perdidas) || "—"}</td><td>${t.repostas || "—"}</td>
                        <td class="col-texto">${t.aRepor ? `Repor ${t.aRepor} (débito)` : t.repor ? `Repor ${t.repor}` : "—"}</td>
                    </tr>` : ""}
                </tbody>
            </table>
        </div>

        ${r.semanasDebito.length ? `
        <div class="rad-titulo"><strong>Semanas com débito</strong> <small>(${r.semanasDebito.length})</small></div>
        <div class="table-responsive">
            <table class="rad-tabela-semestres ch-tabela">
                <thead><tr><th>Semana</th><th>Disciplina</th><th>Turma</th><th>Na matriz</th><th>Dadas</th><th>Débito</th></tr></thead>
                <tbody>${r.semanasDebito.map(w => `
                    <tr>
                        <td data-rotulo="Semana">${w.semana}</td>
                        <td class="col-texto" data-rotulo="Disciplina">${ch_esc(w.disciplina)}</td>
                        <td class="col-texto" data-rotulo="Turma">${ch_esc(w.turma)}</td>
                        <td data-rotulo="Na matriz">${w.esperado}</td>
                        <td data-rotulo="Dadas">${w.dado}</td>
                        <td data-rotulo="Débito"><strong>${w.debito}</strong></td>
                    </tr>`).join("")}</tbody>
            </table>
        </div>` : ""}
    `);
}

async function gerarRelatorioRanking() {

    limparResumoCH();
    ch_mostrar(`<div class="relatorio-placeholder" role="status">Montando o ranking…</div>`);
    await carregarDesignacao();

    const linhas = calcularRanking();
    const eu = ch_prof(ch_sessao()?.nome || "");
    const minha = linhas.find(l => ch_prof(l.professor) === eu);
    const visiveis = linhas;     // todos os autenticados veem a lista completa
    CH_ESTADO.ultimo = { tipo: "ranking", dados: { linhas: visiveis, total: linhas.length } };

    const linha = l => `
        <tr class="${ch_prof(l.professor) === eu ? "ch-eu" : ""}">
            <td data-rotulo="Posição"><strong>${l.posicao}º</strong></td>
            <td class="col-texto" data-rotulo="Professor">${ch_esc(l.professor)}</td>
            <td data-rotulo="Integrado">${l.integrado}</td>
            <td data-rotulo="Superior">${l.superior}</td>
            <td data-rotulo="Total no ano"><strong>${l.total}</strong></td>
            <td data-rotulo="Média semanal">${ch_num(l.media, 2)}</td>
            <td data-rotulo="CH oficial">${l.ch || "—"}</td>
            <td data-rotulo="% da CH">${l.ch ? ch_pct(l.total, l.ch) : "—"}</td>
        </tr>`;

    ch_mostrar(`
        <div class="rad-titulo">
            <strong>Ranking de aulas dos professores</strong> — ${ch_esc(anoSelecionado || "")}
            <small>(${linhas.length} professores)</small>
        </div>
        ${minha ? `<p class="ch-aviso" role="note">Você está em <strong>${minha.posicao}º lugar</strong> entre ${linhas.length} professores.</p>` : ""}
        <p class="rad-nota">
            Total de aulas no ano = mesma contagem da RAD anual (células "DISCIPLINA - PROFESSOR";
            com recuperação e exame). Só entram nomes da lista de professores. % da CH = total ÷ CH oficial designada.
        </p>
        <div class="table-responsive">
            <table class="rad-tabela-semestres ch-tabela">
                <thead><tr>
                    <th>Posição</th><th>Professor</th><th>Integrado</th><th>Superior</th>
                    <th>Total no ano</th><th>Média semanal</th><th>CH oficial</th><th>% da CH</th>
                </tr></thead>
                <tbody>${visiveis.map(linha).join("")}</tbody>
            </table>
        </div>
    `);
}

function gerarRelatorioDiario() {

    limparResumoCH();
    if (!Relatorio.professor) return;

    const r = calcularAulasDiarias(Relatorio.professor);
    CH_ESTADO.ultimo = { tipo: "diario", dados: r };

    if (!r.lista.length) {
        ch_mostrar(`<div class="relatorio-placeholder">Nenhuma aula encontrada para ${ch_esc(r.professor)} em ${ch_esc(anoSelecionado || "")}.</div>`);
        return;
    }

    let mesAtual = -1;
    const linhas = r.lista.map(d => {
        let sep = "";
        if (d.mes !== mesAtual) {
            mesAtual = d.mes;
            const doMes = r.lista.filter(x => x.mes === d.mes && !x.feriado);
            const n = doMes.reduce((s, x) => s + x.aulas.length, 0);
            sep = `<tr class="rad-separador"><td colspan="4">${CH_MESES[d.mes]} — ${n} aula${n === 1 ? "" : "s"} em ${doMes.length} dia${doMes.length === 1 ? "" : "s"}</td></tr>`;
        }
        return sep + `
        <tr class="${d.feriado ? "ch-feriado" : ""}">
            <td data-rotulo="Data"><strong>${d.data}</strong></td>
            <td class="col-texto" data-rotulo="Dia">${d.diaSemana}${d.feriado ? " · feriado" : ""}</td>
            <td data-rotulo="Aulas">${d.aulas.length}</td>
            <td class="col-texto ch-lista-aulas" data-rotulo="Onde deu aula">
                <ul>${d.aulas.map(a => `<li>${ch_esc(ch_textoAula(a))}</li>`).join("")}</ul>
            </td>
        </tr>`;
    }).join("");

    ch_mostrar(`
        <div class="rad-titulo">
            <strong>${ch_esc(r.professor)}</strong> — Aulas diárias ${ch_esc(anoSelecionado || "")}
            <small>(${r.total} aulas em ${r.dias} dias)</small>
        </div>
        <p class="rad-nota">
            "1ª aula" é a primeira aula do professor naquele dia, em ordem de horário.
            Reposição, extra, recuperação e exame aparecem identificados. Dias de feriado com aula lançada ficam destacados.
        </p>
        <div class="table-responsive">
            <table class="rad-tabela-semestres ch-tabela ch-diario">
                <thead><tr><th>Data</th><th>Dia</th><th>Aulas</th><th>Onde deu aula</th></tr></thead>
                <tbody>${linhas}</tbody>
            </table>
        </div>
    `);
}

/* -----------------------------------------------------
   PDFs (cabeçalho e rodapé padrão)
----------------------------------------------------- */

function ch_pdfTabela(pdf, opcoes) {
    pdf.autoTable({
        theme: "grid",
        styles: { fontSize: 7.5, cellPadding: 1.4, valign: "middle", halign: "center",
                  lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela, halign: "center" },
        alternateRowStyles: { fillColor: [248, 251, 248] },
        ...opcoes,
        margin: { left: 10, right: 10, bottom: PDF_PADRAO.margemInferior, ...(opcoes.margin || {}) }
    });
}

function exportarRelatorioCHPDF() {

    const u = CH_ESTADO.ultimo;
    if (!u) { alert("Gere o relatório antes de baixar o PDF."); return; }

    const { jsPDF } = window.jspdf;
    const ano = anoSelecionado || "";

    if (u.tipo === "ch") {
        const r = u.dados, t = r.tot;
        const pdf = new jsPDF("l", "mm", "a4");
        const linhasCab = [`Professor: ${r.professor}`, `Ano: ${ano} | Posição em ${r.hoje.toLocaleDateString("pt-BR")}`];
        const topo = pdfCabecalho(pdf, "RELATÓRIO DE CARGA HORÁRIA OFICIAL", linhasCab, { margem: 10 });

        ch_pdfTabela(pdf, {
            startY: topo,
            head: [["CH oficial", "Normais dadas", "REC", "EX", "Total dado", "% cumprido", "Faltam p/ CH", "Previstas no horário",
                    "Faltam no horário", t.temMatriz ? "Débito (matriz)" : "Perdidas (feriado)", "Repostas [R]",
                    ...(t.temMatriz ? ["A repor (débito)"] : [])]],
            body: [[t.ch || "—", t.dadas, t.rec, t.ex, t.dadas + t.rec + t.ex, t.ch ? ch_pct(t.dadas, t.ch) : "—", t.ch ? t.faltam : "—",
                    t.previstas, t.ch ? t.repor : "—", t.temMatriz ? t.debito : t.perdidas, t.repostas,
                    ...(t.temMatriz ? [t.aRepor] : [])]],
            bodyStyles: { fontStyle: "bold", fontSize: 9 },
            margin: { top: topo }
        });

        const corpo = [];
        [["INTEGRADO", "CURSOS INTEGRADOS (CH ANUAL)"], ["SUPERIOR", "CURSOS SUPERIORES (CH DO SEMESTRE)"]].forEach(([m, titulo]) => {
            const itens = r.lista.filter(l => (m === "INTEGRADO") === (l.modalidade === "INTEGRADO"));
            if (!itens.length) return;
            corpo.push([{ content: titulo, colSpan: 15, styles: { fillColor: PDF_PADRAO.verdeClaro, textColor: PDF_PADRAO.verde, fontStyle: "bold", halign: "left" } }]);
            itens.forEach(l => corpo.push([
                l.disciplina, l.turma, l.ch === null ? "—" : l.ch, l.dadas, l.rec || "—", l.ex || "—", l.dadas + (l.rec || 0) + (l.ex || 0), l.ch ? ch_pct(l.dadas, l.ch) : "—",
                l.faltam === null ? "—" : l.faltam, l.previstas, l.projecao,
                l.saldo === null ? "—" : (l.saldo > 0 ? "+" : "") + l.saldo,
                (t.temMatriz ? l.debito : l.perdidas) || "—", l.repostas || "—", l.situacao.texto
            ]));
        });

        ch_pdfTabela(pdf, {
            startY: pdf.lastAutoTable.finalY + 5,
            head: [["Disciplina", "Turma", "CH oficial", "Normais", "REC", "EX", "Total", "% da CH", "Faltam", "Previstas", "Projeção", "Saldo", t.temMatriz ? "Débito" : "Perdidas", "Repostas", "Situação"]],
            body: corpo,
            columnStyles: { 0: { halign: "left", cellWidth: 46 }, 1: { halign: "left", cellWidth: 36 }, 14: { cellWidth: 30 } },
            margin: { top: pdfAlturaCabecalho(linhasCab.length) },
            didParseCell: d => {
                if (d.section !== "body" || d.column.index !== 14) return;
                const txt = String(d.cell.raw || "");
                if (txt.startsWith("Repor") || txt.startsWith("Sem aula")) d.cell.styles.textColor = [183, 28, 28];
                else if (txt.startsWith("Não designada")) d.cell.styles.textColor = [130, 80, 0];
                else d.cell.styles.textColor = PDF_PADRAO.verde;
                d.cell.styles.fontStyle = "bold";
            },
            didDrawPage: () => pdfCabecalho(pdf, "RELATÓRIO DE CARGA HORÁRIA OFICIAL", linhasCab, { margem: 10 })
        });

        if (r.semanasDebito.length) {
            ch_pdfTabela(pdf, {
                startY: pdf.lastAutoTable.finalY + 6,
                head: [[{ content: "SEMANAS COM DÉBITO (comparação com a matriz)", colSpan: 6 }],
                       ["Semana", "Disciplina", "Turma", "Na matriz", "Dadas", "Débito"]],
                body: r.semanasDebito.map(w => [w.semana, w.disciplina, w.turma, w.esperado, w.dado, w.debito]),
                columnStyles: { 1: { halign: "left" }, 2: { halign: "left" }, 5: { fontStyle: "bold" } },
                margin: { top: pdfAlturaCabecalho(linhasCab.length) },
                didDrawPage: () => pdfCabecalho(pdf, "RELATÓRIO DE CARGA HORÁRIA OFICIAL", linhasCab, { margem: 10 })
            });
        }

        pdf.setFontSize(7);
        pdf.setTextColor(...PDF_PADRAO.cinza);
        const nota = t.temMatriz
            ? "Débito = aulas da matriz (horário original) que não aconteceram na semana; [+], [R] ou outro horário contam como dadas. Reposições abatem o débito."
            : "Saldo = (normais dadas + previstas no horário) − CH oficial. Negativo = faltam aulas no horário. Recuperação e exame não entram na CH da disciplina (colunas REC e EX).";
        const yNota = pdf.lastAutoTable.finalY + 5;
        if (yNota < pdf.internal.pageSize.getHeight() - 18) pdf.text(nota, 10, yNota);

        pdfRodape(pdf, { margem: 10 });
        pdf.save(`CARGA HORARIA ${r.professor} ${ano}`);
        return;
    }

    if (u.tipo === "ranking") {
        const d = u.dados;
        const pdf = new jsPDF("p", "mm", "a4");
        const linhasCab = [`Ano: ${ano} | ${d.total} professores`];
        const topo = pdfCabecalho(pdf, "RANKING DE AULAS DOS PROFESSORES", linhasCab, { margem: 10 });
        ch_pdfTabela(pdf, {
            startY: topo,
            head: [["Posição", "Professor", "Integrado", "Superior", "Total no ano", "Média semanal", "CH oficial", "% da CH"]],
            body: d.linhas.map(l => [`${l.posicao}º`, l.professor, l.integrado, l.superior, l.total,
                ch_num(l.media, 2), l.ch || "—", l.ch ? ch_pct(l.total, l.ch) : "—"]),
            columnStyles: { 1: { halign: "left", cellWidth: 62 }, 4: { fontStyle: "bold" } },
            margin: { top: pdfAlturaCabecalho(1) },
            didDrawPage: () => pdfCabecalho(pdf, "RANKING DE AULAS DOS PROFESSORES", linhasCab, { margem: 10 })
        });
        pdfRodape(pdf, { margem: 10 });
        pdf.save(`RANKING DE AULAS ${ano}`);
        return;
    }

    if (u.tipo === "diario") {
        const r = u.dados;
        const pdf = new jsPDF("p", "mm", "a4");
        const linhasCab = [`Professor: ${r.professor}`, `Ano: ${ano} | ${r.total} aulas em ${r.dias} dias`];
        const topo = pdfCabecalho(pdf, "RELATÓRIO DE AULAS DIÁRIAS", linhasCab, { margem: 10 });

        const corpo = [];
        let mes = -1;
        r.lista.forEach(d => {
            if (d.mes !== mes) {
                mes = d.mes;
                corpo.push([{ content: CH_MESES[mes].toUpperCase(), colSpan: 4,
                    styles: { fillColor: PDF_PADRAO.verdeClaro, textColor: PDF_PADRAO.verde, fontStyle: "bold", halign: "left" } }]);
            }
            corpo.push([d.data, d.diaSemana + (d.feriado ? " (feriado)" : ""), d.aulas.length,
                d.aulas.map(ch_textoAula).join("\n")]);
        });

        ch_pdfTabela(pdf, {
            startY: topo,
            head: [["Data", "Dia", "Aulas", "Onde deu aula"]],
            body: corpo,
            styles: { fontSize: 7.5, cellPadding: 1.3, valign: "middle", halign: "center",
                      lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto },
            columnStyles: { 0: { cellWidth: 20, fontStyle: "bold" }, 1: { cellWidth: 24 }, 2: { cellWidth: 13 }, 3: { halign: "left" } },
            margin: { top: pdfAlturaCabecalho(linhasCab.length) },
            didDrawPage: () => pdfCabecalho(pdf, "RELATÓRIO DE AULAS DIÁRIAS", linhasCab, { margem: 10 })
        });
        pdfRodape(pdf, { margem: 10 });
        pdf.save(`AULAS DIARIAS ${r.professor} ${ano}`);
    }
}

/* -----------------------------------------------------
   Instalação no menu de relatórios
----------------------------------------------------- */

(function instalarRelatoriosCH() {

    const TIPOS = {
        ch: "Carga horária oficial (designação)",
        ranking: "Ranking de aulas dos professores",
        diario: "Aulas diárias do professor"
    };

    const tipo = document.getElementById("selectTipoRelatorio");
    if (tipo) {
        Object.entries(TIPOS).forEach(([v, rotulo]) => {
            if (!tipo.querySelector(`option[value="${v}"]`)) {
                tipo.insertAdjacentHTML("beforeend", `<option value="${v}">${rotulo}</option>`);
            }
        });
    }

    const container = document.getElementById("relatorioContainer");
    if (container && !ch_caixa()) {
        container.insertAdjacentHTML("afterbegin", '<div id="resumoCH" style="display:none" aria-live="polite"></div>');
    }

    const orig = {
        inicializar: window.inicializarRelatorio,
        gerar: window.gerarRelatorio,
        limpar: window.limparTabelasRelatorio,
        exportar: window.exportarRelatorioAcademicoPDF,
        atualizar: window.atualizarTudo
    };

    const ehMeu = t => Object.prototype.hasOwnProperty.call(TIPOS, t);

    window.limparTabelasRelatorio = function () {
        orig.limpar();
        limparResumoCH();
    };

    window.inicializarRelatorio = function () {
        limparResumoCH();
        const sel = document.getElementById("selectTipoRelatorio");
        const t = sel.value;

        if (!ehMeu(t)) { orig.inicializar(); return; }

        if (t === "ranking") {
            sel.value = "";
            orig.inicializar();                  // limpa a tela e esconde os seletores
            sel.value = t;
            Relatorio.tipo = t;
            document.getElementById("relatorioContainer").style.display = "block";
            document.getElementById("relatorioPlaceholder").style.display = "none";
            gerarRelatorioRanking();
            return;
        }

        // "ch" e "diario" usam o seletor de professor
        sel.value = "professor";
        orig.inicializar();
        sel.value = t;
        Relatorio.tipo = t;
        window.limparTabelasRelatorio();

        // professor logado já vem selecionado (pode trocar)
        const meuNome = ch_sessao()?.nome;
        const selProf = document.getElementById("selectProfessorRelatorio");
        if (meuNome && selProf) {
            const opc = [...selProf.options].find(o => o.value && ch_prof(o.value) === ch_prof(meuNome));
            if (opc) {
                selProf.value = opc.value;
                Relatorio.professor = opc.value;
                window.gerarRelatorio();
            }
        }
    };

    window.gerarRelatorio = function () {
        if (Relatorio.tipo === "ch") { window.limparTabelasRelatorio(); gerarRelatorioCH(); return; }
        if (Relatorio.tipo === "diario") { window.limparTabelasRelatorio(); gerarRelatorioDiario(); return; }
        if (Relatorio.tipo === "ranking") { window.limparTabelasRelatorio(); gerarRelatorioRanking(); return; }
        orig.gerar();
    };

    window.exportarRelatorioAcademicoPDF = function () {
        if (ehMeu(Relatorio.tipo)) { exportarRelatorioCHPDF(); return; }
        orig.exportar();
    };

    // "Atualizar" relê também a planilha de designação
    if (typeof orig.atualizar === "function") {
        window.atualizarTudo = async function (...args) {
            CH_ESTADO.designacao = null;
            CH_ESTADO.matriz = null;
            return orig.atualizar.apply(this, args);
        };
    }
})();
