/* =====================================================
   geracao-conferencia.js — GERAÇÃO DE HORÁRIO, FASE 1 (v27, item AP)
   Aba "Geração de horário" → etapa 3 (item AS, nº 290)

   Antes de gerar, confere se os dados estão prontos e faz as contas:
   • DESIGNACAO (professor, turma, CH, AMBIENTE, JUNCAO, SEPARAR, ANP)
   • AMBIENTES (uso exclusivo: quadra, laboratórios)
   • demandas dos professores do período (formulário do SAGA)
   • particularidades das turmas (turno e bloqueios, item Q)
   • regras GERAR_* da aba REGRAS (nada de número fixo no código)
   Mostra: pendências, capacidade por turma, uso de cada ambiente e
   carga × disponibilidade de cada professor.
   Motivos pessoais e comentários NÃO aparecem aqui nem no PDF.
===================================================== */

const GER = { periodo: null, dados: null };
const GER_DIAS = ["SEG", "TER", "QUA", "QUI", "SEX"];
const ger_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ger_n = t => (typeof normalizarTexto === "function" ? normalizarTexto(String(t || "")) : String(t || "").toUpperCase()).trim();
const GER_TURNO_COD = { manha: "M", tarde: "T", noite: "N" };

// valor de uma regra GERAR_* da aba REGRAS para a modalidade (null = não cadastrada)
function ger_regra(nome, mod) {
    const v = typeof rg_lista === "function" ? rg_lista(nome, mod || "TODAS") : [];
    return v.length ? v[v.length - 1] : null;
}
const ger_regraNum = (nome, mod) => { const v = ger_regra(nome, mod); const n = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(n) ? null : n; };
const GER_REGRAS_OBRIG = ["GERAR_PROF_MAX_AULAS_DIA", "GERAR_PROF_JORNADA_MAX", "GERAR_PROF_INTERJORNADA", "GERAR_PROF_MAX_TURNOS",
    "GERAR_TURMA_MAX_AULAS_DIA", "GERAR_DISCIPLINA_MAX_DIA", "GERAR_DIVISOR_CH"];

// modalidade da turma: pela planilha de horário do ano; sem ela, pela designação não dá para saber
function ger_modTurma(turma) { return (typeof mod_daTurma === "function" && mod_daTurma(turma)) || ""; }

// horários de aula normal da modalidade, por turno (sem os horários especiais da REGRAS)
function ger_horarios(mod) {
    const hs = typeof tur_horarios === "function" ? tur_horarios(mod) : [];
    const por = { M: [], T: [], N: [] };
    hs.forEach(h => {
        if (typeof regra_horarioEspecial === "function" && regra_horarioEspecial(h, mod)) return;
        const t = GER_TURNO_COD[typeof regra_turno === "function" ? regra_turno(h) : ""];
        if (t) por[t].push(h);
    });
    return por;
}

// turnos da turma pelo campo "Turno" das particularidades (texto livre)
function ger_turnosTurma(texto, por) {
    const t = ger_n(texto);
    const r = new Set();
    if (/INTEGRAL/.test(t)) { r.add("M"); r.add("T"); }
    if (/MATUT|MANHA/.test(t)) r.add("M");
    if (/VESPER|TARDE/.test(t)) r.add("T");
    if (/NOTUR|NOITE/.test(t)) r.add("N");
    if (r.size) return { turnos: [...r], informado: true };
    return { turnos: ["M", "T", "N"].filter(x => por[x].length), informado: false };
}

// v27: turno pelo curso (coluna TURNOS da aba CURSOS), quando a turma não tem turno próprio nas particularidades
function ger_turnoCurso(turma) { return (typeof cur_daTurma === "function" && cur_daTurma(turma)?.turnos) || ""; }

async function ger_carregar() {
    const [desig, amb, dem, tur, bloq] = await Promise.all([
        typeof carregarDesignacao === "function" ? carregarDesignacao(true) : null,
        typeof inst_ler === "function" ? inst_ler("AMBIENTES") : null,
        window.apiAreaRestrita ? window.apiAreaRestrita("demandaListar", { periodo: GER.periodo || "" }) : null,
        window.apiAreaRestrita ? window.apiAreaRestrita("turmaListar", { periodo: GER.periodo || "" }) : null,
        window.apiAreaRestrita ? window.apiAreaRestrita("turmaBloqueios") : null
    ]);
    const ambientes = {};
    (amb || []).slice(1).forEach(l => { const k = ger_n(l[0]); if (k) ambientes[k] = { chave: String(l[0]).trim(), nome: l[1] || l[0], exclusivo: ger_n(l[3]) !== "NAO", turno: ger_n(l[4]) }; });
    return { desig: desig || [], ambientes, dem: dem && dem.ok ? dem : null, tur: tur && tur.ok ? tur.turmas || [] : [], bloq: bloq && bloq.ok ? bloq.bloqueios || [] : [] };
}

