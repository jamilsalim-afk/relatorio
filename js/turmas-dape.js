/* =====================================================
   turmas-dape.js — PARTICULARIDADES E MATRIZ DAS TURMAS
   (v25, item Q: pedidos nº 149 a 152; só o DAPE edita)

   Relatórios → "Turmas: particularidades e matriz (DAPE)"
   Por período (2027/1, 2027/2…) e por turma:
   • identificação (nome no SAGA, código SUAP, curso, série, turno…)
   • matriz dias × horários (horários tirados da planilha de horário):
       livre · aula fixa · bloqueado (PPS, atendimento individual,
       reunião de servidores, horário especial, outro) · só com o DAPE
     com frequência (semanal, quinzenal, mensal) e vigência
   • características (sala, acessibilidade, espaços, aulas geminadas…)
   PPS, atendimento e reunião só BLOQUEIAM o horário: não são aula,
   não entram na CH, na RAD nem nos relatórios (nº 152).
   Horário bloqueado não aparece como vaga, não aceita pedido nem troca.
   Os eventos com data da turma continuam na planilha EVENTOS.
===================================================== */

const TUR = { periodo: null, turma: null, dados: null, salvos: {}, bloqueios: [], carregadoBloq: false, sujo: false };
const TUR_DIAS = ["SEG", "TER", "QUA", "QUI", "SEX"];
const TUR_DIAS_NOME = { SEG: "Segunda", TER: "Terça", QUA: "Quarta", QUI: "Quinta", SEX: "Sexta" };
const TUR_MOTIVOS = ["PPS (prática profissional supervisionada)", "Atendimento individual", "Reunião de servidores", "Horário especial", "Outro"];
const TUR_ESTADOS = { livre: "Livre", fixa: "Aula fixa", bloqueado: "Bloqueado", dape: "Só com o DAPE" };
const tur_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tur_limpo = t => String(t || "").replace(/\s*✓\s*$/, "").trim();   // v27.3 (nº 259): o "✓" da lista não é nome de turma
const tur_n = t => (typeof normalizarTexto === "function" ? normalizarTexto(tur_limpo(t)) : tur_limpo(t).toUpperCase()).trim();
const tur_data = br => { const m = String(br || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
const tur_min = h => { const m = String(h || "").match(/(\d{1,2})[:h](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const tur_mod = turma => typeof evt_modalidadeDaTurma === "function" ? evt_modalidadeDaTurma(turma) : "INTEGRADO";

/* ---------- período de uma data (pelo calendário letivo da modalidade) ---------- */
function tur_periodoDaData(data, mod) {
    const d = tur_data(data); if (!d) return null;
    const sem = (typeof CALENDARIO_LETIVO !== "undefined" && CALENDARIO_LETIVO[mod]?.semestres) || [];
    const ini2 = tur_data(sem[1]?.inicio);
    return `${d.getFullYear()}/${ini2 && d >= ini2 ? 2 : (ini2 ? 1 : (d.getMonth() < 7 ? 1 : 2))}`;
}

/* ---------- regra usada pelo site: o horário está bloqueado nesta turma? ---------- */
function tur_bloqueado(turma, data, horario, contexto) {
    if (!TUR.bloqueios.length || !data) return false;
    const d = tur_data(data); if (!d) return false;
    const dia = TUR_DIAS[d.getDay() - 1]; if (!dia) return false;
    const mod = tur_mod(turma), per = tur_periodoDaData(data, mod), nt = tur_n(turma);
    const ini = tur_min(horario);
    return TUR.bloqueios.some(b => {
        if (b.dia !== dia || tur_n(b.turma) !== nt) return false;
        if (b.periodo && b.periodo !== per) return false;
        if (tur_min(b.horario) !== ini) return false;
        const i = tur_data(b.inicio), f = tur_data(b.fim);
        if ((i && d < i) || (f && d > f)) return false;
        const ref = tur_data(b.ref);
        if (b.freq === "quinzenal" && ref) return Math.round((d - ref) / 864e5 / 7) % 2 === 0;
        if (b.freq === "mensal" && ref) return Math.ceil(d.getDate() / 7) === Math.ceil(ref.getDate() / 7);
        return true;
    });
}
async function tur_carregarBloqueios() {
    if (typeof window.apiAreaRestrita !== "function") return;
    try {
        const r = await window.apiAreaRestrita("turmaBloqueios");
        if (r && r.ok) { TUR.bloqueios = r.bloqueios || []; TUR.carregadoBloq = true; }
    } catch (e) { /* sem área restrita configurada: nada bloqueado */ }
}

/* ---------- horários da matriz: os da planilha da modalidade ---------- */
function tur_horarios(mod) {
    const dados = typeof mod_dados === "function" ? mod_dados(mod) : (mod === "SUPERIOR" ? dadosSuperior : dadosIntegrado);
    const vistos = new Map();
    (dados || []).slice(1).forEach(r => {
        const h = String(r[1] || "").trim().replace(/\s*-\s*/, " - ");
        if (/^\d{1,2}:\d{2} - \d{1,2}:\d{2}$/.test(h) && !vistos.has(h)) vistos.set(h, tur_min(h));
    });
    return [...vistos.keys()].sort((a, b) => vistos.get(a) - vistos.get(b));
}
function tur_periodos() {
    const anos = [...new Set((typeof CONFIG_COMPLETA !== "undefined" ? CONFIG_COMPLETA : []).map(l => String(l[1]).trim()))].sort();
    const lista = [];
    anos.forEach(a => lista.push(`${a}/1`, `${a}/2`));
    return lista.length ? lista : [`${new Date().getFullYear()}/1`, `${new Date().getFullYear()}/2`];
}
function tur_turmas() {
    const t = [...(typeof turmasIntegrado !== "undefined" ? turmasIntegrado : []), ...(typeof turmasSuperior !== "undefined" ? turmasSuperior : [])];
    return [...new Set(t.filter(Boolean))];
}
function tur_vazio(turma) {
    return { identificacao: { suap: "", curso: "", serie: "", turno: "", vigencia: "" }, caracteristicas: {}, celulas: {} };
}

/* ---------- tela ---------- */
async function gerarTelaTurmasDape() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">As particularidades das turmas são exclusivas do DAPE.</p>`; return; }
    const pers = tur_periodos();
    if (!TUR.periodo) {
        const hoje = new Date();
        const atual = `${hoje.getFullYear()}/${hoje.getMonth() < 7 ? 1 : 2}`;
        TUR.periodo = pers.includes(atual) ? atual : pers[pers.length - 1];
    }
    const turmas = tur_turmas();
    if (!TUR.turma || !turmas.includes(TUR.turma)) TUR.turma = turmas[0] || "";
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Abrindo as turmas de ${tur_esc(TUR.periodo)}…</div>`;
    const r = await window.apiAreaRestrita?.("turmaListar", { periodo: TUR.periodo });
    if (!r || !r.ok) { box.innerHTML = `<p class="ch-aviso">${tur_esc(r?.erro || "A área restrita não respondeu.")}</p>`; return; }
    TUR.salvos = {};
    (r.turmas || []).forEach(t => { TUR.salvos[tur_n(t.turma)] = t; });
    tur_abrirTurma(TUR.turma);
}

function tur_abrirTurma(turma) {
    turma = tur_limpo(turma);
    TUR.turma = turma;
    const salvo = TUR.salvos[tur_n(turma)];
    TUR.dados = salvo ? JSON.parse(JSON.stringify(salvo.dados || {})) : tur_vazio(turma);
    TUR.dados.identificacao = TUR.dados.identificacao || {};
    TUR.dados.caracteristicas = TUR.dados.caracteristicas || {};
    TUR.dados.celulas = TUR.dados.celulas || {};
    TUR.sujo = false;
    tur_render(salvo);
}

function tur_render(salvo) {
    const box = document.getElementById("resumoCH");
    const { turma, periodo, dados } = TUR;
    const mod = tur_mod(turma);
    const hs = tur_horarios(mod);
    const id = dados.identificacao, ca = dados.caracteristicas;
    const campo = (nome, rot, valor, extra = "") => `<label class="campo" for="tur_${nome}"><span class="campo-rotulo">${rot}</span><input id="tur_${nome}" data-id="${nome}" value="${tur_esc(valor || "")}" ${extra}></label>`;
    const carac = (nome, rot, valor, tipo = "text") => tipo === "area"
        ? `<label class="campo tur-largo" for="tur_c_${nome}"><span class="campo-rotulo">${rot}</span><textarea id="tur_c_${nome}" data-car="${nome}" rows="2">${tur_esc(valor || "")}</textarea></label>`
        : `<label class="campo" for="tur_c_${nome}"><span class="campo-rotulo">${rot}</span><input id="tur_c_${nome}" data-car="${nome}" value="${tur_esc(valor || "")}"></label>`;
    const sim = (nome, rot) => `<label class="campo" for="tur_c_${nome}"><span class="campo-rotulo">${rot}</span>
        <select id="tur_c_${nome}" data-car="${nome}">${["", "Sim", "Não"].map(o => `<option${(ca[nome] || "") === o ? " selected" : ""}>${o}</option>`).join("")}</select></label>`;
    const especial = h => typeof regra_horarioEspecial === "function" && regra_horarioEspecial(h, mod);
    const celula = (dia, h) => {
        const c = dados.celulas[`${dia}|${h}`] || { estado: "livre" };
        const rot = c.estado === "bloqueado" ? (c.motivo || "Bloqueado").replace(/ \(.*\)$/, "") : c.estado === "fixa" ? (c.texto || "Aula fixa") : c.estado === "dape" ? "Só com o DAPE" : (especial(h) ? "Especial (REGRAS)" : "Livre");
        const freq = c.estado === "bloqueado" && c.freq && c.freq !== "semanal" ? ` · ${c.freq}` : "";
        return `<td><button type="button" class="tur-cel tur-${c.estado}${c.estado === "livre" && especial(h) ? " tur-especial" : ""}" data-cel="${dia}|${h}"
            aria-label="${TUR_DIAS_NOME[dia]}, ${h}: ${tur_esc(rot + freq)}. Alterar">${tur_esc(rot)}${freq ? `<small>${tur_esc(freq)}</small>` : ""}</button></td>`;
    };
    const compromissos = Object.entries(dados.celulas).filter(([, c]) => c.estado === "bloqueado" || c.estado === "dape")
        .sort(([a], [b]) => TUR_DIAS.indexOf(a.split("|")[0]) - TUR_DIAS.indexOf(b.split("|")[0]) || tur_min(a.split("|")[1]) - tur_min(b.split("|")[1]))
        .map(([k, c]) => { const [dia, h] = k.split("|"); return `<li><strong>${tur_esc(c.estado === "dape" ? "Só com o DAPE" : c.motivo || "Bloqueado")}</strong> — ${TUR_DIAS_NOME[dia]}, ${tur_esc(h)} (${tur_esc(c.freq || "semanal")}${c.inicio || c.fim ? `, ${tur_esc(c.inicio || "…")} a ${tur_esc(c.fim || "…")}` : ""})${c.obs ? ` · ${tur_esc(c.obs)}` : ""}</li>`; });
    box.innerHTML = `
      <div class="rad-titulo"><strong>Particularidades e matriz da turma</strong> — ${tur_esc(periodo)}</div>
      <div class="dg-topo">
        <label class="campo" for="turPeriodo"><span class="campo-rotulo">Período</span>
          <select id="turPeriodo">${tur_periodos().map(p => `<option${p === periodo ? " selected" : ""}>${p}</option>`).join("")}</select></label>
        <label class="campo" for="turTurma"><span class="campo-rotulo">Turma</span>
          <select id="turTurma">${tur_turmas().map(t => `<option value="${tur_esc(t)}"${t === turma ? " selected" : ""}${TUR.salvos[tur_n(t)] ? ' data-salva="1"' : ""}>${tur_esc(t)}${TUR.salvos[tur_n(t)] ? " ✓" : ""}</option>`).join("")}</select></label>
        <button type="button" class="btn-pdf" id="turSalvar">Salvar turma</button>
        <button type="button" class="btn-secundario" id="turCopiar">Copiar bloqueios e turno para outras turmas</button>
      </div>
      <p class="rad-nota" id="turStatus" role="status">${salvo ? `Salva em ${tur_esc(salvo.atualizadoEm)} por ${tur_esc(salvo.por)}.` : "Ainda não cadastrada neste período."} Modalidade: ${mod === "SUPERIOR" ? "Superior" : "Integrado"}.</p>

      <h3 class="etp-sub">Identificação</h3>
      <div class="tur-grade-campos">
        ${campo("suap", "Código no SUAP", id.suap)}${campo("curso", "Curso", id.curso)}${campo("serie", "Série / período", id.serie)}
        ${campo("turno", "Turno", id.turno)}${campo("vigencia", "Vigência (ex.: 2027/1 a 2027/2)", id.vigencia)}
      </div>

      <h3 class="etp-sub">Matriz da semana</h3>
      <p class="rad-nota">Toque numa célula para marcar: livre, aula fixa, bloqueado (PPS, atendimento individual, reunião de servidores…) ou só com o DAPE. Bloqueado não é aula: não entra na carga horária nem nos relatórios. Horário bloqueado não aparece como vaga e não aceita pedido nem troca.</p>
      ${hs.length ? `<div class="table-responsive" tabindex="0" aria-label="Matriz da turma ${tur_esc(turma)}">
      <table class="tur-matriz"><thead><tr><th scope="col">Horário</th>${TUR_DIAS.map(d => `<th scope="col">${TUR_DIAS_NOME[d]}</th>`).join("")}</tr></thead>
      <tbody>${hs.map(h => `<tr><th scope="row">${tur_esc(h)}</th>${TUR_DIAS.map(d => celula(d, h)).join("")}</tr>`).join("")}</tbody></table></div>`
      : `<p class="ch-aviso">A planilha de horário desta modalidade ainda não tem horários (coluna B).</p>`}
      ${compromissos.length ? `<h3 class="etp-sub">Compromissos fixos</h3><ul class="tur-comp">${compromissos.join("")}</ul>` : ""}

      <h3 class="etp-sub">Características</h3>
      <div class="tur-grade-campos">
        ${carac("sala", "Sala fixa", ca.sala)}${sim("acessivel", "Precisa de sala acessível")}
        ${carac("espacos", "Laboratórios e espaços", ca.espacos)}${carac("maxDia", "Máximo de aulas por dia", ca.maxDia)}
        ${carac("geminadas", "Disciplinas com aulas geminadas ou em bloco", ca.geminadas, "area")}
        ${sim("sabados", "Tem sábados letivos")}${carac("estagio", "Estágio ou TCC no período", ca.estagio)}
        ${carac("obs", "Observações", ca.obs, "area")}
      </div>
      <p class="rad-nota">Eventos com data desta turma (visita técnica, palestra…) continuam na planilha EVENTOS.</p>`;
    const $ = s => box.querySelector(s);
    $("#turPeriodo").onchange = e => { if (tur_confirmarSaida()) { TUR.periodo = e.target.value; gerarTelaTurmasDape(); } else e.target.value = TUR.periodo; };
    $("#turTurma").onchange = e => { if (tur_confirmarSaida()) tur_abrirTurma(e.target.value); else e.target.value = TUR.turma; };
    box.querySelectorAll("[data-id]").forEach(i => i.oninput = () => { dados.identificacao[i.dataset.id] = i.value.trim(); TUR.sujo = true; });
    box.querySelectorAll("[data-car]").forEach(i => (i.tagName === "SELECT" ? i : i).addEventListener(i.tagName === "SELECT" ? "change" : "input", () => { dados.caracteristicas[i.dataset.car] = i.value.trim(); TUR.sujo = true; }));
    box.querySelectorAll("[data-cel]").forEach(b => b.onclick = () => tur_editarCelula(b.dataset.cel, b));
    $("#turSalvar").onclick = tur_salvar;
    $("#turCopiar").onclick = tur_dialogoCopiar;
    window.verificarRolagemTabelas?.();
}

function tur_confirmarSaida() { return !TUR.sujo || confirm("Há alterações não salvas nesta turma. Sair sem salvar?"); }

/* ---------- edição de uma célula ---------- */
function tur_editarCelula(chave, botao) {
    const [dia, h] = chave.split("|");
    const c = Object.assign({ estado: "livre", freq: "semanal" }, TUR.dados.celulas[chave] || {});
    let dlg = document.getElementById("dialogoTurCel");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoTurCel"; dlg.className = "a11y-dialogo dialogo-login";
        dlg.setAttribute("aria-labelledby", "turCelTitulo");
        document.body.appendChild(dlg);
        dlg.addEventListener("close", () => dlg.__volta?.focus());
    }
    dlg.__volta = botao;
    const motivoAtual = TUR_MOTIVOS.includes(c.motivo) ? c.motivo : (c.motivo ? "Outro" : TUR_MOTIVOS[0]);
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="turCelTitulo">${TUR_DIAS_NOME[dia]}, ${tur_esc(h)}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <fieldset class="tur-estados"><legend>Este horário da turma ${tur_esc(TUR.turma)}</legend>
          ${Object.entries(TUR_ESTADOS).map(([k, v]) => `<label class="dg-passo"><input type="radio" name="turEstado" value="${k}"${c.estado === k ? " checked" : ""}> <span>${v}</span></label>`).join("")}
        </fieldset>
        <div data-se="fixa"><label class="campo" for="turTexto"><span class="campo-rotulo">Disciplina - Professor</span><input id="turTexto" value="${tur_esc(c.texto || "")}" placeholder="Ex.: Matemática - Ana"></label></div>
        <div data-se="bloqueado">
          <label class="campo" for="turMotivo"><span class="campo-rotulo">Motivo</span>
            <select id="turMotivo">${TUR_MOTIVOS.map(m => `<option${m === motivoAtual ? " selected" : ""}>${m}</option>`).join("")}</select></label>
          <label class="campo" for="turOutro" data-se2="Outro"><span class="campo-rotulo">Qual?</span><input id="turOutro" value="${tur_esc(TUR_MOTIVOS.includes(c.motivo) ? "" : c.motivo || "")}"></label>
        </div>
        <div data-se="bloqueado dape">
          <label class="campo" for="turFreq"><span class="campo-rotulo">Frequência</span>
            <select id="turFreq">${["semanal", "quinzenal", "mensal"].map(f => `<option${c.freq === f ? " selected" : ""}>${f}</option>`).join("")}</select></label>
          <label class="campo" for="turRef" data-se3="1"><span class="campo-rotulo">Primeira data (dd/mm/aaaa)</span><input id="turRef" inputmode="numeric" value="${tur_esc(c.ref || "")}"></label>
          <div class="tur-grade-campos">
            <label class="campo" for="turIni"><span class="campo-rotulo">Vale de (opcional)</span><input id="turIni" inputmode="numeric" placeholder="dd/mm/aaaa" value="${tur_esc(c.inicio || "")}"></label>
            <label class="campo" for="turFim"><span class="campo-rotulo">até (opcional)</span><input id="turFim" inputmode="numeric" placeholder="dd/mm/aaaa" value="${tur_esc(c.fim || "")}"></label>
          </div>
          <label class="campo" for="turObs"><span class="campo-rotulo">Observação</span><input id="turObs" value="${tur_esc(c.obs || "")}"></label>
          <label class="dg-passo"><input type="checkbox" id="turDiaTodo"> <span>Aplicar a todos os horários de ${TUR_DIAS_NOME[dia].toLowerCase()} neste turno</span></label>
        </div>
        <fieldset class="tur-repetir"><legend>Repetir esta alteração em outras turmas (salva na hora)</legend>
          <label class="dg-passo"><input type="radio" name="turRep" value="" checked> <span>Só nesta turma</span></label>
          <label class="dg-passo"><input type="radio" name="turRep" value="curso"> <span>Todas as turmas do mesmo curso</span></label>
          <label class="dg-passo"><input type="radio" name="turRep" value="mod"> <span>Todas as turmas da mesma modalidade</span></label>
        </fieldset>
        <p class="ch-aviso" id="turErro" role="alert" hidden></p>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Cancelar</button><button type="button" class="btn-pdf" id="turOk">Aplicar</button></div>
      </div>`;
    const $ = s => dlg.querySelector(s);
    const mostrar = () => {
        const e = dlg.querySelector("[name=turEstado]:checked")?.value || "livre";
        dlg.querySelectorAll("[data-se]").forEach(x => x.hidden = !x.dataset.se.split(" ").includes(e));
        $("[data-se2]").hidden = $("#turMotivo").value !== "Outro";
        $("[data-se3]").hidden = $("#turFreq").value === "semanal";
    };
    dlg.querySelectorAll("[name=turEstado]").forEach(r => r.onchange = mostrar);
    $("#turMotivo").onchange = mostrar; $("#turFreq").onchange = mostrar;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    $("#turOk").onclick = () => {
        const estado = dlg.querySelector("[name=turEstado]:checked")?.value || "livre";
        const dataOk = t => !t || /^\d{2}\/\d{2}\/\d{4}$/.test(t);
        const novo = { estado };
        if (estado === "fixa") novo.texto = $("#turTexto").value.trim();
        if (estado === "bloqueado") novo.motivo = $("#turMotivo").value === "Outro" ? ($("#turOutro").value.trim() || "Outro") : $("#turMotivo").value;
        if (estado === "bloqueado" || estado === "dape") {
            Object.assign(novo, { freq: $("#turFreq").value, ref: $("#turRef").value.trim(), inicio: $("#turIni").value.trim(), fim: $("#turFim").value.trim(), obs: $("#turObs").value.trim() });
            if (![novo.ref, novo.inicio, novo.fim].every(dataOk) || (novo.freq !== "semanal" && !novo.ref)) {
                const er = $("#turErro"); er.hidden = false; er.textContent = novo.freq !== "semanal" && !novo.ref ? "Informe a primeira data, para o SAGA saber em quais semanas vale." : "Use datas no formato dd/mm/aaaa."; return;
            }
        }
        const alvos = [chave];
        if ((estado === "bloqueado" || estado === "dape") && $("#turDiaTodo").checked) {
            const turno = typeof regra_turno === "function" ? regra_turno(h) : null;
            tur_horarios(tur_mod(TUR.turma)).filter(x => !turno || regra_turno(x) === turno).forEach(x => alvos.push(`${dia}|${x}`));
        }
        [...new Set(alvos)].forEach(k => { if (estado === "livre") delete TUR.dados.celulas[k]; else TUR.dados.celulas[k] = { ...novo }; });
        TUR.sujo = true;
        const rep = dlg.querySelector("[name=turRep]:checked")?.value || "";
        dlg.close();
        if (rep) { tur_repetir([...new Set(alvos)], estado, novo, rep); return; }
        tur_render(TUR.salvos[tur_n(TUR.turma)]);
        document.querySelector(`[data-cel="${CSS.escape(chave)}"]`)?.focus();
        const st = document.getElementById("turStatus"); if (st) st.textContent = "Alterações ainda não salvas.";
    };
    mostrar();
    dlg.showModal();
}

// v27 (nº 256): a mesma alteração de horário em várias turmas, salvando cada uma (inclusive liberar)
async function tur_repetir(chaves, estado, novo, escopo) {
    const origem = TUR.turma, mod = tur_mod(origem);
    const curso = typeof cur_daTurma === "function" ? cur_daTurma(origem)?.chave : null;
    const alvos = tur_turmas().filter(t => t !== origem && (escopo === "mod" ? tur_mod(t) === mod : (curso ? cur_daTurma(t)?.chave === curso : tur_mod(t) === mod)));
    const st = document.getElementById("turStatus");
    if (!confirm(`Aplicar também em ${alvos.length} turma(s) e salvar todas agora (inclusive ${origem})?\n\n${alvos.join(", ")}`)) { tur_render(TUR.salvos[tur_n(origem)]); return; }
    await tur_salvar();
    const falhas = [];
    for (const t of alvos) {
        if (st) st.textContent = `Salvando ${t}…`;
        const salvo = TUR.salvos[tur_n(t)];
        const dados = salvo ? JSON.parse(JSON.stringify(salvo.dados || {})) : tur_vazio(t);
        dados.celulas = dados.celulas || {};
        // horários da turma de destino com o mesmo início (as planilhas podem ter textos diferentes)
        const hs = tur_horarios(tur_mod(t));
        chaves.forEach(k => {
            const [dia, h] = k.split("|"); const ini = tur_min(h);
            const hd = hs.find(x => tur_min(x) === ini) || h;
            const kk = `${dia}|${hd}`;
            if (estado === "livre") delete dados.celulas[kk]; else dados.celulas[kk] = { ...novo };
        });
        const r = await window.apiAreaRestrita?.("turmaSalvar", { periodo: TUR.periodo, turma: t, dados });
        if (r && r.ok) TUR.salvos[tur_n(t)] = { turma: t, dados, atualizadoEm: new Date().toLocaleString("pt-BR"), por: window.sessaoRestrita?.()?.nome || "DAPE" };
        else falhas.push(t);
    }
    tur_carregarBloqueios();
    tur_render(TUR.salvos[tur_n(origem)]);
    const msg = falhas.length ? `Aplicado em ${alvos.length - falhas.length + 1} turma(s). Falhou: ${falhas.join(", ")}.` : `Aplicado e salvo em ${alvos.length + 1} turma(s).`;
    const st2 = document.getElementById("turStatus"); if (st2) st2.textContent = msg;
    window.avisarLeitor?.(msg);
}

async function tur_salvar() {
    const st = document.getElementById("turStatus"), bt = document.getElementById("turSalvar");
    bt.disabled = true; st.textContent = "Salvando…";
    const r = await window.apiAreaRestrita?.("turmaSalvar", { periodo: TUR.periodo, turma: TUR.turma, dados: TUR.dados });
    bt.disabled = false;
    if (!r || !r.ok) { st.textContent = r?.erro || "Não foi possível salvar."; return; }
    TUR.sujo = false;
    TUR.salvos[tur_n(TUR.turma)] = { turma: TUR.turma, dados: JSON.parse(JSON.stringify(TUR.dados)), atualizadoEm: new Date().toLocaleString("pt-BR"), por: window.sessaoRestrita?.()?.nome || "DAPE" };
    st.textContent = `Turma ${TUR.turma} salva.`;
    window.avisarLeitor?.(st.textContent);
    tur_carregarBloqueios();
}

/* ---------- v27 (item AP): copiar bloqueios e turno desta turma para outras ----------
   Ex.: quarta à tarde bloqueada em todas as turmas do Integrado de uma vez.
   Só as células "Bloqueado" e "Só com o DAPE" são copiadas (aulas fixas não);
   nas turmas de destino essas células são substituídas e o resto fica como estava. */
function tur_dialogoCopiar() {
    if (TUR.sujo && !confirm("Esta turma tem alterações não salvas. Copiar mesmo assim (copia o que está na tela)?")) return;
    const origem = TUR.turma, mod = tur_mod(origem);
    const alvos = tur_turmas().filter(t => t !== origem);
    let dlg = document.getElementById("dialogoTurCopiar");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "dialogoTurCopiar"; dlg.className = "a11y-dialogo dialogo-login"; dlg.setAttribute("aria-labelledby", "turCopTitulo"); document.body.appendChild(dlg); }
    const bloq = Object.entries(TUR.dados.celulas || {}).filter(([, c]) => c.estado === "bloqueado" || c.estado === "dape");
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="turCopTitulo">Copiar de ${tur_esc(origem)}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <p class="rad-nota">${bloq.length} horário(s) bloqueado(s)${TUR.dados.identificacao?.turno ? ` e o turno "${tur_esc(TUR.dados.identificacao.turno)}"` : ""} serão copiados para as turmas marcadas (${tur_esc(TUR.periodo)}). Aulas fixas não são copiadas.</p>
        <label class="dg-passo"><input type="checkbox" id="turCopTurno" checked> <span>Copiar também o turno</span></label>
        <p><button type="button" class="btn-secundario" id="turCopMesma">Marcar as da mesma modalidade</button> <button type="button" class="btn-secundario" id="turCopNenhuma">Desmarcar todas</button></p>
        <fieldset class="tur-cop-lista"><legend>Turmas de destino</legend>${alvos.map((t, i) => `<label class="dg-passo"><input type="checkbox" data-alvo="${tur_esc(t)}" id="turCop${i}"> <span>${tur_esc(t)}</span></label>`).join("")}</fieldset>
        <p class="ch-aviso" id="turCopErro" role="alert" hidden></p>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Cancelar</button><button type="button" class="btn-pdf" id="turCopOk">Copiar e salvar</button></div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    dlg.querySelector("#turCopMesma").onclick = () => dlg.querySelectorAll("[data-alvo]").forEach(c => { c.checked = tur_mod(c.dataset.alvo) === mod; });
    dlg.querySelector("#turCopNenhuma").onclick = () => dlg.querySelectorAll("[data-alvo]").forEach(c => { c.checked = false; });
    dlg.querySelector("#turCopOk").onclick = async () => {
        const escolhidas = [...dlg.querySelectorAll("[data-alvo]:checked")].map(c => c.dataset.alvo);
        const er = dlg.querySelector("#turCopErro");
        if (!escolhidas.length) { er.hidden = false; er.textContent = "Marque pelo menos uma turma."; return; }
        if (!confirm(`Copiar para ${escolhidas.length} turma(s)? Os horários bloqueados de lá serão substituídos pelos desta turma.`)) return;
        const bt = dlg.querySelector("#turCopOk"); bt.disabled = true;
        const turno = dlg.querySelector("#turCopTurno").checked ? (TUR.dados.identificacao?.turno || "") : null;
        const falhas = [];
        for (const t of escolhidas) {
            bt.textContent = `Salvando ${t}…`;
            const salvo = TUR.salvos[tur_n(t)];
            const dados = salvo ? JSON.parse(JSON.stringify(salvo.dados || {})) : tur_vazio(t);
            dados.celulas = Object.fromEntries(Object.entries(dados.celulas || {}).filter(([, c]) => c.estado !== "bloqueado" && c.estado !== "dape"));
            bloq.forEach(([k, c]) => { dados.celulas[k] = JSON.parse(JSON.stringify(c)); });
            dados.identificacao = dados.identificacao || {};
            if (turno !== null && turno) dados.identificacao.turno = turno;
            const r = await window.apiAreaRestrita?.("turmaSalvar", { periodo: TUR.periodo, turma: t, dados });
            if (r && r.ok) TUR.salvos[tur_n(t)] = { turma: t, dados, atualizadoEm: new Date().toLocaleString("pt-BR"), por: window.sessaoRestrita?.()?.nome || "DAPE" };
            else falhas.push(t);
        }
        bt.disabled = false; bt.textContent = "Copiar e salvar";
        dlg.close();
        const msg = falhas.length ? `Copiado para ${escolhidas.length - falhas.length} turma(s). Falhou: ${falhas.join(", ")}.` : `Copiado para ${escolhidas.length} turma(s).`;
        const st = document.getElementById("turStatus"); if (st) st.textContent = msg;
        window.avisarLeitor?.(msg);
        tur_carregarBloqueios();
        tur_render(TUR.salvos[tur_n(TUR.turma)]);
    };
    dlg.showModal();
}

function exportarTurmaPDF() {
    const { turma, periodo, dados } = TUR;
    if (!turma || !dados) { alert("Abra uma turma antes de baixar o PDF."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, `TURMA ${turma} — ${periodo}`, ["Particularidades e matriz da semana"], { margem: 10 });
    const topo = cab();
    const estilo = { theme: "grid", styles: { fontSize: 7.5, cellPadding: 1.4, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle", halign: "center" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab() };
    const id = dados.identificacao || {}, ca = dados.caracteristicas || {};
    pdf.autoTable({ ...estilo, startY: topo, head: [["Código SUAP", "Curso", "Série / período", "Turno", "Vigência"]], body: [[id.suap || "—", id.curso || "—", id.serie || "—", id.turno || "—", id.vigencia || "—"]] });
    const hs = tur_horarios(tur_mod(turma));
    const rot = c => !c ? "" : c.estado === "fixa" ? (c.texto || "Aula fixa") : c.estado === "dape" ? "Só com o DAPE" : `${c.motivo || "Bloqueado"}${c.freq && c.freq !== "semanal" ? ` (${c.freq})` : ""}`;
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 4, head: [["Horário", ...TUR_DIAS.map(d => TUR_DIAS_NOME[d])]],
        body: hs.map(h => [h, ...TUR_DIAS.map(d => rot(dados.celulas[`${d}|${h}`]))]),
        didParseCell: x => { if (x.section === "body" && x.column.index > 0) { const c = dados.celulas[`${TUR_DIAS[x.column.index - 1]}|${hs[x.row.index]}`]; if (c?.estado === "bloqueado" || c?.estado === "dape") x.cell.styles.fillColor = [253, 236, 234]; else if (c?.estado === "fixa") x.cell.styles.fillColor = [232, 243, 236]; } } });
    const linhasCar = [["Sala fixa", ca.sala], ["Sala acessível", ca.acessivel], ["Laboratórios e espaços", ca.espacos], ["Máximo de aulas por dia", ca.maxDia],
        ["Aulas geminadas ou em bloco", ca.geminadas], ["Sábados letivos", ca.sabados], ["Estágio ou TCC", ca.estagio], ["Observações", ca.obs]].filter(x => x[1]);
    if (linhasCar.length) pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 4, head: [["Característica", "Informação"]], body: linhasCar,
        columnStyles: { 0: { halign: "left", cellWidth: 70, fontStyle: "bold" }, 1: { halign: "left" } } });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`TURMA ${turma} - ${periodo.replace("/", "-")}`);
}

(function instalarTurmasDape() {
    if (typeof dg_registrarTipo === "function") dg_registrarTipo("turmasDape", "Turmas: particularidades e matriz (DAPE)", gerarTelaTurmasDape, exportarTurmaPDF);
    // bloqueios públicos: lidos uma vez depois que o site abre (sem login)
    const iniciar = () => setTimeout(() => tur_carregarBloqueios().then(() => {
        if (TUR.bloqueios.length && typeof renderizarTabela === "function" && document.getElementById("apenasVagas")?.checked) renderizarTabela();
    }), 1500);
    if (document.readyState === "complete") iniciar(); else window.addEventListener("load", iniciar);
})();
