/* =====================================================
   etapas.js — ETAPAS (BIMESTRES) E BALANÇO DO CALENDÁRIO
   (v22, pedidos nº 77 a 80) — exclusivo do perfil DAPE

   Etapa = por DISCIPLINA, em AULAS (não em dias corridos):
   • Integrado: ano letivo, 4 etapas → a cada CH ÷ 4 aulas
     (ex.: 80 aulas → 20, 40, 60, 80)
   • Superior: cada semestre, 2 etapas → a cada CH ÷ 2 aulas
   • CH = planilha de DESIGNAÇÃO (em aulas), por professor,
     disciplina e turma (a mesma do relatório de Carga horária)
   • conta como no relatório de Carga horária: aula válida do
     horário (normal, sábado, [+], [R]), fora de feriado; aula em
     evento que não conta fica fora. v24 (nº 108): recuperação e
     exame NÃO contam na etapa (não são CH da disciplina)
   • a data da etapa é a da aula que completa o número; se a
     aula ainda é futura, é a PREVISÃO pelo próprio horário

   Balanço do calendário: em cada semestre, cada dia da semana
   precisa fechar 20 semanas (100 dias letivos ÷ 5). Os sábados
   letivos completam o dia que representam ("REFERENTE A").
   Ex.: 16 segundas + 4 sábados de segunda = 20.

   Configuração (planilha INSTITUICAO, opcional):
     ETAPAS_INTEGRADO = 4 · ETAPAS_SUPERIOR = 2
     DIAS_LETIVOS_INTEGRADO = 200 (ano) · DIAS_LETIVOS_SUPERIOR = 100 (semestre)
   Fins de etapa (planilha DATAS, opcional) para apontar atraso:
     INTEGRADO_ETAPA_1_FIM … INTEGRADO_ETAPA_4_FIM
     SUPERIOR_1_ETAPA_1_FIM, SUPERIOR_1_ETAPA_2_FIM, SUPERIOR_2_ETAPA_1_FIM, SUPERIOR_2_ETAPA_2_FIM
===================================================== */

const ETP = { linhas: [], balanco: [], corte: null, filtro: { mod: "", texto: "", situacao: "" } };
const ETP_DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta"];

function etp_cfg() {
    const I = typeof INSTITUICAO !== "undefined" ? INSTITUICAO : {};
    const n = (v, p) => { const x = parseInt(v, 10); return x > 0 ? x : p; };
    return {
        etapas: { INTEGRADO: n(I.ETAPAS_INTEGRADO, 4), SUPERIOR: n(I.ETAPAS_SUPERIOR, 2) },
        // dias letivos de UM semestre
        diasSemestre: { INTEGRADO: n(I.DIAS_LETIVOS_INTEGRADO, 200) / 2, SUPERIOR: n(I.DIAS_LETIVOS_SUPERIOR, 100) }
    };
}

const etp_data = t => { const [d, m, a] = String(t || "").split("/").map(Number); return a ? new Date(a, m - 1, d) : null; };
const etp_br = d => d ? d.toLocaleDateString("pt-BR") : "";
const etp_hoje = () => { const h = new Date(); h.setHours(0, 0, 0, 0); return h; };
const etp_sem = dia => typeof semestreDaDataHorario === "function" ? semestreDaDataHorario(dia) : (etp_data(dia).getMonth() < 6 ? 1 : 2);
const etp_ehSup = turma => (typeof turmasSuperior !== "undefined" ? turmasSuperior : []).some(t => normalizarTexto(t) === normalizarTexto(turma));

// fim de uma etapa pela planilha DATAS (ou null)
function etp_fimEtapa(mod, semestre, k) {
    const D = typeof DATAS_GERAIS !== "undefined" ? DATAS_GERAIS : {};
    const t = mod === "INTEGRADO" ? D[`INTEGRADO_ETAPA_${k}_FIM`] : D[`SUPERIOR_${semestre}_ETAPA_${k}_FIM`];
    return t ? etp_data(t) : null;
}