function ger_analisar(base) {
    const pend = [];          // { nivel: "erro"|"aviso"|"info", grupo, texto }
    const add = (nivel, grupo, texto) => pend.push({ nivel, grupo, texto });
    const per = GER.periodo;

    // ---- regras
    GER_REGRAS_OBRIG.forEach(r => { if (ger_regra(r) === null && !(r === "GERAR_DIVISOR_CH" && mod_chaves().some(m => ger_regra(r, m) !== null))) add("erro", "Regras", `Falta a regra ${r} na aba REGRAS.`); });

    // ---- designação
    const nomesProf = new Set((listaProfessores || []).map(ger_n));
    const doPeriodo = base.desig.filter(d => typeof desig_valeNoPeriodo !== "function" || desig_valeNoPeriodo(d, per));
    if (!doPeriodo.length) add("erro", "Designação", `Nenhuma linha vale em ${per} (coluna PERIODO: ANUAL, SEMESTRE 1 ou SEMESTRE 2).`);
    const linhas = doPeriodo.map(d => {
        const mod = ger_modTurma(d.turma);
        const div = ger_regraNum("GERAR_DIVISOR_CH", mod);
        return { ...d, mod, aulas: div ? d.ch / div : null };
    });
    const semProf = (CH_ESTADO.designacaoSemProfessor || []).filter(d => typeof desig_valeNoPeriodo !== "function" || desig_valeNoPeriodo(d, per));
    semProf.forEach(d => add("aviso", "Designação", `${d.disciplina} — ${d.turma}: sem professor (a linha fica fora da geração até ter nome).`));
    const turmasSemMod = new Set();
    linhas.forEach(d => {
        if (!d.mod) turmasSemMod.add(d.turma);
        if (d.ch % 20) add("aviso", "Designação", `${d.disciplina} — ${d.turma}: CH ${d.ch} não é múltipla de 20.`);
        if (/\s-\s/.test(d.disciplina)) add("erro", "Designação", `"${d.disciplina}": nome com " - " (o hífen separa disciplina e professor na célula). Troque por ":".`);
        if (ger_n(d.professor) && nomesProf.size && !nomesProf.has(ger_n(d.professor)) && !(typeof obterNomeCompletoProfessor === "function" && nomesProf.has(ger_n(obterNomeCompletoProfessor(d.professor)))))
            add("erro", "Designação", `${d.professor} (${d.disciplina} — ${d.turma}) não está na planilha PROFESSORES.`);
        if (d.ambiente && !base.ambientes[ger_n(d.ambiente)]) add("erro", "Designação", `${d.disciplina} — ${d.turma}: ambiente ${d.ambiente} não está na aba AMBIENTES.`);
        if (d.aulas !== null && d.anp > d.aulas) add("erro", "Designação", `${d.disciplina} — ${d.turma}: ANP (${d.anp}) maior que as aulas da semana (${d.aulas}).`);
    });
    turmasSemMod.forEach(t => add("erro", "Designação", `Turma ${t} não existe na planilha de horário do ano (confira o nome).`));
    const turmasSalvasJ = {}; base.tur.forEach(t => { turmasSalvasJ[ger_n(t.turma)] = t.dados || {}; });
    const grupos = (campo) => { const g = {}; linhas.forEach(d => String(d[campo] || "").split(";").map(x => x.trim().toUpperCase()).filter(Boolean).forEach(c => (g[c] = g[c] || []).push(d))); return g; };
    Object.entries(grupos("juncao")).forEach(([c, ls]) => {
        if (ls.length < 2) add("aviso", "Junções", `${c}: só uma linha na designação.`);
        if (new Set(ls.map(d => ger_n(d.professor))).size > 1) add("aviso", "Junções", `${c}: professores diferentes (${[...new Set(ls.map(d => d.professor))].join(", ")}).`);
        if (new Set(ls.map(d => d.aulas)).size > 1) add("aviso", "Junções", `${c}: aulas por semana diferentes (${ls.map(d => `${d.turma}: ${d.aulas}`).join("; ")}).`);
        const tts = ls.map(d => { const por = d.mod ? ger_horarios(d.mod) : { M: [], T: [], N: [] }; return new Set(ger_turnosTurma(turmasSalvasJ[ger_n(d.turma)]?.identificacao?.turno || ger_turnoCurso(d.turma), por).turnos); });
        const comum = tts.reduce((a, b) => new Set([...a].filter(x => b.has(x))));
        if (!comum.size) add("aviso", "Junções", `${c}: as turmas não têm turno em comum; o gerador monta as aulas separadas.`);
    });
    Object.entries(grupos("separar")).forEach(([c, ls]) => { if (ls.length < 2) add("aviso", "Separar", `${c}: só uma linha na designação (precisa de pelo menos duas).`); });

    // ---- demandas
    const dem = base.dem;
    const demPorNome = {};
    if (!dem) add("aviso", "Demandas", "Não foi possível ler as demandas (entre na área restrita como DAPE).");
    else {
        if (!dem.periodos.some(p => p.periodo === per)) add("erro", "Demandas", `O período ${per} não está cadastrado no formulário de demandas.`);
        dem.demandas.forEach(x => { demPorNome[ger_n(x.nome)] = x.dados || {}; });
        const profs = [...new Set(linhas.map(d => d.professor).filter(Boolean))];
        const faltam = profs.filter(p => !demPorNome[ger_n(p)] && !demPorNome[ger_n(typeof obterNomeCompletoProfessor === "function" ? obterNomeCompletoProfessor(p) : p)]);
        if (faltam.length) add("info", "Demandas", `${faltam.length} professor(es) da designação sem demanda em ${per} (serão considerados disponíveis em tudo): ${faltam.join(", ")}.`);
    }

    // ---- turmas: capacidade semanal
    const turmasSalvas = {}; base.tur.forEach(t => { turmasSalvas[ger_n(t.turma)] = t.dados || {}; });
    const porTurma = {};
    linhas.forEach(d => { (porTurma[d.turma] = porTurma[d.turma] || { mod: d.mod, aulas: 0 }).aulas += d.aulas || 0; });
    const capTurmas = Object.entries(porTurma).filter(([, x]) => x.mod).map(([turma, x]) => {
        const por = ger_horarios(x.mod);
        const salvo = turmasSalvas[ger_n(turma)];
        const tt = ger_turnosTurma(salvo?.identificacao?.turno || ger_turnoCurso(turma), por);
        const hs = tt.turnos.flatMap(t => por[t]);
        const maxDia = ger_regraNum("GERAR_TURMA_MAX_AULAS_DIA", x.mod) || hs.length;
        let bloqueados = 0;
        base.bloq.filter(b => ger_n(b.turma) === ger_n(turma) && (!b.periodo || b.periodo === per) && hs.includes(String(b.horario).trim())).forEach(b => { bloqueados += b.freq === "quinzenal" ? 0.5 : b.freq === "mensal" ? 0.25 : 1; });
        const livres = GER_DIAS.length * Math.min(hs.length, maxDia) - bloqueados;
        if (!salvo) add("aviso", "Turmas", `${turma}: sem particularidades salvas em ${per} (bloqueios).`);
        if (!tt.informado) add("aviso", "Turmas", `${turma}: turno não informado (coluna TURNOS da aba CURSOS ou campo Turno das particularidades).`);
        return { turma, mod: x.mod, aulas: x.aulas, livres, bloqueados, turnos: tt.turnos.join("+"), informado: tt.informado };
    }).sort((a, b) => (a.livres - a.aulas) - (b.livres - b.aulas));
    capTurmas.filter(t => t.aulas > t.livres).forEach(t => add("erro", "Capacidade", `${t.turma}: ${t.aulas} aulas por semana para ${t.livres} horários livres.`));

    // ---- ambientes de uso exclusivo
    const usoAmb = {};
    linhas.filter(d => d.ambiente).forEach(d => {
        const k = ger_n(d.ambiente); const presenciais = Math.max(0, (d.aulas || 0) - (d.anp || 0));
        const u = (usoAmb[k] = usoAmb[k] || { aulas: 0, turmas: new Set(), mods: new Set() });
        // junção: a aula conjunta usa o ambiente uma vez só
        if (d.juncao && u[`J:${d.juncao}`]) return;
        if (d.juncao) u[`J:${d.juncao}`] = true;
        u.aulas += presenciais; u.turmas.add(d.turma); u.mods.add(d.mod);
    });
    const capAmb = Object.entries(base.ambientes).map(([k, a]) => {
        const u = usoAmb[k] || { aulas: 0, turmas: new Set(), mods: new Set() };
        const cap = [...(u.mods.size ? u.mods : new Set(mod_chaves()))].reduce((m, mod) => { const por = ger_horarios(mod); return Math.max(m, GER_DIAS.length * (por.M.length + por.T.length + por.N.length)); }, 0);
        if (a.exclusivo && u.aulas > cap) add("erro", "Ambientes", `${a.chave}: ${u.aulas} aulas por semana para ${cap} horários.`);
        return { chave: a.chave, nome: a.nome, aulas: u.aulas, cap, turmas: u.turmas.size, exclusivo: a.exclusivo };
    });

    // ---- professores: carga × disponibilidade
    const maxDiaProf = ger_regraNum("GERAR_PROF_MAX_AULAS_DIA") || 99;
    const carga = {};
    const juntas = new Set();
    linhas.filter(d => d.professor).forEach(d => {
        const k = d.professor;
        if (d.juncao) { const j = `${k}|${d.juncao}`; if (juntas.has(j)) return; juntas.add(j); }
        (carga[k] = carga[k] || { aulas: 0, mods: new Set() }).aulas += d.aulas || 0;
        carga[k].mods.add(d.mod);
    });
    const profs = Object.entries(carga).map(([nome, c]) => {
        const dd = demPorNome[ger_n(nome)] || demPorNome[ger_n(typeof obterNomeCompletoProfessor === "function" ? obterNomeCompletoProfessor(nome) : nome)] || null;
        let disp = 0, diasCom = new Set();
        // nº 299: horário especial (portaria): turnos não permitidos saem; máximo de turnos por dia
        const esp = dd && dd.especial && dd.especial.tipo ? dd.especial : null;
        const porDia = {};
        GER_DIAS.forEach(dia => ["M", "T", "N"].forEach(t => {
            if (esp && (esp.grade || {})[`${dia}-${t}`] === false) return;
            const aulasTurno = Math.max(0, ...[...c.mods].filter(Boolean).map(m => ger_horarios(m)[t].length));
            if (!aulasTurno) return;
            const k = `${dia}-${t}`;
            if (dd && (dd.disp || {})[k]?.v === "Não posso") return;
            if (dd && String((dd.prd || [])[0] || "").split("-")[0] === dia) return;   // PRD = o dia todo, noite incluída (nº 271/273)
            // PGD (nº 274): no mínimo 2 turnos livres; aqui conta só o maior turno do dia
            if (dd && String((dd.pgd || [])[0] || "").split("-")[0] === dia) { if (t !== "M") return; const mx = Math.max(...["M", "T", "N"].map(tt => Math.max(0, ...[...c.mods].filter(Boolean).map(m => ger_horarios(m)[tt].length)))); disp += mx; diasCom.add(dia); return; }
            if (esp && +esp.maxTurnos) { (porDia[dia] = porDia[dia] || []).push(aulasTurno); diasCom.add(dia); return; }
            disp += aulasTurno; diasCom.add(dia);
        }));
        if (esp && +esp.maxTurnos) Object.values(porDia).forEach(l => { disp += l.sort((a, b) => b - a).slice(0, +esp.maxTurnos).reduce((a, b) => a + b, 0); });
        // no máximo 2 turnos por dia e o teto de aulas por dia
        const teto = Math.min(disp, diasCom.size * maxDiaProf);
        const folga = teto - c.aulas;
        if (folga < 0) add("erro", "Professores", `${nome}: ${c.aulas} aulas por semana para cerca de ${teto} horários possíveis (pela demanda e pelas regras).`);
        return { nome, aulas: c.aulas, teto, folga, temDemanda: !!dd };
    }).sort((a, b) => a.folga - b.folga);

    return { pend, linhas, capTurmas, capAmb, profs, demOk: !!dem };
}

