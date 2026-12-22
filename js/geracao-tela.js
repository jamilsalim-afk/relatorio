/* =====================================================
   geracao-tela.js — GERAR A MATRIZ (v27, item AQ – Fase 2)
   Aba "Geração de horário" → etapa 4 (item AS, nº 290)

   Junta os dados do SAGA (designação, demandas do período, AMBIENTES,
   particularidades e bloqueios das turmas, REGRAS GERAR_*, SUGESTOES,
   ACORDOS e, no modo "ajustar", a matriz em vigor), chama o motor
   (geracao-motor.js) e mostra o resultado por turma, professor ou
   ambiente. O DAPE move aulas, encaixa o que não coube e aprova:
   a matriz vai para a planilha MATRIZ com versão e data de vigência.
   Motivos pessoais e comentários das demandas NÃO entram no motor
   nem aparecem nesta tela.
===================================================== */

const GT = { periodo: null, modo: "DO_ZERO", tentativas: 30, R: null, visao: "turma", item: "", gerando: false, aprovado: null };
const GT_DIAS_NOME = { SEG: "Segunda", TER: "Terça", QUA: "Quarta", QUI: "Quinta", SEX: "Sexta" };
const GT_DIA_LONGO = { "SEGUNDA-FEIRA": "SEG", "TERCA-FEIRA": "TER", "QUARTA-FEIRA": "QUA", "QUINTA-FEIRA": "QUI", "SEXTA-FEIRA": "SEX" };
const gt_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const gt_n = t => (typeof normalizarTexto === "function" ? normalizarTexto(String(t || "")) : String(t || "").toUpperCase()).trim();
const gt_hm = v => { const m = String(v || "").match(/(\d{1,2})[:h](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const gt_dia = v => GT_DIA_LONGO[gt_n(v).replace(/\s+/g, "-")] || GT_DIA_LONGO[gt_n(v)] || (["SEG", "TER", "QUA", "QUI", "SEX"].includes(gt_n(v).slice(0, 3)) ? gt_n(v).slice(0, 3) : "");

// nome curto do professor (VARIACOES da PROFESSORES), para caber na célula
function gt_curto(nome) {
    const k = gt_n(nome);
    const l = (typeof dadosProfessores !== "undefined" ? dadosProfessores : []).find((r, i) => i > 0 && gt_n(r[0]) === k);
    return (l && String(l[1] || "").split(/[;,]/)[0].trim()) || String(nome || "").split(" ")[0];
}

/* ---------- entrada do motor a partir do SAGA ---------- */
async function gt_montarEntrada() {
    const api = (a, d) => window.apiAreaRestrita ? window.apiAreaRestrita(a, d) : Promise.resolve(null);
    const [desig, amb, dem, tur, bloq, sug, aco] = await Promise.all([
        carregarDesignacao(true), inst_ler("AMBIENTES"), api("demandaListar", { periodo: GT.periodo }),
        api("turmaListar", { periodo: GT.periodo }), api("turmaBloqueios"), inst_ler("SUGESTOES"), inst_ler("ACORDOS")]);
    const avisos = [];
    if (!desig || !desig.length) throw new Error("A designação está vazia ou não foi lida.");
    if (!dem || !dem.ok) avisos.push("Demandas não lidas (entre como DAPE): todos os professores ficam disponíveis em tudo.");

    // horários por modalidade
    const slots = {};
    mod_chaves().forEach(mod => {
        slots[mod] = (typeof tur_horarios === "function" ? tur_horarios(mod) : []).map(h => {
            const [a, b] = (h.match(/\d{1,2}:\d{2}/g) || []).map(gt_hm);
            const t = { manha: "M", tarde: "T", noite: "N" }[regra_turno(h)] || "";
            return { h, ini: a, fim: b ?? a + 50, turno: t, especial: regra_horarioEspecial(h, mod), soPedido: regra_horarioSoPedido(h, mod) };
        }).filter(s => s.turno && s.ini != null);
    });

    // turmas (turno e bloqueios das particularidades do período)
    const salvas = {}; (tur && tur.ok ? tur.turmas : []).forEach(t => { salvas[gt_n(t.turma)] = t.dados || {}; });
    const turmas = {};
    const doPeriodo = desig.filter(d => desig_valeNoPeriodo(d, GT.periodo));
    if (!doPeriodo.length) throw new Error(`A designação não tem linhas para ${GT.periodo} (coluna PERIODO: ANUAL, SEMESTRE 1 ou SEMESTRE 2).`);
    doPeriodo.forEach(d => {
        if (turmas[d.turma]) return;
        const mod = mod_daTurma(d.turma);
        if (!mod) { avisos.push(`Turma ${d.turma} não está na planilha de horário: fica fora.`); turmas[d.turma] = null; return; }
        const por = { M: [], T: [], N: [] }; (slots[mod] || []).forEach(s => por[s.turno].push(s));
        const tt = typeof ger_turnosTurma === "function" ? ger_turnosTurma(salvas[gt_n(d.turma)]?.identificacao?.turno || (typeof ger_turnoCurso === "function" ? ger_turnoCurso(d.turma) : ""), por) : { turnos: ["M", "T", "N"].filter(x => por[x].length) };
        const bloqueados = new Set();
        (bloq && bloq.ok ? bloq.bloqueios : []).filter(b => gt_n(b.turma) === gt_n(d.turma) && (!b.periodo || b.periodo === GT.periodo))
            .forEach(b => bloqueados.add(`${b.dia}|${String(b.horario).trim()}`));
        const curso = typeof cur_daTurma === "function" ? (cur_daTurma(d.turma)?.chave || cur_daTurma(d.turma)?.nome || "") : "";
        turmas[d.turma] = { mod, turnos: tt.turnos, bloqueados, curso };
    });
    Object.keys(turmas).forEach(k => { if (!turmas[k]) delete turmas[k]; });

    // linhas da designação (aulas por semana pela regra GERAR_DIVISOR_CH)
    const linhas = desig.filter(d => turmas[d.turma] && desig_valeNoPeriodo(d, GT.periodo)).map(d => {
        const div = gt_regraNum("GERAR_DIVISOR_CH", turmas[d.turma].mod);
        return { ...d, aulas: div ? Math.round(d.ch / div) : 0 };
    }).filter(l => l.aulas > 0);
    if (linhas.some(l => !l.aulas)) avisos.push("Falta a regra GERAR_DIVISOR_CH na aba REGRAS.");

    // demandas: só os campos usados pelo motor (nunca o motivo pessoal nem observações)
    const porNome = {};
    (dem && dem.ok ? dem.demandas : []).forEach(x => {
        const d = x.dados || {};
        porNome[gt_n(x.nome)] = { prd: d.prd, pgd: d.pgd, disp: Object.fromEntries(Object.entries(d.disp || {}).map(([k, v]) => [k, { v: v.v }])), pontas: d.pontas, agrup3: d.agrup3, agrup5: d.agrup5, maxDia: d.maxDia, vinculo: d.vinculo || "", prdPrioridade: d.prdPrioridade || "", prdAnterior: d.prdAnterior || "", especial: d.especial && d.especial.tipo ? { tipo: d.especial.tipo, grade: d.especial.grade || {}, maxTurnos: d.especial.maxTurnos || "", de: d.especial.de || "", ateH: d.especial.ateH || "" } : null };
    });
    const profs = {};
    linhas.forEach(l => { profs[l.professor] = porNome[gt_n(l.professor)] || porNome[gt_n(typeof obterNomeCompletoProfessor === "function" ? obterNomeCompletoProfessor(l.professor) : l.professor)] || null; });

    // ambientes
    const ambientes = {};
    (amb || []).slice(1).forEach(l => { const k = String(l[0] || "").trim().toUpperCase(); if (k) ambientes[k] = { exclusivo: gt_n(l[3]) !== "NAO", turno: { MANHA: "M", TARDE: "T", NOITE: "N" }[gt_n(l[4])] || "" }; });

    // regras
    const num = (n, mod) => gt_regraNum(n, mod);
    const hm = n => { const v = gt_regra(n); return v == null ? null : (gt_hm(v) ?? (+v * 60 || null)); };
    const evitar = [], anp = [];
    ((REGRAS.GERAR_EVITAR) || []).forEach(x => String(x.valor).split(/[;,]/).map(s => s.trim().toUpperCase()).filter(Boolean).forEach(ch => evitar.push({ mod: x.mod, chave: ch })));
    ((REGRAS.GERAR_ANP) || []).forEach(x => {
        const [curso, resto] = String(x.valor).includes(":") ? String(x.valor).split(":") : ["", x.valor];
        anp.push({ mod: x.mod, curso: curso.trim(), prefs: String(resto || "").split(/[;,]/).map(s => s.trim().toUpperCase()).filter(Boolean) });
    });
    const regras = { maxAulasDia: num("GERAR_PROF_MAX_AULAS_DIA"), jornadaMin: hm("GERAR_PROF_JORNADA_MAX"), interMin: hm("GERAR_PROF_INTERJORNADA"),
        maxTurnos: num("GERAR_PROF_MAX_TURNOS"), turmaMaxDia: num("GERAR_TURMA_MAX_AULAS_DIA"), discMaxDia: num("GERAR_DISCIPLINA_MAX_DIA"),
        agrupar2: gt_regra("GERAR_AGRUPAR_2") || "", agrupar4: gt_regra("GERAR_AGRUPAR_4") || "", evitar, anp,
        // nº 289: dias sem PRD do período (formulário do período, painel de demandas)
        semPrd: String(((dem && dem.periodos) || []).find(x => x.periodo === GT.periodo)?.semPrd || "").split(/[;, ]+/).filter(Boolean) };

    // sugestões dos professores (do período) e acordos
    const sugestoes = (sug || []).slice(1).filter(l => !l[0] || String(l[0]).trim() === GT.periodo)
        .map(l => ({ prof: String(l[1] || "").trim(), dia: gt_dia(l[2]), h: String(l[3] || "").trim(), turma: String(l[4] || "").trim(), disc: String(l[5] || "").trim() })).filter(s => s.prof && s.dia && s.h);
    const acordosLista = (aco || []).slice(1).filter(l => gt_n(l[7] || "SIM") !== "NAO")
        .map(l => ({ tipo: l[1], a: String(l[2] || "").trim(), b: String(l[3] || "").trim(), turmas: String(l[4] || "").split(/[;]/).map(s => s.trim()).filter(Boolean) }));
    return { E: { slots, turmas, linhas, profs, ambientes, regras, sugestoes, acordosLista }, avisos };
}

// matriz em vigor (modo ajuste): linhas da última versão aprovada → blocos fixos
async function gt_fixasDaMatriz(escolhida) {
    const [mz, vs] = await Promise.all([inst_ler("MATRIZ", true), inst_ler("VERSOES", true)]);
    if (!mz || mz.length < 2 || !vs || vs.length < 2) return { fixas: [], versao: "" };
    // nº 309: a versão escolhida na tela; sem escolha, a última aprovada
    const versao = escolhida && vs.some(l => l[0] === escolhida) ? escolhida : (vs.slice(1).filter(l => gt_n(l[5]) === "APROVADA").map(l => l[0]).pop() || "");
    const ls = mz.slice(1).filter(l => l[0] === versao);
    const grupos = {};
    ls.forEach(l => { const k = [l[7], l[6], l[4], l[9] || l[3], l[10], l[11]].join("|"); (grupos[k] = grupos[k] || []).push(l); });
    const fixas = [];
    Object.values(grupos).forEach(g => {
        const turmas = [...new Set(g.map(l => l[3]))];
        const hs = [...new Set(g.map(l => l[5]))].sort((a, b) => gt_hm(a) - gt_hm(b));
        // sequências seguidas viram um bloco
        let ini = 0;
        for (let i = 1; i <= hs.length; i++) {
            if (i === hs.length || gt_hm(hs[i]) - gt_hm(hs[i - 1]) > 75) {
                fixas.push({ prof: g[0][7], dia: g[0][4], h: hs[ini], k: i - ini, anp: g[0][10] === "SIM", forcar: gt_n(g[0][11]) === "DAPE", dkeys: turmas.map(t => `${GERM.norm(t)}|${GERM.norm(g[0][6])}`) });
                ini = i;
            }
        }
    });
    return { fixas, versao };
}

// nº 309 (item AZ): versões gravadas na planilha VERSOES (do ano do período)
async function gt_versoes() {
    const vs = await inst_ler("VERSOES", true);
    return (vs || []).slice(1).filter(l => l[0]).map(l => ({ versao: l[0], em: l[1], valido: l[2], modo: l[3], periodo: l[4], situacao: l[5], por: l[6], obs: l[7] }))
        .filter(v => !v.periodo || v.periodo === GT.periodo);
}
// aulas colocadas pelo DAPE (exceções) que devem ser mantidas ao gerar de novo
function gt_manuaisComoFixas() {
    const R = GT.R; if (!R) return [];
    return (R.todos || R.blocos).filter(b => b.manual && R.S.colocado[b.id]).map(b => { const p = R.S.colocado[b.id];
        return { prof: b.prof, dia: p.dia, h: p.slots[0].h, k: b.k, anp: !!b.anp, forcar: true, dkeys: b.dkeys.slice() }; });
}

// nº 311: regra numérica sem depender de outro arquivo (se geracao-conferencia.js
// não carregar, o gerador continua funcionando)
function gt_regra(nome, mod) {
    if (typeof ger_regra === "function") return ger_regra(nome, mod);
    const v = typeof rg_lista === "function" ? rg_lista(nome, mod || "TODAS") : [];
    return v.length ? v[v.length - 1] : null;
}
function gt_regraNum(nome, mod) {
    const n = parseFloat(String(gt_regra(nome, mod) ?? "").replace(",", "."));
    return isNaN(n) ? null : n;
}

/* ---------- tela ---------- */
async function gerarTelaGerador() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">A geração de horário é exclusiva do DAPE.</p>`; return; }
    if (!GT.periodo) { const h = new Date(); GT.periodo = `${(typeof anoSelecionado !== "undefined" && anoSelecionado) || h.getFullYear()}/${String(anoSelecionado) > String(h.getFullYear()) || h.getMonth() < 6 ? 1 : 2}`; }
    const ano = String(GT.periodo).slice(0, 4);
    const pers = [`${ano}/1`, `${ano}/2`];
    box.innerHTML = `
      <div class="rad-titulo"><strong>Geração de horário: gerar a matriz</strong> — ${gt_esc(GT.periodo)}</div>
      <p class="rad-nota">Antes de gerar, confira a etapa 3 (Conferência antes de gerar). O gerador respeita as regras de ouro (professor, turma, quadra e laboratórios em um lugar só; "Não posso"; turnos e bloqueios das turmas; 2 turnos seguidos; jornada e descanso; limites por dia) e tenta atender PRD/PGD, sugestões dos professores e as preferências.</p>
      <div class="dg-topo gt-controles">
        <label class="campo" for="gtPer"><span class="campo-rotulo">Período</span><select id="gtPer">${pers.map(p => `<option${p === GT.periodo ? " selected" : ""}>${p}</option>`).join("")}</select></label>
        <label class="campo" for="gtModo"><span class="campo-rotulo">Modo</span><select id="gtModo">
          <option value="DO_ZERO"${GT.modo === "DO_ZERO" ? " selected" : ""}>Gerar do zero</option>
          <option value="AJUSTE"${GT.modo === "AJUSTE" ? " selected" : ""}>Ajustar a versão escolhida abaixo (mexe o mínimo)</option>
          <option value="IDEAL"${GT.modo === "IDEAL" ? " selected" : ""}>Horário ideal: encaixar todos (pedidos dos professores podem ceder)</option></select></label>
        <label class="campo" for="gtTent"><span class="campo-rotulo">Tentativas</span><select id="gtTent">${[10, 30, 60, 120].map(n => `<option${n === GT.tentativas ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <button type="button" class="btn-pdf" id="gtGerar">Gerar</button>
      </div>
      <div class="dg-topo gt-controles">
        <label class="campo" for="gtVersao"><span class="campo-rotulo">Versão salva</span><select id="gtVersao"><option value="">Carregando…</option></select></label>
        <button type="button" class="btn-secundario" id="gtAbrir">Abrir esta versão</button>
        <p class="rad-nota">"Abrir" mostra a versão como foi salva, para continuar ajustando. No modo "Ajustar", o gerador parte da versão escolhida aqui. As aulas colocadas pelo DAPE são mantidas quando você gera de novo.</p>
      </div>
      <p class="rad-nota" id="gtStatus" role="status" aria-live="polite">${GT.R ? "" : "Escolha o período e clique em Gerar."}</p>
      <div id="gtResultado"></div>`;
    const $ = s => box.querySelector(s);
    $("#gtPer").onchange = e => { GT.periodo = e.target.value; GT.R = null; gerarTelaGerador(); };
    $("#gtModo").onchange = e => { GT.modo = e.target.value; };
    $("#gtTent").onchange = e => { GT.tentativas = +e.target.value; };
    $("#gtGerar").onclick = gt_gerar;
    $("#gtAbrir").onclick = gt_abrirVersao;
    gt_versoes().then(vs => {
        const sel = box.querySelector("#gtVersao"); if (!sel) return;
        const ap = vs.filter(v => gt_n(v.situacao) === "APROVADA").map(v => v.versao).pop();
        if (!GT.versaoSel || !vs.some(v => v.versao === GT.versaoSel)) GT.versaoSel = ap || (vs[vs.length - 1] || {}).versao || "";
        sel.innerHTML = vs.length ? vs.slice().reverse().map(v => `<option value="${gt_esc(v.versao)}"${v.versao === GT.versaoSel ? " selected" : ""}>${gt_esc(v.versao)} · ${gt_esc(v.situacao || "")} · ${gt_esc(String(v.em || "").slice(0, 16))}${v.obs ? " · " + gt_esc(String(v.obs).slice(0, 40)) : ""}</option>`).join("") : `<option value="">Nenhuma versão salva</option>`;
        sel.onchange = e => { GT.versaoSel = e.target.value; };
    });
    if (GT.R) gt_render();
}

async function gt_gerar() {
    if (GT.gerando) return;
    const st = document.getElementById("gtStatus"), bt = document.getElementById("gtGerar");
    GT.gerando = true; bt.disabled = true; GT.aprovado = null;
    try {
        st.textContent = "Reunindo designação, demandas, turmas, ambientes e regras…";
        const { E, avisos } = await gt_montarEntrada();
        let fixas = [], versao = "";
        if (GT.modo === "AJUSTE") {
            ({ fixas, versao } = await gt_fixasDaMatriz(GT.versaoSel));
            if (!fixas.length) avisos.push("Não há versão salva para ajustar: gerando do zero.");
        }
        // nº 309: as aulas colocadas pelo DAPE (exceções) continuam onde estão
        const manuais = gt_manuaisComoFixas();
        if (manuais.length) fixas = manuais.concat(fixas.filter(f => !f.forcar));
        const t0 = Date.now();
        GT.R = await GERM.gerarAsync(E, { tentativas: GT.tentativas, fixas, ideal: GT.modo === "IDEAL", aoProgredir: (i, n, m) => { st.textContent = `Tentativa ${i} de ${n}… melhor até agora: ${m.naoCoube.reduce((s, b) => s + b.k, 0)} aula(s) sem lugar.`; } });
        (GT.R.juncoesDesfeitas || []).forEach(j => avisos.push(`Junção ${j}: as turmas não têm turno em comum; as aulas foram montadas separadas.`));
        // v27.7 (nº 272): aula fixa (aba SUGESTOES com disciplina) que não pôde ficar no horário pedido
        const nd = { SEG: "segunda", TER: "terça", QUA: "quarta", QUI: "quinta", SEX: "sexta" };
        (GT.R.fixasFora || []).forEach(x => avisos.push(`Aula fixa fora do pedido: ${x.b.prof}, ${x.b.discs[0]} (${x.b.turmas.join(" + ")}), ${nd[x.b.fixDia] || x.b.fixDia} às ${String(Math.floor(x.b.fixIni / 60)).padStart(2, "0")}:${String(x.b.fixIni % 60).padStart(2, "0")} — ${x.motivo}. O gerador procurou outro lugar.`));
        GT.R.avisos = avisos; GT.R.versaoBase = versao; GT.R.ideal = GT.modo === "IDEAL"; GT.R.segundos = ((Date.now() - t0) / 1000).toFixed(1);
        const turmas = Object.keys(E.turmas).sort((a, b) => a.localeCompare(b, "pt-BR"));
        if (!turmas.includes(GT.item)) GT.item = turmas[0] || "";
        GT.visao = "turma";
        st.textContent = `Pronto em ${GT.R.segundos} s (melhor tentativa: ${GT.R.tentativa}).`;
        gt_render();
    } catch (e) {
        st.textContent = "Não foi possível gerar: " + e.message;
    } finally { GT.gerando = false; bt.disabled = false; }
}

// nº 309: abrir uma versão salva exatamente como está (não gera nada novo)
async function gt_abrirVersao() {
    if (GT.gerando) return;
    const st = document.getElementById("gtStatus"), v = document.getElementById("gtVersao")?.value || "";
    if (!v) { st.textContent = "Escolha uma versão salva."; return; }
    GT.gerando = true; GT.aprovado = null;
    try {
        st.textContent = `Abrindo a versão ${v}…`;
        const { E, avisos } = await gt_montarEntrada();
        const { fixas } = await gt_fixasDaMatriz(v);
        if (!fixas.length) { st.textContent = `A versão ${v} não tem aulas (ou a planilha ainda não atualizou; tente de novo em alguns segundos).`; return; }
        GT.R = await GERM.gerarAsync(E, { tentativas: 1, fixas, soFixas: true });
        GT.versaoSel = v; GT.R.avisos = avisos; GT.R.versaoBase = v; GT.R.segundos = "0";
        const turmas = Object.keys(E.turmas).sort((a, b) => a.localeCompare(b, "pt-BR"));
        if (!turmas.includes(GT.item)) GT.item = turmas[0] || "";
        GT.visao = GT.visao || "turma";
        st.textContent = `Versão ${v} aberta. Mova, coloque ou tire aulas e salve uma nova versão.`;
        gt_render();
    } catch (e) { st.textContent = "Não foi possível abrir: " + e.message; }
    finally { GT.gerando = false; }
}

function gt_itens(visao) {
    const R = GT.R;
    if (visao === "turma") return Object.keys(R.E.turmas).sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (visao === "professor") return [...new Set(R.E.linhas.map(l => l.professor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (visao === "modalidade") return [...new Set(Object.values(R.E.turmas).map(t => t.mod))].sort((a, b) => mod_chaves().indexOf(a) - mod_chaves().indexOf(b));
    return Object.keys(R.E.ambientes).sort();
}

// aulas colocadas que aparecem na visão atual: { dia, h } → [ { b, turma, disc } ]
function gt_celulas() {
    const R = GT.R, mapa = {};
    R.blocos.forEach(b => {
        const p = R.S.colocado[b.id]; if (!p) return;
        const ok = GT.visao === "turma" ? b.turmas.includes(GT.item) : GT.visao === "professor" ? b.prof === GT.item : (b.amb === GT.item && !b.anp);
        if (!ok) return;
        p.slots.forEach(sl => { (mapa[`${p.dia}|${sl.ini}`] = mapa[`${p.dia}|${sl.ini}`] || []).push({ b, h: sl.h }); });
    });
    return mapa;
}
function gt_linhasHorario() {
    const R = GT.R;
    let mods;
    if (GT.visao === "turma") mods = [R.E.turmas[GT.item]?.mod];
    else if (GT.visao === "professor") mods = [...new Set(R.E.linhas.filter(l => l.professor === GT.item).map(l => R.E.turmas[l.turma]?.mod))];
    else mods = Object.keys(R.E.slots);
    const vistos = new Map();
    mods.filter(Boolean).forEach(m => (R.E.slots[m] || []).forEach(s => { if (!vistos.has(s.ini)) vistos.set(s.ini, s); }));
    return [...vistos.values()].sort((a, b) => a.ini - b.ini);
}

// v27.4 (nº 260): todas as turmas da modalidade numa grade só, como na aba Horários
function gt_gradeModalidade(mod) {
    const R = GT.R;
    // ordem das turmas = ordem das colunas na planilha de horário da modalidade (igual à aba Horários)
    const daPlanilha = ((typeof DADOS_MOD !== "undefined" && DADOS_MOD[mod]?.[0]) || []).slice(2).map(x => String(x || "").trim()).filter(Boolean);
    const nossas = Object.keys(R.E.turmas).filter(t => R.E.turmas[t].mod === mod);
    const turmas = daPlanilha.filter(t => nossas.includes(t)).concat(nossas.filter(t => !daPlanilha.includes(t)).sort((a, b) => a.localeCompare(b, "pt-BR")));
    const slots = (R.E.slots[mod] || []).slice().sort((a, b) => a.ini - b.ini);
    const cel = {};
    R.blocos.forEach(b => {
        const p = R.S.colocado[b.id]; if (!p) return;
        b.turmas.forEach((t, i) => { if (R.E.turmas[t]?.mod !== mod) return; p.slots.forEach(sl => { cel[`${t}|${p.dia}|${sl.ini}`] = { b, disc: b.discs[i] }; }); });
    });
    // 1ª linha do cabeçalho: curso (agrupando as turmas seguidas do mesmo curso); 2ª: turma abreviada
    const info = t => (typeof cur_daTurma === "function" && cur_daTurma(t)) || null;
    const grupos = [];
    turmas.forEach(t => { const c = info(t); const k = c ? c.chave : ""; const g = grupos[grupos.length - 1]; if (g && g.k === k) g.n++; else grupos.push({ k, nome: c ? c.chave : "", c, n: 1 }); });
    const rgb = a => a ? `rgb(${a.join(",")})` : "";
    const cab1 = grupos.map(g => `<th scope="colgroup" colspan="${g.n}" class="gt-curso"${g.c ? ` style="--cur-claro:${rgb(g.c.claro)};--cur-escuro:${rgb(g.c.escuro)};--cur-forte:${rgb(g.c.forte)}"` : ""}>${gt_esc(g.nome)}</th>`).join("");
    const abrev = t => typeof cur_abreviarTurma === "function" ? cur_abreviarTurma(t) : t;
    const cab2 = turmas.map(t => `<th scope="col" title="${gt_esc(t)}">${gt_esc(abrev(t))}</th>`).join("");
    const corpo = GERM.DIAS.map(d => `<tr class="gt-mod-dia"><th scope="colgroup" colspan="${turmas.length + 1}">${GT_DIAS_NOME[d]}</th></tr>` + slots.map(sl => `<tr><th scope="row">${gt_esc(sl.h)}${sl.especial ? "<small>especial</small>" : sl.soPedido ? "<small>só pedido</small>" : ""}</th>${turmas.map(t => {
        const c = cel[`${t}|${d}|${sl.ini}`];
        const bloq = R.E.turmas[t].bloqueados.has(`${d}|${sl.h}`);
        if (!c) return `<td class="${bloq ? "gt-bloq" : ""}">${bloq ? `<span class="gt-vazio">bloq.</span>` : ""}</td>`;
        const extra = [c.b.juncao && c.b.juncao, c.b.anp && "ANP", !c.b.anp && c.b.amb].filter(Boolean).join(" · ");
        return `<td><button type="button" class="gt-aula${c.b.anp ? " gt-anp" : ""}" data-bloco="${c.b.id}" aria-label="${gt_esc(t)}, ${GT_DIAS_NOME[d]} ${gt_esc(sl.h)}: ${gt_esc(c.disc)}, ${gt_esc(gt_curto(c.b.prof))}. Mover">${gt_esc(c.disc)}<small>${gt_esc(gt_curto(c.b.prof))}${extra ? ` · ${gt_esc(extra)}` : ""}</small></button></td>`;
    }).join("")}</tr>`).join("")).join("");
    // sem barra de rolagem: a grade ocupa a largura da tela (uso no computador)
    return `<div class="gt-grade-inteira" aria-label="Horário gerado de todas as turmas: ${gt_esc(mod)}"><table class="gt-grade gt-grade-mod"><colgroup><col class="gt-col-h">${turmas.map(() => "<col>").join("")}</colgroup>
      <thead><tr><th scope="col" rowspan="2">Horário</th>${cab1}</tr><tr>${cab2}</tr></thead><tbody>${corpo}</tbody></table></div>`;
}

function gt_render() {
    const R = GT.R, res = GERM.resumo(R), alvo = document.getElementById("gtResultado");
    if (!alvo) return;
    const itens = gt_itens(GT.visao);
    if (!itens.includes(GT.item)) GT.item = itens[0] || "";
    const linhas = GT.visao === "modalidade" ? [] : gt_linhasHorario(), cel = GT.visao === "modalidade" ? {} : gt_celulas();
    const rotuloBloco = (b, i) => {
        const disc = b.discs[Math.max(0, b.turmas.indexOf(GT.item))] || b.discs[0];
        const extra = [b.juncao && `junção ${b.juncao}`, b.anp && "ANP", !b.anp && b.amb, b.manual && "DAPE"].filter(Boolean).join(" · ");
        const quem = GT.visao === "professor" ? b.turmas.join(" + ") : gt_curto(b.prof) + (GT.visao === "ambiente" ? ` · ${b.turmas.join(" + ")}` : "");
        return `<button type="button" class="gt-aula${b.anp ? " gt-anp" : ""}${b.manual ? " gt-manual" : ""}" data-bloco="${b.id}" aria-label="${gt_esc(disc)}, ${gt_esc(quem)}${extra ? ", " + gt_esc(extra) : ""}${b.manual ? " (colocada pelo DAPE)" : ""}. Mover">${gt_esc(disc)}<small>${gt_esc(quem)}${extra ? ` · ${gt_esc(extra)}` : ""}</small></button>`;
    };
    const bloqueado = (dia, h) => GT.visao === "turma" && R.E.turmas[GT.item]?.bloqueados.has(`${dia}|${h}`);
    // v27.6: PRD/PGD que cederam e dias com 1 aula só (lidos do horário como está agora)
    const sitPrd = GERM.situacaoPrd(R.E, R.S, R.todos || R.blocos), cedidos = sitPrd.cedidos;
    const diasUm = GERM.diasUmaAula(R.E, R.S, R.todos || R.blocos);
    const nomeDia = { SEG: "segunda", TER: "terça", QUA: "quarta", QUI: "quinta", SEX: "sexta" }, nomeTurno = { M: "manhã", T: "tarde", N: "noite" };
    alvo.innerHTML = `
      ${R.avisos.length ? `<ul class="ger-pend">${R.avisos.map(a => `<li><span class="dg-selo dg-aviso">Conferir</span> ${gt_esc(a)}</li>`).join("")}</ul>` : ""}
      <div class="gt-cards" role="list">
        <div class="gt-card" role="listitem"><strong>${res.colocadas}</strong> de ${res.aulas} aulas colocadas</div>
        <div class="gt-card ${res.naoCoube ? "gt-alerta" : ""}" role="listitem"><strong>${res.naoCoube}</strong> aula(s) sem lugar</div>
        <div class="gt-card" role="listitem"><strong>${res.prdTot ? Math.round(100 * res.prdOk / res.prdTot) : 100}%</strong> dos PRD/PGD pedidos atendidos</div>
        <div class="gt-card" role="listitem"><strong>${res.sugOk}</strong> de ${res.sugTot} aulas fixas no horário pedido</div>
        <div class="gt-card ${cedidos.length ? "gt-alerta" : ""}" role="listitem"><strong>${cedidos.length}</strong> PRD/PGD que cederam</div>
        <div class="gt-card ${diasUm.length ? "gt-alerta" : ""}" role="listitem"><strong>${diasUm.length}</strong> dia(s) de professor com 1 aula só</div>
      </div>
      ${R.naoCoube.length ? `<h3 class="etp-sub">Não coube (${R.naoCoube.length})</h3>
        <ul class="gt-nao">${R.naoCoube.map(x => `<li><strong>${gt_esc(x.b.discs[0])}</strong> — ${gt_esc(x.b.turmas.join(" + "))} — ${gt_esc(x.b.prof)} (${x.b.k} aula${x.b.k > 1 ? "s" : ""}${x.b.anp ? ", ANP" : ""})<br>
          <span class="rad-nota">Motivo mais comum: ${gt_esc(x.motivo || "—")}</span> <button type="button" class="btn-secundario" data-encaixar="${x.b.id}">Procurar lugar</button></li>`).join("")}</ul>` : ""}
      ${(() => { const ms = (R.todos || R.blocos).filter(b => b.manual && R.S.colocado[b.id]); if (!ms.length) return "";
        return `<details class="dg-opcionais" open><summary>Aulas colocadas pelo DAPE como exceção (${ms.length})</summary><ul>${ms.map(b => { const p = R.S.colocado[b.id];
          return `<li><strong>${gt_esc(b.discs[0])}</strong> — ${gt_esc(b.turmas.join(" + "))} — ${gt_esc(b.prof)}: ${GT_DIAS_NOME[p.dia]} ${gt_esc(p.slots[0].h.split(" - ")[0])}. <span class="rad-nota">Regra que não foi seguida: ${gt_esc(b.manual)}</span></li>`; }).join("")}</ul></details>`; })()}
      ${cedidos.length ? `<details class="dg-opcionais"><summary>PRD/PGD que cederam (${cedidos.length}): não houve outro jeito</summary><ul>${cedidos.map(c => `<li>${gt_esc(c.prof)}: ${c.tipo} de ${nomeDia[c.dia]} com aula — ${c.blocos.map(b => `${gt_esc(b.discs[0])} (${gt_esc(b.turmas.join(" + "))}, ${nomeTurno[R.S.colocado[b.id].turno]}, ${b.k} aula${b.k > 1 ? "s" : ""})`).join("; ")}</li>`).join("")}</ul></details>` : ""}
      ${sitPrd.pgdBronze.length ? `<details class="dg-opcionais"><summary>PGD em 2 turnos livres (${sitPrd.pgdBronze.length}): o dia todo não foi possível</summary><ul>${sitPrd.pgdBronze.map(x => `<li>${gt_esc(x.prof)}: ${nomeDia[x.dia]}, aula só ${x.turno === "M" ? "de manhã" : x.turno === "T" ? "à tarde" : "à noite"}</li>`).join("")}</ul></details>` : ""}
      ${GT.modo === "IDEAL" || R.ideal ? (() => { const rel = GERM.relatorioIdeal(R.E, R.S, R.todos || R.blocos); GT.relIdeal = rel;
        const total = rel.reduce((a, x) => a + x.itens.length, 0);
        return `<details class="dg-opcionais" open><summary>Horário ideal: o que ele pede de cada professor (${rel.length} professor(es), ${total} aula(s) fora do pedido)</summary>
        <p class="rad-nota">Neste modo, só não cedem: choque, turno da turma, portaria, jornada e descanso, PRD fixa, ANP no dia da regra, máximo de aulas por dia e disciplina sem divisão. Abaixo, cada aula que não atende a um pedido do professor, para apresentar e negociar.</p>
        <p><button type="button" class="btn-secundario" id="gtIdealCsv">Baixar (CSV)</button></p>
        ${rel.length ? `<ul class="gt-livre-lista">${rel.map(x => `<li><strong>${gt_esc(x.prof)}</strong> (${x.itens.length}): ${x.itens.map(i => `${GT_DIAS_NOME[i.dia]} ${gt_esc(i.h.split(" - ")[0])} — ${gt_esc(i.b.discs[0])} (${gt_esc(i.b.turmas.join(" + "))}): <em>${gt_esc(i.motivo)}</em>`).join("; ")}</li>`).join("")}</ul>` : `<p>Todos os pedidos foram atendidos.</p>`}
        </details>`; })() : ""}
      ${(() => { const pa = GERM.parecerPrd(R.E, R.S); GT.parecer = pa; if (!pa.length) return "";
        const nd = d => nomeDia[d] || "—";
        return `<details class="dg-opcionais"><summary>Parecer do PRD por professor (${pa.length}): para apresentar aos professores</summary>
        <p><button type="button" class="btn-secundario" id="gtParecerCsv">Baixar parecer (CSV)</button></p>
        <div class="tabela-rolagem"><table class="dg-tabela"><thead><tr><th scope="col">Professor</th><th scope="col">Pediu</th><th scope="col">Ano passado</th><th scope="col">PRD</th><th scope="col">Parecer</th></tr></thead><tbody>
        ${pa.map(x => `<tr><td>${gt_esc(x.prof)}${x.fixa ? " (PRD fixa)" : ""}</td><td>${x.pedidos.map((d, i) => `${i + 1}ª ${nd(d)}`).join("<br>")}</td><td>${(x.anterior || []).map(nd).join(", ") || "—"}</td><td><strong>${nd(x.dia)}</strong><br><small>${gt_esc(x.situacao)}</small></td><td>${gt_esc(x.texto)}</td></tr>`).join("")}
        </tbody></table></div></details>`; })()}
      ${sitPrd.terceiro.length ? `<details class="dg-opcionais" open><summary>PRD em um 3º dia escolhido pelo SAGA (${sitPrd.terceiro.length}): apresentar ao professor</summary><p class="rad-nota">A 1ª e a 2ª opção não couberam; este é o dia inteiro livre que deixa as aulas mais bem encaixadas.</p><ul>${sitPrd.terceiro.map(x => { const d = GERM.prdDias(R.E.profs[x.prof]); return `<li>${gt_esc(x.prof)}: PRD na <strong>${nomeDia[x.dia]}</strong> (pediu ${nomeDia[d.p1] || "—"}${d.p2 ? ` e ${nomeDia[d.p2]}` : ""})</li>`; }).join("")}</ul></details>` : ""}
      ${sitPrd.segunda.length ? `<details class="dg-opcionais"><summary>PRD na 2ª opção (${sitPrd.segunda.length})</summary><ul>${sitPrd.segunda.map(x => `<li>${gt_esc(x.prof)}: PRD na ${nomeDia[x.dia]}</li>`).join("")}</ul></details>` : ""}
      ${diasUm.length ? `<details class="dg-opcionais"><summary>Professor com 1 aula só no dia (${diasUm.length}): não houve outro jeito</summary><ul>${diasUm.map(d => `<li>${gt_esc(d.prof)}: ${nomeDia[d.dia]}</li>`).join("")}</ul></details>` : ""}
      <h3 class="etp-sub">Horário gerado</h3>
      <div class="dg-topo">
        <label class="campo" for="gtVisao"><span class="campo-rotulo">Ver por</span><select id="gtVisao">${[["turma", "Turma"], ["professor", "Professor"], ["ambiente", "Ambiente"], ["modalidade", "Todas as turmas (modalidade)"]].map(([v, t]) => `<option value="${v}"${v === GT.visao ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="campo" for="gtItem"><span class="campo-rotulo">${GT.visao === "turma" ? "Turma" : GT.visao === "professor" ? "Professor" : GT.visao === "modalidade" ? "Modalidade" : "Ambiente"}</span><select id="gtItem">${itens.map(i => `<option${i === GT.item ? " selected" : ""}>${gt_esc(i)}</option>`).join("")}</select></label>
      </div>
      ${GT.visao === "modalidade" ? gt_gradeModalidade(GT.item) : `<div class="table-responsive" tabindex="0" aria-label="Horário gerado de ${gt_esc(GT.item)}"><table class="gt-grade"><thead><tr><th scope="col">Horário</th>${GERM.DIAS.map(d => `<th scope="col">${GT_DIAS_NOME[d]}</th>`).join("")}</tr></thead>
        <tbody>${linhas.map(s => `<tr><th scope="row">${gt_esc(s.h)}${s.especial ? "<small>especial</small>" : s.soPedido ? "<small>só pedido</small>" : ""}</th>${GERM.DIAS.map(d => {
            const l = cel[`${d}|${s.ini}`] || [];
            const vistos = new Set();
            const conteudo = l.filter(x => !vistos.has(x.b.id) && vistos.add(x.b.id)).map(x => rotuloBloco(x.b)).join("");
            const vazio = GT.visao === "turma" && !s.especial ? `<button type="button" class="gt-livre" data-livre="${d}|${s.ini}" aria-label="${GT_DIAS_NOME[d]} ${gt_esc(s.h)} livre: o que cabe aqui?">${bloqueado(d, s.h) ? "bloqueado · " : ""}o que cabe?</button>` : (bloqueado(d, s.h) ? `<span class="gt-vazio">bloqueado</span>` : "");
            return `<td class="${bloqueado(d, s.h) ? "gt-bloq" : ""}">${conteudo || vazio}</td>`;
        }).join("")}</tr>`).join("")}</tbody></table></div>`}
      <h3 class="etp-sub">Aprovar</h3>
      ${GT.aprovado ? `<p class="dg-resumo" role="status"><span class="dg-selo dg-ok">${GT.aprovado.situacao === "RASCUNHO" ? "Salva" : "Aprovada"}</span> Versão ${gt_esc(GT.aprovado.versao)} ${GT.aprovado.situacao === "RASCUNHO" ? "(rascunho) " : ""}na planilha MATRIZ, válida desde ${gt_esc(GT.aprovado.valido)} (${GT.aprovado.aulas} aulas). <button type="button" class="btn-secundario" id="gtDeNovo">Salvar outra versão</button></p>` : `
      <p class="rad-nota">"Salvar versão" guarda o que está na tela como rascunho (pode abrir depois e continuar). "Aprovar" grava a versão que vale. Toda gravação cria uma versão nova; as anteriores continuam guardadas. Copiar para as planilhas semanais é a Fase 3.</p>
      <div class="dg-topo">
        <label class="campo" for="gtValido"><span class="campo-rotulo">Vale a partir de</span><input id="gtValido" inputmode="numeric" placeholder="dd/mm/aaaa"></label>
        <label class="campo" for="gtObs"><span class="campo-rotulo">Observação</span><input id="gtObs" maxlength="300"></label>
        <button type="button" class="btn-secundario" id="gtRascunho">Salvar versão (rascunho)</button>
        <button type="button" class="btn-pdf" id="gtAprovar">Aprovar e gravar na MATRIZ</button>
      </div><p class="ch-aviso" id="gtErro" role="alert" hidden></p>`}`;
    const $ = s => alvo.querySelector(s);
    $("#gtVisao").onchange = e => { GT.visao = e.target.value; GT.item = ""; gt_render(); };
    $("#gtItem").onchange = e => { GT.item = e.target.value; gt_render(); };
    alvo.querySelectorAll("[data-bloco]").forEach(b => b.onclick = () => gt_dialogoMover(+b.dataset.bloco, b));
    const icsv = alvo.querySelector("#gtIdealCsv");
    if (icsv) icsv.onclick = () => {
        const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const linhas = [["Professor", "Dia", "Horário", "Disciplina", "Turma", "Pedido não atendido"],
            ...(GT.relIdeal || []).flatMap(x => x.itens.map(i => [x.prof, GT_DIAS_NOME[i.dia], i.h, i.b.discs[0], i.b.turmas.join(" + "), i.motivo]))];
        const blob = new Blob(["\ufeff" + linhas.map(l => l.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Horario ideal - pedidos ${String(GT.periodo).replace("/", "-")}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    const bcsv = alvo.querySelector("#gtParecerCsv");
    if (bcsv) bcsv.onclick = () => {
        const nd = { SEG: "segunda", TER: "terça", QUA: "quarta", QUI: "quinta", SEX: "sexta" };
        const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const linhas = [["Professor", "PRD fixa", "1ª opção", "2ª opção", "Ano passado", "PRD definida", "Situação", "Parecer"],
            ...(GT.parecer || []).map(x => [x.prof, x.fixa ? "SIM" : "", nd[x.pedidos[0]] || "", nd[x.pedidos[1]] || "", (x.anterior || []).map(d => nd[d]).join(", "), nd[x.dia] || "", x.situacao, x.texto])];
        const blob = new Blob(["\ufeff" + linhas.map(l => l.map(q).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Parecer PRD ${String(GT.periodo).replace("/", "-")}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    alvo.querySelectorAll("[data-encaixar]").forEach(b => b.onclick = () => gt_dialogoMover(+b.dataset.encaixar, b));
    if ($("#gtAprovar")) $("#gtAprovar").onclick = () => gt_aprovar("APROVADA");
    if ($("#gtRascunho")) $("#gtRascunho").onclick = () => gt_aprovar("RASCUNHO");
    if ($("#gtDeNovo")) $("#gtDeNovo").onclick = () => { GT.aprovado = null; gt_render(); };
    alvo.querySelectorAll("[data-livre]").forEach(b => b.onclick = () => { const [d, ini] = b.dataset.livre.split("|"); gt_dialogoLivre(d, +ini, b); });
    window.verificarRolagemTabelas?.();
}

// mover uma aula (ou encaixar uma que não coube): mostra só os lugares que respeitam as regras de ouro
function gt_dialogoMover(id, botao) {
    const R = GT.R, b = (R.todos || R.blocos)[id] || R.blocos.find(x => x.id === id);
    if (!b) return;
    const atual = R.S.colocado[b.id];
    if (atual) GERM.retirar(R.E, R.S, b);
    // o lugar onde a aula já está não entra na lista
    const cands = GERM.candidatos(R.E, R.S, b).filter(c => !atual || c.p.dia !== atual.dia || c.p.slots[0].ini !== atual.slots[0].ini).slice(0, 25);
    const motivo = cands.length ? "" : GERM.porQue(R.E, R.S, b);
    // nº 309 (item AZ): exceção do DAPE — horários sem choque que quebram alguma regra
    const validos = new Set(cands.map(c => `${c.p.dia}|${c.p.slots[0].ini}`));
    const ordemDia = d => GERM.DIAS.indexOf(d);
    const excs = GERM.posicoesTodas(R.E, b).filter(p => !(atual && p.dia === atual.dia && p.slots[0].ini === atual.slots[0].ini) && !validos.has(`${p.dia}|${p.slots[0].ini}`))
        .map(p => ({ p, ex: GERM.explicar(R.E, R.S, b, p) })).filter(x => !x.ex.choque)
        .sort((a, c) => ordemDia(a.p.dia) - ordemDia(c.p.dia) || a.p.slots[0].ini - c.p.slots[0].ini);
    if (atual) GERM.colocar(R.E, R.S, b, atual);
    let dlg = document.getElementById("dialogoGtMover");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "dialogoGtMover"; dlg.className = "a11y-dialogo dialogo-login"; dlg.setAttribute("aria-labelledby", "gtMovTitulo"); document.body.appendChild(dlg); dlg.addEventListener("close", () => dlg.__volta?.focus()); }
    dlg.__volta = botao;
    const desc = p => `${GT_DIAS_NOME[p.dia]}, ${p.slots[0].h.split(" - ")[0]} a ${p.slots[p.slots.length - 1].h.split(" - ")[1]}`;
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="gtMovTitulo">${gt_esc(b.discs[0])} — ${gt_esc(b.turmas.join(" + "))}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <p class="rad-nota">${gt_esc(b.prof)} · ${b.k} aula(s) seguida(s)${b.anp ? " · ANP" : ""}${b.amb && !b.anp ? ` · ${gt_esc(b.amb)}` : ""}. ${atual ? `Hoje: <strong>${gt_esc(desc(atual))}</strong>.` : "Está sem lugar."}</p>
        ${cands.length ? `<p class="rad-nota">Lugares que respeitam todas as regras de ouro (do melhor para o pior):</p>
          <div class="gt-opcoes" role="radiogroup" aria-label="Novo lugar">${cands.map((c, i) => `<label class="dg-passo"><input type="radio" name="gtLugar" value="${i}"${i === 0 ? " checked" : ""}> <span>${gt_esc(desc(c.p))} <small>(${c.pts > 0 ? "+" : ""}${c.pts} pontos)</small></span></label>`).join("")}</div>`
          : `<p class="ch-aviso">Nenhum lugar livre respeitando as regras de ouro. Motivo mais comum: ${gt_esc(motivo)}. Mova outra aula da turma ou do professor, ou use a exceção do DAPE abaixo.</p>`}
        ${excs.length ? `<details class="dg-opcionais"${cands.length ? "" : " open"}><summary>Colocar mesmo assim: exceção do DAPE (${excs.length} horário(s) sem choque)</summary>
          <p class="rad-nota">Turma, professor e laboratório estão livres nesses horários, mas cada um quebra a regra indicada. A aula fica marcada "DAPE" e o gerador não mexe nela.</p>
          <div class="gt-opcoes" role="radiogroup" aria-label="Horário da exceção">${excs.map((x, i) => `<label class="dg-passo"><input type="radio" name="gtExc" value="${i}"${i === 0 ? " checked" : ""}> <span>${gt_esc(desc(x.p))} <small>— ${gt_esc(x.ex.motivo || "regra de preferência")}</small></span></label>`).join("")}</div>
          <p><button type="button" class="btn-secundario" id="gtExcecao">Colocar como exceção</button></p></details>` : ""}
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Cancelar</button>
          ${atual ? `<button type="button" class="btn-secundario" id="gtTirar">Tirar do horário</button>` : ""}
          ${cands.length ? `<button type="button" class="btn-pdf" id="gtMover">${atual ? "Mover para cá" : "Colocar aqui"}</button>` : ""}</div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(x => x.onclick = () => dlg.close());
    const depois = () => {
        R.naoCoube = R.naoCoube.filter(x => x.b.id !== b.id);
        if (!R.S.colocado[b.id]) R.naoCoube.push({ b, motivo: "retirado pelo DAPE" });
        GT.aprovado = null; dlg.close(); gt_render();
    };
    if (dlg.querySelector("#gtMover")) dlg.querySelector("#gtMover").onclick = () => {
        const i = +(dlg.querySelector("input[name=gtLugar]:checked")?.value || 0);
        if (R.S.colocado[b.id]) GERM.retirar(R.E, R.S, b);
        GERM.colocar(R.E, R.S, b, cands[i].p);
        b.manual = null; b.fixo = false;   // lugar que respeita as regras: deixa de ser exceção
        if (!R.blocos.includes(b)) R.blocos.push(b);
        depois();
    };
    if (dlg.querySelector("#gtExcecao")) dlg.querySelector("#gtExcecao").onclick = () => {
        const x = excs[+(dlg.querySelector("input[name=gtExc]:checked")?.value || 0)];
        if (!confirm(`Colocar ${b.discs[0]} em ${desc(x.p)} como exceção do DAPE?\n\nRegra que não será seguida: ${x.ex.motivo || "regra de preferência"}.`)) return;
        gt_colocarExcecao(b, x.p, x.ex.motivo); depois();
    };
    if (dlg.querySelector("#gtTirar")) dlg.querySelector("#gtTirar").onclick = () => { GERM.retirar(R.E, R.S, b); b.manual = null; b.fixo = false; depois(); };
    dlg.showModal();
}

// nº 309: coloca a aula como exceção do DAPE (choque nunca é permitido)
function gt_colocarExcecao(b, p, motivo) {
    const R = GT.R;
    if (R.S.colocado[b.id]) GERM.retirar(R.E, R.S, b);
    if (GERM.choqueEm(R.E, R.S, b, p)) { alert("Esse horário tem choque e não pode ser usado."); return false; }
    GERM.colocar(R.E, R.S, b, p);
    b.manual = motivo || "colocada pelo DAPE"; b.fixo = true;
    if (!R.blocos.includes(b)) R.blocos.push(b);
    R.naoCoube = R.naoCoube.filter(x => x.b.id !== b.id);
    GT.aprovado = null;
    window.avisarLeitor?.(`${b.discs[0]} colocada como exceção do DAPE.`);
    return true;
}

// nº 309: "o que cabe aqui?" — horário livre da turma: cada aula da turma com o motivo exato
function gt_dialogoLivre(dia, ini, botao) {
    const R = GT.R, turma = GT.item;
    const todos = (R.todos || R.blocos).filter(b => b.turmas.includes(turma));
    const semLugar = new Set(R.naoCoube.map(x => x.b.id));
    const lista = todos.filter(b => !(R.S.colocado[b.id]?.dia === dia && R.S.colocado[b.id]?.slots[0].ini === ini))
        .sort((a, c) => (semLugar.has(c.id) ? 1 : 0) - (semLugar.has(a.id) ? 1 : 0) || a.discs[0].localeCompare(c.discs[0], "pt-BR"));
    const itens = lista.map(b => {
        const atual = R.S.colocado[b.id];
        if (atual) GERM.retirar(R.E, R.S, b);
        const p = GERM.posicoesTodas(R.E, b).find(q => q.dia === dia && q.slots[0].ini === ini);
        const ex = p ? GERM.explicar(R.E, R.S, b, p) : { choque: `não há ${b.k} aulas seguidas a partir deste horário`, motivo: "" };
        if (atual) GERM.colocar(R.E, R.S, b, atual);
        return { b, p, ex, atual };
    });
    let dlg = document.getElementById("dialogoGtLivre");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "dialogoGtLivre"; dlg.className = "a11y-dialogo dialogo-login"; dlg.setAttribute("aria-labelledby", "gtLivTitulo"); document.body.appendChild(dlg); dlg.addEventListener("close", () => dlg.__volta?.focus()); }
    dlg.__volta = botao;
    const hora = `${String(Math.floor(ini / 60)).padStart(2, "0")}:${String(ini % 60).padStart(2, "0")}`;
    const estado = x => x.ex.choque ? `<span class="dg-selo dg-alerta">Não dá</span> ${gt_esc(x.ex.choque)}`
        : x.ex.motivo ? `<span class="dg-selo dg-aviso">Só como exceção</span> ${gt_esc(x.ex.motivo)}`
        : `<span class="dg-selo dg-ok">Cabe</span> respeita todas as regras`;
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="gtLivTitulo">${gt_esc(turma)} — ${GT_DIAS_NOME[dia]}, ${hora}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <p class="rad-nota">Para cada aula da turma: se cabe neste horário e, se não, o motivo exato. As que estão sem lugar vêm primeiro.</p>
        <ul class="gt-livre-lista">${itens.map((x, i) => `<li><strong>${gt_esc(x.b.discs[Math.max(0, x.b.turmas.indexOf(turma))] || x.b.discs[0])}</strong> — ${gt_esc(x.b.prof)} (${x.b.k} aula${x.b.k > 1 ? "s" : ""}${x.b.anp ? ", ANP" : ""}) ${semLugar.has(x.b.id) ? `<span class="dg-selo">sem lugar</span>` : x.atual ? `<small>hoje: ${GT_DIAS_NOME[x.atual.dia]} ${gt_esc(x.atual.slots[0].h.split(" - ")[0])}</small>` : ""}<br>
          ${estado(x)} ${x.ex.choque ? "" : `<button type="button" class="btn-secundario" data-livre-por="${i}">${x.ex.motivo ? "Colocar como exceção" : x.atual ? "Mover para cá" : "Colocar aqui"}</button>`}</li>`).join("") || "<li>Nenhuma aula desta turma.</li>"}</ul>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Fechar</button></div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(x => x.onclick = () => dlg.close());
    dlg.querySelectorAll("[data-livre-por]").forEach(bt => bt.onclick = () => {
        const x = itens[+bt.dataset.livrePor];
        if (x.ex.motivo) {
            if (!confirm(`Colocar ${x.b.discs[0]} aqui como exceção do DAPE?\n\nRegra que não será seguida: ${x.ex.motivo}.`)) return;
            gt_colocarExcecao(x.b, x.p, x.ex.motivo);
        } else {
            if (R.S.colocado[x.b.id]) GERM.retirar(R.E, R.S, x.b);
            GERM.colocar(R.E, R.S, x.b, x.p); x.b.manual = null; x.b.fixo = false;
            if (!R.blocos.includes(x.b)) R.blocos.push(x.b);
            R.naoCoube = R.naoCoube.filter(y => y.b.id !== x.b.id); GT.aprovado = null;
        }
        dlg.close(); gt_render();
    });
    dlg.showModal();
}

async function gt_aprovar(situacao) {
    situacao = situacao === "RASCUNHO" ? "RASCUNHO" : "APROVADA";
    const R = GT.R, er = document.getElementById("gtErro");
    const valido = document.getElementById("gtValido").value.trim(), obs = document.getElementById("gtObs").value.trim();
    er.hidden = true;
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(valido)) { er.hidden = false; er.textContent = "Informe a data em que a matriz começa a valer (dd/mm/aaaa)."; return; }
    const linhas = GERM.linhasMatriz(R);
    const sem = R.naoCoube.reduce((s, x) => s + x.b.k, 0);
    if (!confirm(`${situacao === "RASCUNHO" ? "Salvar como rascunho" : "Aprovar e gravar"} a matriz na planilha MATRIZ, válida desde ${valido}?\n\n${linhas.length} aula(s) de turma.${sem ? `\nAtenção: ${sem} aula(s) ainda sem lugar ficam de fora.` : ""}`)) return;
    const bt = document.getElementById(situacao === "RASCUNHO" ? "gtRascunho" : "gtAprovar"), txt = bt.textContent; bt.disabled = true; bt.textContent = "Gravando…";
    const r = await window.apiAreaRestrita?.("matrizSalvar", { ano: String(GT.periodo).slice(0, 4), periodo: GT.periodo, validoDesde: valido, modo: GT.modo, obs, linhas, situacao });
    bt.disabled = false; bt.textContent = txt;
    if (!r || !r.ok) { er.hidden = false; er.textContent = r?.erro || "Não foi possível gravar."; return; }
    GT.aprovado = { versao: r.versao, valido, aulas: r.aulas, situacao: r.situacao || situacao }; GT.versaoSel = r.versao;
    window.avisarLeitor?.(`Matriz ${r.versao} gravada.`);
    gt_render();
}

// PDF: uma grade por turma (mesmo cabeçalho e rodapé dos outros PDFs)
function exportarGeradorPDF() {
    const R = GT.R;
    if (!R) { alert("Gere a matriz primeiro."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    if (typeof pdf_semQuebra === "function") pdf_semQuebra(pdf);
    const res = GERM.resumo(R);
    const turmas = gt_itens("turma");
    const visao = GT.visao, item = GT.item;
    GT.visao = "turma";
    turmas.forEach((t, i) => {
        if (i) pdf.addPage();
        GT.item = t;
        const topo = pdfCabecalho(pdf, `MATRIZ GERADA — ${t}`, [`${GT.periodo} · ${res.colocadas} de ${res.aulas} aulas colocadas${GT.aprovado ? ` · versão ${GT.aprovado.versao} desde ${GT.aprovado.valido}` : " · ainda não aprovada"}`], { margem: 10 });
        const cel = gt_celulas();
        const body = gt_linhasHorario().map(s => [s.h, ...GERM.DIAS.map(d => (cel[`${d}|${s.ini}`] || []).filter((x, k, a) => a.findIndex(y => y.b.id === x.b.id) === k)
            .map(x => `${x.b.discs[Math.max(0, x.b.turmas.indexOf(t))]} - ${gt_curto(x.b.prof)}${x.b.anp ? " (ANP)" : x.b.amb ? ` (${x.b.amb})` : ""}`).join("\n"))]);
        const opc = { theme: "grid", startY: topo, head: [["Horário", ...GERM.DIAS.map(d => GT_DIAS_NOME[d])]], body,
            styles: { fontSize: 7.5, cellPadding: 1.2, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle", halign: "center" },
            headStyles: { ...PDF_PADRAO.cabecalhoTabela }, columnStyles: { 0: { cellWidth: 24, fontStyle: "bold" } }, margin: { left: 10, right: 10 } };
        pdf.autoTable(opc);
    });
    pdfRodape(pdf, { margem: 10 });
    GT.visao = visao; GT.item = item;
    pdf.save(`MATRIZ GERADA ${GT.periodo.replace("/", "-")}`);
}

(function instalarGerador() {
    // item AS (nº 290): esta tela saiu de Relatórios e foi para a aba "Geração de horário" (js/geracao-aba.js)
})();