/* ---------- cálculo por disciplina ---------- */
function etp_calcular(corte) {
    corte = corte || etp_hoje();
    const cfg = etp_cfg();

    // aulas válidas por professor|disciplina|turma
    const aulas = {};
    BASE_GERAL.forEach(a => {
        if (!a.valor || !a.data || !ehAulaValida(a.valor) || isFeriado(a.data)) return;
        // v24 (nº 108): a etapa mede a CH da disciplina — só aulas normais
        { const t = typeof ch_tipo === "function" ? ch_tipo(a.valor, a) : ""; if (t === "recuperação" || t === "exame") return; }
        const k = ch_chave(obterDisciplinaRelatorio(a.valor), obterProfessorRelatorio(a.valor), a.turma);
        (aulas[k] = aulas[k] || []).push(a);
    });

    // designação: uma linha por professor/disciplina/turma
    const designadas = {};
    (CH_ESTADO.designacao || []).forEach(d => {
        if (!d.ch) return;
        const k = ch_chave(d.disciplina, d.professor, d.turma);
        if (!designadas[k]) designadas[k] = { ...d, ch: 0, professor: obterNomeCompletoProfessor(d.professor) || d.professor };
        designadas[k].ch += d.ch;
    });

    const linhas = Object.entries(designadas).map(([k, d]) => {
        const mod = etp_ehSup(d.turma) ? "SUPERIOR" : "INTEGRADO";
        let lista = (aulas[k] || []).slice();
        let semestre = null;
        if (mod === "SUPERIOR") {
            // o semestre em que a disciplina acontece (o de mais aulas)
            const cont = { 1: 0, 2: 0 };
            lista.forEach(a => cont[etp_sem(a.data)]++);
            semestre = cont[2] > cont[1] ? 2 : (cont[1] ? 1 : etp_sem(etp_br(corte)));
            lista = lista.filter(a => etp_sem(a.data) === semestre);
        }
        lista.sort((x, y) => etp_data(x.data) - etp_data(y.data) || ch_minutos(x.horario) - ch_minutos(y.horario));

        const n = cfg.etapas[mod];
        const dadas = lista.filter(a => etp_data(a.data) <= corte).length;
        const etapas = [];
        for (let i = 1; i <= n; i++) {
            const limite = Math.ceil((i * d.ch) / n);
            const aula = lista[limite - 1];
            const data = aula ? etp_data(aula.data) : null;
            const fim = etp_fimEtapa(mod, semestre, i);
            const ateFim = fim ? lista.filter(a => etp_data(a.data) <= fim).length : null;
            etapas.push({ n: i, limite, data, atingida: !!data && data <= corte, fim, ateFim });
        }
        const atual = etapas.filter(e => e.atingida).length;
        const proxima = etapas.find(e => !e.atingida) || null;

        // situação
        let situacao = { texto: "Em dia", classe: "ch-ok", atraso: false };
        const atrasada = etapas.find(e => e.fim && e.fim <= corte && e.ateFim < e.limite);
        const vaiAtrasar = proxima && proxima.fim && (!proxima.data || proxima.data > proxima.fim) ? proxima : null;
        if (atrasada) situacao = { texto: `Atrasada na ${atrasada.n}ª etapa (faltaram ${atrasada.limite - atrasada.ateFim})`, classe: "ch-alerta", atraso: true };
        else if (vaiAtrasar) situacao = { texto: `${vaiAtrasar.n}ª etapa não fecha até ${etp_br(vaiAtrasar.fim)}`, classe: "ch-alerta", atraso: true };
        else if (lista.length < d.ch) situacao = { texto: `Horário não fecha a CH (faltam ${d.ch - lista.length})`, classe: "ch-alerta", atraso: true };
        else if (atual === n) situacao = { texto: "Todas as etapas atingidas", classe: "ch-ok", atraso: false };
        else if (lista.length > d.ch) situacao = { texto: `Acima da CH (+${lista.length - d.ch})`, classe: "ch-acima", atraso: false };

        return {
            chave: k, mod, semestre, turma: d.turma, disciplina: d.disciplina, professor: d.professor,
            ch: d.ch, n, dadas, previstas: lista.length - dadas, total: lista.length, etapas, atual, proxima, situacao
        };
    }).sort((a, b) => String(b.mod).localeCompare(a.mod) || a.turma.localeCompare(b.turma, "pt-BR") ||
        a.disciplina.localeCompare(b.disciplina, "pt-BR") || a.professor.localeCompare(b.professor, "pt-BR"));

    ETP.linhas = linhas;
    ETP.corte = corte;
    return linhas;
}

/* ---------- balanço do calendário por dia da semana ---------- */
const ETP_REF = { SEG: 1, TER: 2, QUA: 3, QUI: 4, SEX: 5 };

function etp_refDoSabado(dia, valores, mod) {
    const of = typeof sabadosOficiais === "function" ? sabadosOficiais(mod) : null;
    if (of && Object.prototype.hasOwnProperty.call(of, dia)) {
        return ETP_REF[normalizarTexto(of[dia] || "").slice(0, 3)] || 0;
    }
    for (const v of valores) {
        const m = normalizarTexto(v).match(/REFERENTE (?:A|AO|À) (SEGUNDA|TERCA|QUARTA|QUINTA|SEXTA)/);
        if (m) return ETP_REF[m[1].slice(0, 3)];
    }
    return 0;
}