async function gerarTelaConferencia() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">A conferência da geração de horário é exclusiva do DAPE.</p>`; return; }
    if (!GER.periodo) { const h = new Date(); GER.periodo = `${(typeof anoSelecionado !== "undefined" && anoSelecionado) || h.getFullYear()}/${String(anoSelecionado) > String(h.getFullYear()) || h.getMonth() < 6 ? 1 : 2}`; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Conferindo designação, demandas, ambientes e turmas de ${ger_esc(GER.periodo)}…</div>`;
    let base;
    try { base = await ger_carregar(); } catch (e) { box.innerHTML = `<p class="ch-aviso">Não foi possível ler os dados: ${ger_esc(e.message)}</p>`; return; }
    if (!base.desig.length) { box.innerHTML = `<p class="ch-aviso">${typeof avisoDesignacao === "function" ? avisoDesignacao() || "A designação está vazia." : "A designação está vazia."}</p>`; return; }
    const a = ger_analisar(base);
    GER.dados = a;
    const periodos = base.dem ? base.dem.periodos.map(p => p.periodo) : [];
    if (!periodos.includes(GER.periodo)) periodos.push(GER.periodo);
    const nErro = a.pend.filter(p => p.nivel === "erro").length, nAviso = a.pend.filter(p => p.nivel === "aviso").length;
    const selo = n => n === "erro" ? "dg-erro" : n === "aviso" ? "dg-aviso" : "dg-info";
    const rotulo = n => n === "erro" ? "Corrigir" : n === "aviso" ? "Conferir" : "Informação";
    const cor = (x, cap) => x > cap ? "dg-erro" : x > cap * 0.9 ? "dg-aviso" : "dg-ok";
    box.innerHTML = `
      <div class="rad-titulo"><strong>Geração de horário: conferência dos dados</strong> — ${ger_esc(GER.periodo)}</div>
      <div class="dg-topo">
        <label class="campo" for="gerPer"><span class="campo-rotulo">Período das demandas e das turmas</span>
          <select id="gerPer">${periodos.sort().map(p => `<option${p === GER.periodo ? " selected" : ""}>${ger_esc(p)}</option>`).join("")}</select></label>
        <button type="button" class="btn-secundario" id="gerAtualizar">Conferir de novo</button>
      </div>
      <p class="dg-resumo" role="status">${a.linhas.length} linhas de designação · ${a.capTurmas.length} turmas · ${a.profs.length} professores ·
        <span class="dg-selo ${nErro ? "dg-erro" : "dg-ok"}">${nErro} para corrigir</span> <span class="dg-selo ${nAviso ? "dg-aviso" : "dg-ok"}">${nAviso} para conferir</span></p>
      <p class="rad-nota">${nErro ? "Corrija os itens marcados antes de gerar o horário." : "Nenhum impedimento encontrado: os dados estão prontos para a geração (fase 2)."} As contas usam a CH da designação, as regras GERAR_* da aba REGRAS, as demandas e as particularidades das turmas.</p>

      <h3 class="etp-sub">Pendências</h3>
      ${a.pend.length ? `<ul class="ger-pend">${a.pend.map(p => `<li><span class="dg-selo ${selo(p.nivel)}">${rotulo(p.nivel)}</span> <strong>${ger_esc(p.grupo)}:</strong> ${ger_esc(p.texto)}</li>`).join("")}</ul>` : `<p class="rad-nota">Nenhuma.</p>`}

      <h3 class="etp-sub">Capacidade das turmas (aulas por semana × horários livres)</h3>
      <div class="table-responsive" tabindex="0" aria-label="Capacidade das turmas"><table class="dg-tabela"><thead><tr><th scope="col">Turma</th><th scope="col">Modalidade</th><th scope="col">Turnos</th><th scope="col">Aulas/semana</th><th scope="col">Bloqueados</th><th scope="col">Horários livres</th><th scope="col">Sobra</th></tr></thead>
        <tbody>${a.capTurmas.map(t => `<tr><th scope="row">${ger_esc(t.turma)}</th><td>${ger_esc(t.mod)}</td><td>${ger_esc(t.turnos)}${t.informado ? "" : " <small>(não informado)</small>"}</td><td>${t.aulas}</td><td>${t.bloqueados}</td><td>${t.livres}</td>
          <td><span class="dg-selo ${cor(t.aulas, t.livres)}">${(t.livres - t.aulas).toFixed(t.livres % 1 ? 1 : 0)}</span></td></tr>`).join("")}</tbody></table></div>

      <h3 class="etp-sub">Ambientes de uso exclusivo</h3>
      <div class="table-responsive" tabindex="0" aria-label="Uso dos ambientes"><table class="dg-tabela"><thead><tr><th scope="col">Ambiente</th><th scope="col">Turmas</th><th scope="col">Aulas presenciais/semana</th><th scope="col">Horários na semana</th><th scope="col">Ocupação</th></tr></thead>
        <tbody>${a.capAmb.map(x => `<tr><th scope="row">${ger_esc(x.chave)}<br><small>${ger_esc(x.nome)}</small></th><td>${x.turmas}</td><td>${x.aulas}</td><td>${x.cap}</td>
          <td><span class="dg-selo ${cor(x.aulas, x.cap)}">${x.cap ? Math.round(100 * x.aulas / x.cap) : 0}%</span></td></tr>`).join("")}</tbody></table></div>

      <h3 class="etp-sub">Professores: carga × horários possíveis</h3>
      <p class="rad-nota">Horários possíveis = turnos sem "Não posso" e fora da 1ª opção de PRD/PGD, limitados a ${ger_esc(ger_regra("GERAR_PROF_MAX_AULAS_DIA") || "—")} aulas por dia. Junções contam uma vez.</p>
      <div class="table-responsive" tabindex="0" aria-label="Carga dos professores"><table class="dg-tabela"><thead><tr><th scope="col">Professor</th><th scope="col">Aulas/semana</th><th scope="col">Horários possíveis</th><th scope="col">Folga</th><th scope="col">Demanda</th></tr></thead>
        <tbody>${a.profs.map(p => `<tr><th scope="row">${ger_esc(p.nome)}</th><td>${p.aulas}</td><td>${p.teto}</td><td><span class="dg-selo ${cor(p.aulas, p.teto)}">${p.folga}</span></td><td>${p.temDemanda ? "Recebida" : "<em>Sem demanda</em>"}</td></tr>`).join("")}</tbody></table></div>`;
    box.querySelector("#gerPer").onchange = e => { GER.periodo = e.target.value; gerarTelaConferencia(); };
    box.querySelector("#gerAtualizar").onclick = () => gerarTelaConferencia();
    window.verificarRolagemTabelas?.();
}

function exportarConferenciaPDF() {
    const a = GER.dados;
    if (!a) { alert("Abra a conferência primeiro."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, `GERAÇÃO DE HORÁRIO — CONFERÊNCIA ${GER.periodo}`, [`${a.pend.length} pendência(s)`], { margem: 12 });
    const topo = cab();
    const estilo = { theme: "grid", styles: { fontSize: 7.5, cellPadding: 1.2, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "top" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 12, right: 12, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab() };
    pdf.autoTable({ ...estilo, startY: topo, head: [["Nível", "Grupo", "Pendência"]], body: a.pend.length ? a.pend.map(p => [p.nivel === "erro" ? "Corrigir" : p.nivel === "aviso" ? "Conferir" : "Info", p.grupo, p.texto]) : [["—", "—", "Nenhuma"]], columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 26 } } });
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 5, head: [["Turma", "Modalidade", "Turnos", "Aulas/semana", "Livres", "Sobra"]], body: a.capTurmas.map(t => [t.turma, t.mod, t.turnos, t.aulas, t.livres, t.livres - t.aulas]) });
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 5, head: [["Ambiente", "Turmas", "Aulas/semana", "Horários", "Ocupação"]], body: a.capAmb.map(x => [x.chave, x.turmas, x.aulas, x.cap, `${x.cap ? Math.round(100 * x.aulas / x.cap) : 0}%`]) });
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 5, head: [["Professor", "Aulas/semana", "Horários possíveis", "Folga"]], body: a.profs.map(p => [p.nome, p.aulas, p.teto, p.folga]) });
    pdfRodape(pdf, { margem: 12 });
    pdf.save(`GERACAO DE HORARIO - CONFERENCIA ${GER.periodo.replace("/", "-")}`);
}

(function instalarConferenciaGeracao() {
    // item AS (nº 290): esta tela saiu de Relatórios e foi para a aba "Geração de horário" (js/geracao-aba.js)
})();