function etp_balanco() {
    const cfg = etp_cfg();
    const hoje = etp_hoje();
    const porDia = {};                       // mod|data → valores
    BASE_GERAL.forEach(a => {
        if (!a.data || !a.valor || isFeriado(a.data)) return;
        const k = `${a.modalidade}|${a.data}`;
        (porDia[k] = porDia[k] || { mod: a.modalidade, data: a.data, aulas: 0, valores: [] });
        if (ehAulaValida(a.valor)) porDia[k].aulas++;
        porDia[k].valores.push(a.valor);
    });
    // sábados da planilha oficial (da modalidade) contam mesmo sem aula lançada
    const oficiaisDe = mod => { const m = typeof sabadosOficiais === "function" ? sabadosOficiais(mod) : null; return m ? Object.keys(m) : []; };

    const blocos = [];
    ["INTEGRADO", "SUPERIOR"].forEach(mod => {
        const datasMod = Object.values(porDia).filter(x => x.mod === mod);
        const oficiais = oficiaisDe(mod);
        if (!datasMod.length) return;
        [1, 2].forEach(sem => {
            const dias = datasMod.filter(x => etp_sem(x.data) === sem);
            if (!dias.length) return;
            const uteis = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, sab = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
            let semRef = [], ultima = null;
            const vistos = new Set();
            dias.forEach(x => {
                const d = etp_data(x.data), wd = d.getDay();
                if (!ultima || d > ultima) ultima = d;
                if (wd >= 1 && wd <= 5) { if (x.aulas) uteis[wd]++; return; }
                if (wd !== 6) return;
                const oficial = oficiais.includes(x.data);
                // com a planilha SABADOS, só os sábados dela são letivos (mesma regra da aba Horários)
                if (oficiais.length ? !oficial : !x.aulas) return;
                vistos.add(x.data);
                const r = etp_refDoSabado(x.data, x.valores, mod);
                if (r) sab[r]++; else semRef.push(x.data);
            });
            const alvo = cfg.diasSemestre[mod] / 5;
            const fimSem = typeof DATAS_GERAIS !== "undefined" ? etp_data(DATAS_GERAIS[`${mod}_${sem}_FIM`]) : null;
            // completo: planilha preenchida até o fim do semestre (ou semestre já passou)
            const completo = fimSem ? ultima >= new Date(fimSem.getTime() - 3 * 864e5) : ultima < hoje;
            const linhas = [1, 2, 3, 4, 5].map(wd => {
                const total = uteis[wd] + sab[wd];
                return { wd, nome: ETP_DIAS[wd], uteis: uteis[wd], sabados: sab[wd], total, alvo, dif: total - alvo };
            });
            const totalDias = linhas.reduce((s, l) => s + l.total, 0) + semRef.length;
            blocos.push({ mod, sem, linhas, semRef, ultima, completo, alvo, totalDias, alvoDias: cfg.diasSemestre[mod] });
        });
    });
    ETP.balanco = blocos;
    return blocos;
}

// disciplinas da matriz que caem num dia da semana (afetadas por um dia que não fecha)
function etp_afetadas(mod, sem, wd) {
    const m = (CH_ESTADO.matriz || []).filter(x => x.modalidade === mod && x.diaSemana === wd && (x.semestre === null || x.semestre === sem));
    const set = new Map();
    m.forEach(x => set.set(`${x.disciplina}|${x.turma}`, `${x.disciplina} – ${x.turma}${x.professor ? ` (${x.professor})` : ""}`));
    return [...set.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function etp_alertasCalendario() {
    const nomeMod = m => m === "INTEGRADO" ? "Integrado" : "Superior";
    const out = [];
    ETP.balanco.forEach(b => {
        if (!b.completo) return;
        b.linhas.filter(l => l.dif !== 0).forEach(l => {
            const afet = etp_afetadas(b.mod, b.sem, l.wd);
            out.push(`${nomeMod(b.mod)}, ${b.sem}º semestre: ${l.nome.toLowerCase()} tem ${l.uteis} + ${l.sabados} sábado${l.sabados === 1 ? "" : "s"} = ${l.total} de ${l.alvo}` +
                ` (${l.dif < 0 ? `faltam ${-l.dif}` : `sobram ${l.dif}`})${afet.length ? ` · ${afet.length} disciplina${afet.length > 1 ? "s" : ""} afetada${afet.length > 1 ? "s" : ""}` : ""}`);
        });
        if (b.semRef.length) out.push(`${nomeMod(b.mod)}, ${b.sem}º semestre: ${b.semRef.length} sábado(s) letivo(s) sem "REFERENTE A" (${b.semRef.join(", ")})`);
    });
    return out;
}

/* ---------- textos para avisos e resumo ---------- */
function etp_textoEtapa(l, e) {
    return `${l.disciplina} – ${l.turma} (${l.professor}): ${e.n}ª etapa atingida em ${etp_br(e.data)} (${e.limite}/${l.ch} aulas)`;
}

function etp_etapasEntre(ini, fim) {
    const out = [];
    ETP.linhas.forEach(l => l.etapas.forEach(e => {
        if (e.data && e.data > ini && e.data <= fim) out.push({ l, e, texto: etp_textoEtapa(l, e) });
    }));
    return out.sort((a, b) => a.e.data - b.e.data);
}

async function etp_preparar(corte) {
    await Promise.all([carregarDesignacao(), carregarMatriz()]);
    etp_calcular(corte);
    etp_balanco();
}

// usado pelo envio semanal (pacotes.js): vai no resumo do DAPE
window.etp_resumoSemanal = async function (corte) {
    corte = corte || etp_hoje();
    await etp_preparar(corte);
    const ini = new Date(corte); ini.setDate(ini.getDate() - 7);
    return {
        etapasSemana: etp_etapasEntre(ini, corte).map(x => x.texto),
        etapasAtrasadas: ETP.linhas.filter(l => l.situacao.atraso).map(l => `${l.disciplina} – ${l.turma} (${l.professor}): ${l.situacao.texto}`),
        calendario: etp_alertasCalendario(),
        conflitosEventos: (typeof EVT_CONFLITOS !== "undefined" ? EVT_CONFLITOS : []).map(c =>
            `${evt_textoConflito(c)}: retire a aula da planilha ou mude o evento para CONTA_AULA = SIM`),
        // v24: aulas em horários especiais da planilha REGRAS
        regrasHorario: (typeof REGRA_ALERTAS !== "undefined" ? REGRA_ALERTAS : []).map(regra_textoAlerta)
    };
};

/* ---------- tela (Relatórios → Etapas) ---------- */
function etp_barra(l) {
    const pct = Math.min(100, Math.round((l.dadas / l.ch) * 100));
    const seg = l.etapas.map(e => {
        const ant = e.n === 1 ? 0 : l.etapas[e.n - 2].limite;
        const fra = Math.max(0, Math.min(1, (l.dadas - ant) / (e.limite - ant)));
        return `<span class="etp-seg${fra >= 1 ? " cheia" : ""}"><span style="width:${Math.round(fra * 100)}%"></span></span>`;
    }).join("");
    return `<div class="etp-barra" role="img" aria-label="${l.atual} de ${l.n} etapas atingidas; ${l.dadas} de ${l.ch} aulas (${pct}%)">${seg}</div>
        <small class="etp-num">${l.atual}/${l.n} etapas · ${l.dadas}/${l.ch}</small>`;
}

function etp_datas(l) {
    return l.etapas.map(e => {
        const txt = e.data ? etp_br(e.data).slice(0, 5) : "—";
        return `<span class="etp-data${e.atingida ? " ok" : ""}" title="${e.n}ª etapa: aula nº ${e.limite}${e.fim ? ` · fim da etapa ${etp_br(e.fim)}` : ""}">${e.n}ª ${txt}${e.atingida ? "" : (e.data ? " (prev.)" : "")}</span>`;
    }).join(" ");
}

function etp_proximaTexto(l) {
    if (!l.proxima) return "Concluída";
    if (!l.proxima.data) return `${l.proxima.n}ª: faltam ${l.proxima.limite - l.total} aula(s) no horário`;
    return `${l.proxima.n}ª em ${etp_br(l.proxima.data)} (faltam ${l.proxima.limite - l.dadas})`;
}

function etp_filtradas() {
    const f = ETP.filtro, t = normalizarTexto(f.texto || "");
    return ETP.linhas.filter(l =>
        (!f.mod || l.mod === f.mod) &&
        (!t || normalizarTexto(`${l.turma} ${l.disciplina} ${l.professor}`).includes(t)) &&
        (!f.situacao || (f.situacao === "atraso" ? l.situacao.atraso : l.etapas.some(e => e.atingida && e.data > new Date(ETP.corte.getTime() - 7 * 864e5)))));
}

function etp_tabelaHTML() {
    const lista = etp_filtradas();
    if (!lista.length) return `<p class="ch-aviso">Nenhuma disciplina com esses filtros.</p>`;
    return `<div class="table-responsive"><table class="rad-tabela-semestres ch-tabela etp-tabela">
      <caption class="sr-only">Etapas por disciplina</caption>
      <thead><tr><th>Turma</th><th>Disciplina</th><th>Professor</th><th>CH</th><th>Andamento</th><th>Etapas</th><th>Próxima etapa</th><th>Situação</th></tr></thead>
      <tbody>${lista.map(l => `<tr>
        <td class="col-texto" data-rotulo="Turma">${ch_esc(l.turma)}${l.semestre ? `<small> · ${l.semestre}º sem.</small>` : ""}</td>
        <td class="col-texto" data-rotulo="Disciplina">${ch_esc(l.disciplina)}</td>
        <td class="col-texto" data-rotulo="Professor">${ch_esc(l.professor)}</td>
        <td data-rotulo="CH">${l.ch}</td>
        <td data-rotulo="Andamento">${etp_barra(l)}</td>
        <td class="col-texto" data-rotulo="Etapas">${etp_datas(l)}</td>
        <td class="col-texto" data-rotulo="Próxima etapa">${ch_esc(etp_proximaTexto(l))}</td>
        <td data-rotulo="Situação"><span class="ch-situacao ${l.situacao.classe}">${ch_esc(l.situacao.texto)}</span></td>
      </tr>`).join("")}</tbody></table></div>`;
}

function etp_balancoHTML() {
    if (!ETP.balanco.length) return `<p class="ch-aviso">Sem datas no horário para montar o balanço.</p>`;
    return ETP.balanco.map(b => `
      <div class="etp-bloco">
        <h4>${b.mod === "INTEGRADO" ? "Integrado" : "Superior"} — ${b.sem}º semestre
          <small>(${b.totalDias} de ${b.alvoDias} dias letivos · planilha até ${etp_br(b.ultima)}${b.completo ? "" : " · em preenchimento"})</small></h4>
        <div class="table-responsive"><table class="rad-tabela-semestres ch-tabela etp-balanco">
          <caption class="sr-only">Balanço de dias da semana, ${b.mod}, ${b.sem}º semestre</caption>
          <thead><tr><th>Dia</th><th>Dias no calendário</th><th>Sábados que representam o dia</th><th>Total</th><th>Precisa</th><th>Situação</th></tr></thead>
          <tbody>${b.linhas.map(l => {
              const afet = l.dif < 0 ? etp_afetadas(b.mod, b.sem, l.wd) : [];
              const sit = l.dif === 0 ? `<span class="ch-situacao ch-ok">Fecha</span>`
                  : `<span class="ch-situacao ${b.completo ? "ch-alerta" : "ch-fora"}">${l.dif < 0 ? `Faltam ${-l.dif}` : `Sobram ${l.dif}`}${b.completo ? "" : " (até agora)"}</span>`;
              return `<tr>
                <td class="col-texto" data-rotulo="Dia">${l.nome}</td>
                <td data-rotulo="Dias no calendário">${l.uteis}</td>
                <td data-rotulo="Sábados">${l.sabados}</td>
                <td data-rotulo="Total"><strong>${l.total}</strong></td>
                <td data-rotulo="Precisa">${l.alvo}</td>
                <td class="col-texto" data-rotulo="Situação">${sit}${afet.length ? `<details class="etp-afetadas"><summary>${afet.length} disciplina${afet.length > 1 ? "s" : ""} afetada${afet.length > 1 ? "s" : ""}</summary><ul>${afet.map(x => `<li>${ch_esc(x)}</li>`).join("")}</ul></details>` : ""}</td>
              </tr>`; }).join("")}</tbody></table></div>
        ${b.semRef.length ? `<p class="rad-nota">Sábados letivos sem "REFERENTE A": ${b.semRef.join(", ")}. Informe na planilha SABADOS.</p>` : ""}
      </div>`).join("");
}

function etp_conflitosHTML() {
    const c = typeof EVT_CONFLITOS !== "undefined" ? EVT_CONFLITOS : [];
    if (!c.length) return "";
    return `<div class="etp-conflitos" role="alert">
      <h4>Aulas em horário de evento que não conta (${c.length})</h4>
      <p class="rad-nota">Retire a aula da planilha de horário ou mude o evento para CONTA_AULA = SIM. Até lá, a aula não é contada.</p>
      ${c.length > 5
        ? `<ul>${c.slice(0, 3).map(x => `<li>${ch_esc(evt_textoConflito(x))}</li>`).join("")}</ul>
           <details><summary>Ver todas as ${c.length} aulas</summary><ul>${c.slice(3).map(x => `<li>${ch_esc(evt_textoConflito(x))}</li>`).join("")}</ul></details>`
        : `<ul>${c.map(x => `<li>${ch_esc(evt_textoConflito(x))}</li>`).join("")}</ul>`}</div>`;
}

async function gerarTelaEtapas() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O painel de etapas é exclusivo do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Calculando as etapas de todas as disciplinas…</div>`;
    await etp_preparar();
    if (!CH_ESTADO.designacao || !CH_ESTADO.designacao.length) {
        box.innerHTML = `<p class="ch-aviso">${typeof avisoDesignacao === "function" && avisoDesignacao() || "Cadastre a planilha de designação (CH de cada disciplina) para acompanhar as etapas."}</p>
          <h3 class="etp-sub">Balanço do calendário por dia da semana</h3>${etp_balancoHTML()}`;
        return;
    }
    const cfg = etp_cfg();
    const semana = etp_etapasEntre(new Date(ETP.corte.getTime() - 7 * 864e5), ETP.corte).length;
    const atrasos = ETP.linhas.filter(l => l.situacao.atraso).length;
    box.innerHTML = `
      <div class="rad-titulo"><strong>Etapas (bimestres)</strong> — ${ETP.linhas.length} disciplinas
        <small>(posição em ${etp_br(ETP.corte)})</small></div>
      <p class="rad-nota">Integrado: ${cfg.etapas.INTEGRADO} etapas no ano (CH ÷ ${cfg.etapas.INTEGRADO}). Superior: ${cfg.etapas.SUPERIOR} etapas no semestre (CH ÷ ${cfg.etapas.SUPERIOR}).
        A etapa é atingida quando a disciplina completa o número de aulas, contando os sábados. Datas com "(prev.)" são previsões pelo horário.</p>
      <div class="etp-resumo">
        <p><strong>${semana}</strong> etapa${semana === 1 ? "" : "s"} atingida${semana === 1 ? "" : "s"} nos últimos 7 dias</p>
        <p><strong>${atrasos}</strong> disciplina${atrasos === 1 ? "" : "s"} com atraso ou CH que não fecha</p>
        <p><strong>${(typeof EVT_CONFLITOS !== "undefined" ? EVT_CONFLITOS : []).length}</strong> aula(s) em conflito com eventos</p>
      </div>
      ${etp_conflitosHTML()}
      <div class="etp-filtros">
        <label class="campo" for="etpMod"><span class="campo-rotulo">Modalidade</span>
          <select id="etpMod"><option value="">Todas</option><option value="INTEGRADO">Integrado</option><option value="SUPERIOR">Superior</option></select></label>
        <label class="campo" for="etpSit"><span class="campo-rotulo">Mostrar</span>
          <select id="etpSit"><option value="">Todas as disciplinas</option><option value="semana">Etapa atingida na semana</option><option value="atraso">Com atraso</option></select></label>
        <label class="campo" for="etpTexto"><span class="campo-rotulo">Turma, disciplina ou professor</span>
          <input id="etpTexto" class="campo-texto" type="search" autocomplete="off"></label>
      </div>
      <div id="etpTabela" aria-live="polite">${etp_tabelaHTML()}</div>
      <h3 class="etp-sub">Balanço do calendário por dia da semana</h3>
      <p class="rad-nota">Cada dia da semana precisa fechar ${cfg.diasSemestre.SUPERIOR / 5} semanas no semestre; os sábados letivos completam o dia que representam.</p>
      ${etp_balancoHTML()}`;
    const re = () => { box.querySelector("#etpTabela").innerHTML = etp_tabelaHTML(); window.verificarRolagemTabelas?.(); };
    box.querySelector("#etpMod").value = ETP.filtro.mod;
    box.querySelector("#etpSit").value = ETP.filtro.situacao;
    box.querySelector("#etpTexto").value = ETP.filtro.texto;
    box.querySelector("#etpMod").onchange = e => { ETP.filtro.mod = e.target.value; re(); };
    box.querySelector("#etpSit").onchange = e => { ETP.filtro.situacao = e.target.value; re(); };
    box.querySelector("#etpTexto").oninput = e => { ETP.filtro.texto = e.target.value; re(); };
    etp_marcarVistas();
    window.verificarRolagemTabelas?.();
}

/* ---------- PDF (mesmo padrão dos demais) ---------- */
function exportarEtapasPDF() {
    if (!ETP.corte) { alert("Gere o painel antes de baixar o PDF."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const titulo = "ETAPAS (BIMESTRES) E BALANÇO DO CALENDÁRIO";
    const linhasCab = [`Posição em ${etp_br(ETP.corte)} | ${etp_filtradas().length} disciplinas`];
    const cab = () => pdfCabecalho(pdf, titulo, linhasCab, { margem: 10 });
    const topo = cab();
    const estilo = {
        theme: "grid",
        styles: { fontSize: 7, cellPadding: 1.2, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, halign: "center", valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela },
        margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior },
        didDrawPage: () => cab()
    };
    pdf.autoTable({
        ...estilo, startY: topo,
        head: [["Turma", "Disciplina", "Professor", "CH", "Dadas", "Etapas", "Datas das etapas", "Próxima etapa", "Situação"]],
        body: etp_filtradas().map(l => [
            l.turma + (l.semestre ? ` (${l.semestre}º sem.)` : ""), l.disciplina, l.professor, l.ch, l.dadas, `${l.atual}/${l.n}`,
            l.etapas.map(e => `${e.n}ª ${e.data ? etp_br(e.data).slice(0, 5) : "—"}${e.atingida || !e.data ? "" : " (prev.)"}`).join("  "),
            etp_proximaTexto(l), l.situacao.texto]),
        columnStyles: { 0: { halign: "left" }, 1: { halign: "left" }, 2: { halign: "left" }, 6: { halign: "left" }, 7: { halign: "left" }, 8: { fontStyle: "bold" } },
        didParseCell: d => { if (d.section === "body" && d.column.index === 8 && /Atrasada|não fecha/.test(String(d.cell.raw))) d.cell.styles.textColor = [176, 0, 32]; }
    });
    ETP.balanco.forEach(b => {
        pdf.autoTable({
            ...estilo, startY: pdf.lastAutoTable.finalY + 6,
            head: [[{ content: `${b.mod === "INTEGRADO" ? "INTEGRADO" : "SUPERIOR"} — ${b.sem}º SEMESTRE · ${b.totalDias} de ${b.alvoDias} dias letivos · planilha até ${etp_br(b.ultima)}${b.completo ? "" : " (em preenchimento)"}`, colSpan: 6 }],
                ["Dia", "Dias no calendário", "Sábados", "Total", "Precisa", "Situação"]],
            body: b.linhas.map(l => [l.nome, l.uteis, l.sabados, l.total, l.alvo, l.dif === 0 ? "Fecha" : (l.dif < 0 ? `Faltam ${-l.dif}` : `Sobram ${l.dif}`)]),
            tableWidth: 150
        });
    });
    const c = typeof EVT_CONFLITOS !== "undefined" ? EVT_CONFLITOS : [];
    if (c.length) {
        pdf.autoTable({
            ...estilo, startY: pdf.lastAutoTable.finalY + 6,
            head: [[{ content: "AULAS EM HORÁRIO DE EVENTO QUE NÃO CONTA (retirar da planilha ou mudar o evento para CONTA_AULA = SIM)", colSpan: 6 }],
                ["Data", "Horário", "Turma", "Disciplina", "Professor", "Evento"]],
            body: c.map(x => [x.data, x.horario, x.turma, x.disciplina, x.professor, x.evento])
        });
    }
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`ETAPAS E CALENDARIO - ${etp_br(ETP.corte).replace(/\//g, "_")}`);
}

/* ---------- aviso ao entrar (DAPE) ---------- */
const ETP_VISTAS = "saga-etapas-vistas";
function etp_vistas() { try { return new Set(JSON.parse(localStorage.getItem(ETP_VISTAS) || "[]")); } catch (e) { return new Set(); } }
function etp_chaveEtapa(l, e) { return `${typeof anoSelecionado !== "undefined" ? anoSelecionado : ""}|${l.chave}|${l.semestre || ""}|${e.n}`; }
function etp_marcarVistas() {
    const v = etp_vistas();
    ETP.linhas.forEach(l => l.etapas.forEach(e => { if (e.atingida) v.add(etp_chaveEtapa(l, e)); }));
    try { localStorage.setItem(ETP_VISTAS, JSON.stringify([...v].slice(-5000))); } catch (e) {}
}

async function etp_avisoAoEntrar() {
    if (sessionStorage.getItem("saga-etapas-aviso")) return;
    if (!Array.isArray(BASE_GERAL) || !BASE_GERAL.length) return;
    sessionStorage.setItem("saga-etapas-aviso", "1");
    try { await etp_preparar(); } catch (e) { return; }
    const primeiraVez = !localStorage.getItem(ETP_VISTAS);
    const vistas = etp_vistas();
    const novas = [];
    ETP.linhas.forEach(l => l.etapas.forEach(e => { if (e.atingida && !vistas.has(etp_chaveEtapa(l, e))) novas.push({ l, e }); }));
    const conflitos = typeof EVT_CONFLITOS !== "undefined" ? EVT_CONFLITOS : [];
    const cal = etp_alertasCalendario();
    const regrasAl = typeof REGRA_ALERTAS !== "undefined" ? REGRA_ALERTAS : [];
    if (primeiraVez) { etp_marcarVistas(); if (!conflitos.length && !cal.length && !regrasAl.length) return; novas.length = 0; }
    if (!novas.length && !conflitos.length && !cal.length && !regrasAl.length) return;

    novas.sort((a, b) => b.e.data - a.e.data);
    let dlg = document.getElementById("dialogoEtapas");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoEtapas";
        dlg.className = "a11y-dialogo dialogo-login etp-dialogo";
        dlg.setAttribute("aria-labelledby", "etpTitulo");
        document.body.appendChild(dlg);
    }
    const lista = (itens, max = 12) => `<ul>${itens.slice(0, max).map(t => `<li>${ch_esc(t)}</li>`).join("")}${itens.length > max ? `<li>… e mais ${itens.length - max}</li>` : ""}</ul>`;
    dlg.innerHTML = `
      <div class="a11y-cabeca">
        <h2 id="etpTitulo">Avisos para o DAPE</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button>
      </div>
      <div class="a11y-corpo">
        ${novas.length ? `<h3>Etapas atingidas desde o último acesso (${novas.length})</h3>${lista(novas.map(x => etp_textoEtapa(x.l, x.e)))}` : ""}
        ${conflitos.length ? `<h3>Aulas em horário de evento que não conta (${conflitos.length})</h3>
          <p>Retire a aula da planilha ou mude o evento para CONTA_AULA = SIM. Até lá, a aula não é contada.</p>${lista(conflitos.map(evt_textoConflito))}` : ""}
        ${regrasAl.length ? `<h3>Aulas em horários especiais (${regrasAl.length})</h3>
          <p>Pela planilha REGRAS, estes são horários especiais: só valem reposição, extra, recuperação ou exame lançadas pelo DAPE.</p>${lista(regrasAl.map(regra_textoAlerta))}` : ""}
        ${cal.length ? `<h3>Calendário</h3>${lista(cal)}` : ""}
        <div class="comp-acoes">
          <button type="button" class="btn-pdf" id="etpAbrir">Abrir o painel de etapas</button>
          <button type="button" class="btn-secundario" data-fechar>Fechar</button>
        </div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => { etp_marcarVistas(); dlg.close(); });
    dlg.querySelector("#etpAbrir").onclick = () => {
        etp_marcarVistas(); dlg.close();
        if (typeof abrirAba === "function") abrirAba("relatorios");
        const s = document.getElementById("selectTipoRelatorio");
        if (s) { s.value = "etapas"; window.inicializarRelatorio(); }
    };
    if (!dlg.open) dlg.showModal();
}

(function instalarEtapas() {
    const sel = document.getElementById("selectTipoRelatorio");
    if (sel && !sel.querySelector('option[value="etapas"]')) {
        sel.insertAdjacentHTML("beforeend", `<option value="etapas">Etapas (bimestres) e calendário (DAPE)</option>`);
    }
    const ajustar = () => {
        const o = document.querySelector('#selectTipoRelatorio option[value="etapas"]');
        const dape = typeof cob_ehDape === "function" && cob_ehDape();
        if (o) { o.hidden = !dape; o.disabled = !dape; }
    };
    document.addEventListener("focusin", ajustar, true);
    document.addEventListener("click", ajustar, true);
    ajustar();

    const orig = { inicializar: window.inicializarRelatorio, gerar: window.gerarRelatorio, exportar: window.exportarRelatorioAcademicoPDF };
    window.inicializarRelatorio = function () {
        const s = document.getElementById("selectTipoRelatorio");
        if (s.value !== "etapas") { orig.inicializar(); return; }
        s.value = ""; orig.inicializar(); s.value = "etapas";
        Relatorio.tipo = "etapas";
        document.getElementById("relatorioContainer").style.display = "block";
        document.getElementById("relatorioPlaceholder").style.display = "none";
        gerarTelaEtapas();
    };
    window.gerarRelatorio = function () {
        if (Relatorio.tipo === "etapas") { gerarTelaEtapas(); return; }
        orig.gerar();
    };
    window.exportarRelatorioAcademicoPDF = function () {
        if (Relatorio.tipo === "etapas") { exportarEtapasPDF(); return; }
        orig.exportar();
    };

    // aviso ao entrar: quando o perfil DAPE aparece e os dados já carregaram
    let espera = null;
    const tentar = () => {
        if (!document.body.classList.contains("perfil-dape")) return;
        clearTimeout(espera);
        espera = setTimeout(() => {
            if (window.__semAvisoEtapas) return;
            if (!Array.isArray(BASE_GERAL) || !BASE_GERAL.length) { espera = setTimeout(tentar, 1500); return; }
            etp_avisoAoEntrar().catch(e => console.warn("Aviso de etapas:", e));
        }, 1200);
    };
    new MutationObserver(tentar).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    tentar();
})();
