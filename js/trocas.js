/* =====================================================
   trocas.js — TROCAS DE AULA ENTRE PROFESSORES (v23, pedido nº 86)

   Na aba Solicitações (área restrita):
   • TROCA        mesma turma: as duas aulas trocam de horário
   • SUBSTITUIÇÃO o colega dá a aula no seu horário; você fica devendo 1
   • DEVOLUÇÃO    o colega que te deve 1 aula dá a aula no seu horário

   Fluxo: o professor pede → o colega aceita ou recusa (o aceite basta)
   → o DAPE é comunicado e altera a planilha de horário → marca como
   "lançada". Enquanto o colega não responde, o pedido fica PISCANDO
   para quem pediu (e no selo da aba). Motivos de saúde e pessoais:
   a descrição só aparece ao DAPE.
===================================================== */

const TRC = {
    colegas: [], motivos: [], reservados: [], minhas: [], todas: [], saldos: [],
    filtroDape: "lancar", ultima: 0, conviteVistos: new Set(), selosBase: {}
};
const TRC_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const trc_esc = t => String(t ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const trc_$ = id => document.getElementById(id);
const trc_sessao = () => (typeof window.sessaoRestrita === "function" ? window.sessaoRestrita() : null);
const trc_api = (acao, dados) => window.apiAreaRestrita(acao, dados);
function trc_data(br) { const [d, m, a] = String(br || "").split("/").map(Number); return a ? new Date(a, m - 1, d) : null; }
function trc_min(h) { const m = String(h || "").match(/(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : 9999; }
function trc_hoje() { const h = new Date(); h.setHours(0, 0, 0, 0); return h; }

/* ---------- aulas do horário ---------- */
// v25: aula em horário especial (ou bloqueado na turma) não entra em troca
const trc_podeTrocar = a => typeof regra_horarioLivrePara !== "function" || regra_horarioLivrePara("troca", a.horario, a.modalidade, a.turma, a.data);
function trc_aulasDe(nome, diasAFrente = 120) {
    if (!nome || typeof INDEX_PROFESSOR === "undefined" || typeof traduzirProfessor !== "function") return [];
    const hoje = trc_hoje(), limite = new Date(hoje); limite.setDate(limite.getDate() + diasAFrente);
    return (INDEX_PROFESSOR[traduzirProfessor(nome)] || [])
        .filter(a => a.data && ehAulaValida(a.valor) && !(typeof isFeriado === "function" && isFeriado(a.data)))
        .filter(a => { const d = trc_data(a.data); return d && d >= hoje && d <= limite; })
        .map(a => ({ data: a.data, horario: a.horario, turma: a.turma, disciplina: obterDisciplinaRelatorio(a.valor) || a.disciplina, modalidade: a.modalidade }))
        .sort((x, y) => trc_data(x.data) - trc_data(y.data) || trc_min(x.horario) - trc_min(y.horario));
}
const trc_chave = a => `${a.data}|${a.horario}|${a.turma}`;
// aulas que já estão num pedido em andamento (aguardando ou aceito) não aparecem de novo
function trc_emAndamento() {
    const set = new Set();
    TRC.minhas.filter(t => t.situacao === "Aguardando aceite" || t.situacao === "Aceita").forEach(t => {
        set.add(trc_chave(t.aula));
        if (t.aulaColega) set.add(trc_chave(t.aulaColega));
    });
    return set;
}
function trc_rotuloAula(a) {
    const d = trc_data(a.data);
    return `${TRC_DIAS[d.getDay()]} ${a.data.slice(0, 5)} · ${String(a.horario).replace(/\s*-\s*/, "–")} · ${a.turma} · ${a.disciplina}`;
}
// professor tem aula naquele dia e horário (em qualquer turma)?
function trc_ocupado(nome, data, horario, ignorar = []) {
    return trc_aulasDe(nome, 400).find(a => a.data === data && trc_min(a.horario) === trc_min(horario) && !ignorar.includes(trc_chave(a)));
}

/* ---------- tela ---------- */
function trc_montar() {
    const sec = trc_$("solicitacoes");
    if (!sec || trc_$("trcArea")) return;
    sec.insertAdjacentHTML("beforeend", `
    <div class="trc-area" id="trcArea">
      <div class="pagina-topo">
        <h2 class="pagina-titulo trc-titulo">Trocas de aula com colegas</h2>
        <p class="pagina-descricao">Combine uma troca, substituição ou devolução de aula com um colega. O aceite do colega basta:
          depois disso o DAPE é comunicado e altera o horário.</p>
      </div>
      <div id="trcAvisos" class="trc-avisos" aria-live="polite"></div>
      <div class="week-container sol-grade">
        <form id="formTroca" class="controls-card sol-form" novalidate>
          <h3 class="sol-titulo">Novo pedido</h3>
          <fieldset class="campo campo-inteiro trc-tipos">
            <legend class="campo-rotulo">1. O que você precisa</legend>
            <label><input type="radio" name="trcTipo" value="TROCA" checked> <span><strong>Troca</strong> — na mesma turma, a sua aula e a do colega trocam de horário</span></label>
            <label><input type="radio" name="trcTipo" value="SUBSTITUICAO"> <span><strong>Substituição</strong> — o colega dá aula no seu horário; você fica devendo 1 aula a ele</span></label>
            <label><input type="radio" name="trcTipo" value="DEVOLUCAO"> <span><strong>Devolução</strong> — o colega que te deve 1 aula dá aula no seu horário</span></label>
          </fieldset>
          <label class="campo campo-inteiro" for="trcMinha"><span class="campo-rotulo">2. Sua aula</span>
            <select id="trcMinha"></select></label>
          <label class="campo campo-inteiro" for="trcColega"><span class="campo-rotulo">3. Colega</span>
            <select id="trcColega"></select>
            <span class="campo-ajuda" id="trcColegaAjuda"></span></label>
          <label class="campo campo-inteiro" for="trcAulaColega" id="campoTrcAulaColega"><span class="campo-rotulo">4. Aula do colega na mesma turma (vai para o seu horário)</span>
            <select id="trcAulaColega"></select></label>
          <label class="campo campo-inteiro" for="trcDiscColega" id="campoTrcDiscColega" hidden><span class="campo-rotulo">4. Disciplina que o colega vai ministrar no seu horário</span>
            <select id="trcDiscColega"></select></label>
          <label class="campo campo-inteiro" for="trcMotivo"><span class="campo-rotulo">5. Motivo</span>
            <select id="trcMotivo"></select></label>
          <label class="campo campo-inteiro" for="trcDescricao"><span class="campo-rotulo">Descrição do motivo</span>
            <textarea id="trcDescricao" class="campo-texto" rows="2" maxlength="500" aria-describedby="trcDescAjuda"></textarea>
            <span class="campo-ajuda" id="trcDescAjuda">Saúde e compromisso pessoal: a descrição só o DAPE vê. O colega vê apenas o motivo.</span></label>
          <div id="trcConferencia" class="campo-inteiro trc-conferencia" aria-live="polite"></div>
          <p id="trcErro" class="msg-erro campo-inteiro" role="alert" hidden></p>
          <button type="submit" id="trcEnviar" class="btn-pdf campo-inteiro">Enviar pedido ao colega</button>
        </form>
        <div class="sol-listas">
          <h3 class="sol-titulo">Meus pedidos e convites</h3>
          <ul id="trcLista" class="sol-lista" aria-live="polite"></ul>
          <div id="trcPainelDape" hidden>
            <h3 class="sol-titulo">Trocas para lançar no horário (DAPE)</h3>
            <div class="trc-dape-barra">
              <div class="agenda-alternar sol-filtro" role="group" aria-label="Quais trocas mostrar">
                <button type="button" data-trc-filtro="lancar" aria-pressed="true">A lançar</button>
                <button type="button" data-trc-filtro="todas" aria-pressed="false">Todas</button>
              </div>
              <label class="campo" for="trcMesPdf"><span class="campo-rotulo">Mês do relatório</span><select id="trcMesPdf"></select></label>
              <button type="button" class="btn-secundario" id="trcPdf">Relatório de trocas (PDF)</button>
            </div>
            <ul id="trcListaDape" class="sol-lista" aria-live="polite"></ul>
          </div>
        </div>
      </div>
    </div>`);

    const f = trc_$("formTroca");
    f.addEventListener("change", e => {
        if (e.target.name === "trcTipo") trc_preencherForm();
        else if (e.target.id === "trcMinha" || e.target.id === "trcColega") trc_preencherColega();
        else trc_conferir();
    });
    f.addEventListener("submit", trc_enviar);
    trc_$("trcLista").addEventListener("click", trc_cliqueLista);
    trc_$("trcListaDape").addEventListener("click", trc_cliqueLista);
    trc_$("trcAvisos").addEventListener("click", trc_cliqueLista);
    document.querySelectorAll("[data-trc-filtro]").forEach(b => b.addEventListener("click", () => {
        TRC.filtroDape = b.dataset.trcFiltro;
        document.querySelectorAll("[data-trc-filtro]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
        trc_desenharDape();
    }));
    trc_$("trcPdf").addEventListener("click", trc_pdf);
}

const trc_tipo = () => document.querySelector('input[name="trcTipo"]:checked')?.value || "TROCA";

function trc_preencherForm() {
    const s = trc_sessao();
    if (!s) return;
    const tipo = trc_tipo();
    const ocupadas = trc_emAndamento();
    const minhas = trc_aulasDe(s.nome).filter(a => !ocupadas.has(trc_chave(a)) && trc_podeTrocar(a));
    const sel = trc_$("trcMinha"), antes = sel.value;
    sel.innerHTML = minhas.length
        ? `<option value="">Escolha a sua aula</option>` + minhas.map(a => `<option value="${trc_esc(trc_chave(a))}">${trc_esc(trc_rotuloAula(a))}</option>`).join("")
        : `<option value="">Nenhuma aula sua nos próximos meses</option>`;
    if ([...sel.options].some(o => o.value === antes)) sel.value = antes;

    // colegas: na devolução, só quem te deve aula
    const cs = trc_$("trcColega"), antesC = cs.value;
    let colegas = TRC.colegas;
    if (tipo === "DEVOLUCAO") {
        const devem = TRC.saldos.filter(x => x.aReceber > 0).map(x => x.colega);
        colegas = colegas.filter(c => devem.includes(c));
    }
    cs.innerHTML = colegas.length
        ? `<option value="">Escolha o colega</option>` + colegas.map(c => `<option value="${trc_esc(c)}">${trc_esc(c)}</option>`).join("")
        : `<option value="">${tipo === "DEVOLUCAO" ? "Nenhum colega te deve aula" : "Nenhum colega com acesso ao sistema"}</option>`;
    if ([...cs.options].some(o => o.value === antesC)) cs.value = antesC;
    trc_$("trcColegaAjuda").textContent = tipo === "DEVOLUCAO"
        ? "Aparecem só os colegas que te devem aula por uma substituição." : "Aparecem os professores com acesso à área restrita.";

    const ms = trc_$("trcMotivo");
    if (!ms.options.length) ms.innerHTML = `<option value="">Escolha o motivo</option>` + TRC.motivos.map(m => `<option>${trc_esc(m)}</option>`).join("");

    trc_$("campoTrcAulaColega").hidden = tipo !== "TROCA";
    trc_$("campoTrcDiscColega").hidden = tipo === "TROCA";
    trc_preencherColega();
}

function trc_minhaEscolhida() {
    const s = trc_sessao(), v = trc_$("trcMinha").value;
    return v ? trc_aulasDe(s.nome).find(a => trc_chave(a) === v) || null : null;
}

function trc_preencherColega() {
    const minha = trc_minhaEscolhida(), colega = trc_$("trcColega").value;
    const ac = trc_$("trcAulaColega"), dc = trc_$("trcDiscColega");
    if (trc_tipo() === "TROCA") {
        const ocupadas = trc_emAndamento();
        const lista = minha && colega ? trc_aulasDe(colega).filter(a => normalizarTexto(a.turma) === normalizarTexto(minha.turma) && trc_chave(a) !== trc_chave(minha) && !ocupadas.has(trc_chave(a)) && trc_podeTrocar(a)) : [];
        ac.innerHTML = !minha || !colega ? `<option value="">Escolha a sua aula e o colega</option>`
            : lista.length ? `<option value="">Escolha a aula do colega</option>` + lista.map(a => `<option value="${trc_esc(trc_chave(a))}">${trc_esc(trc_rotuloAula(a))}</option>`).join("")
            : `<option value="">${trc_esc(colega)} não tem aula na turma ${trc_esc(minha.turma)} nos próximos meses</option>`;
    } else {
        const opcoes = [];
        if (minha) opcoes.push({ v: minha.disciplina, t: `${minha.disciplina} (sua disciplina: atividade deixada por você)` });
        if (minha && colega) {
            const dele = [...new Set(trc_aulasDe(colega, 400).filter(a => normalizarTexto(a.turma) === normalizarTexto(minha.turma)).map(a => a.disciplina))];
            dele.filter(d => d !== minha.disciplina).forEach(d => opcoes.unshift({ v: d, t: `${d} (disciplina do colega nesta turma)` }));
        }
        dc.innerHTML = opcoes.length ? opcoes.map(o => `<option value="${trc_esc(o.v)}">${trc_esc(o.t)}</option>`).join("") : `<option value="">Escolha a sua aula primeiro</option>`;
    }
    trc_conferir();
}

// conferências automáticas: horários livres, PRD/PGD
function trc_conferir() {
    const box = trc_$("trcConferencia");
    const s = trc_sessao(), minha = trc_minhaEscolhida(), colega = trc_$("trcColega").value;
    const avisos = [], bloqueios = [];
    if (minha && colega) {
        let dele = null;
        if (trc_tipo() === "TROCA" && trc_$("trcAulaColega").value) dele = trc_aulasDe(colega).find(a => trc_chave(a) === trc_$("trcAulaColega").value) || null;
        const ignorar = [trc_chave(minha), dele ? trc_chave(dele) : ""];
        const c1 = trc_ocupado(colega, minha.data, minha.horario, ignorar);
        if (c1) bloqueios.push(`${colega} já tem aula em ${minha.data}, ${minha.horario} (${c1.turma}).`);
        if (dele) {
            const c2 = trc_ocupado(s.nome, dele.data, dele.horario, ignorar);
            if (c2) bloqueios.push(`Você já tem aula em ${dele.data}, ${dele.horario} (${c2.turma}).`);
        }
        if (typeof pp_avisoPedido === "function") {
            const a1 = pp_avisoPedido(colega, [minha]);
            if (a1) avisos.push(`O seu horário cai em ${a1} de ${colega}.`);
            if (dele) { const a2 = pp_avisoPedido(s.nome, [dele]); if (a2) avisos.push(`O horário do colega cai no seu ${a2}.`); }
        }
        const d = trc_data(minha.data), falta = (d - trc_hoje()) / 864e5;
        if (falta < 1) avisos.push("A aula é hoje ou amanhã: combine também pessoalmente com o colega.");
    }
    box.innerHTML = [
        ...bloqueios.map(t => `<p class="trc-bloqueio">${trc_esc(t)}</p>`),
        ...avisos.map(t => `<p class="trc-alerta">${trc_esc(t)}</p>`),
        minha && colega && !bloqueios.length ? `<p class="trc-ok">Horários livres conferidos.</p>` : ""
    ].join("");
    trc_$("trcEnviar").disabled = bloqueios.length > 0;
    return !bloqueios.length;
}

async function trc_enviar(e) {
    e.preventDefault();
    const erro = trc_$("trcErro");
    const mostrar = t => { erro.textContent = t; erro.hidden = !t; if (t) erro.focus?.(); };
    mostrar("");
    const tipo = trc_tipo(), minha = trc_minhaEscolhida(), colega = trc_$("trcColega").value;
    if (!minha) return mostrar("Escolha a sua aula.");
    if (!colega) return mostrar("Escolha o colega.");
    let aulaColega = null;
    if (tipo === "TROCA") {
        aulaColega = trc_aulasDe(colega).find(a => trc_chave(a) === trc_$("trcAulaColega").value);
        if (!aulaColega) return mostrar("Escolha a aula do colega.");
    }
    const motivo = trc_$("trcMotivo").value;
    if (!motivo) return mostrar("Escolha o motivo.");
    if (!trc_conferir()) return mostrar("Corrija o conflito de horário antes de enviar.");
    const botao = trc_$("trcEnviar");
    botao.disabled = true;
    const r = await trc_api("trocaCriar", {
        tipo, colega, aula: minha, aulaColega,
        disciplinaColega: tipo === "TROCA" ? "" : trc_$("trcDiscColega").value,
        motivo, descricao: trc_$("trcDescricao").value
    });
    botao.disabled = false;
    if (!r || !r.ok) return mostrar((r && r.erro) || "Não foi possível enviar. Tente de novo.");
    trc_$("trcDescricao").value = "";
    trc_$("trcMinha").value = "";
    window.avisarLeitor?.(`Pedido enviado a ${colega}. Ele fica piscando até o colega responder.`);
    await trc_atualizar(true);
}

/* ---------- listas ---------- */
const TRC_CLASSE = { "Aguardando aceite": "pendente", "Aceita": "aprovada", "Recusada": "recusada", "Cancelada": "cancelada", "Vencida": "cancelada" };

function trc_cartao(t, modo) {
    const aguardando = t.situacao === "Aguardando aceite";
    const pisca = modo === "minhas" && t.souSolicitante && aguardando;
    const convite = modo === "minhas" && t.souColega && aguardando;
    const outro = t.souSolicitante ? t.colega : t.solicitante;
    let acoes = "";
    if (convite) acoes = `
        <label class="campo sol-resposta"><span class="campo-rotulo">Mensagem (opcional)</span>
          <input type="text" maxlength="300" data-trc-msg="${trc_esc(t.id)}"></label>
        <div class="sol-decisao">
          <button type="button" class="sol-btn sol-aprovar" data-trc-responder="sim" data-id="${trc_esc(t.id)}">Aceitar</button>
          <button type="button" class="sol-btn sol-recusar" data-trc-responder="nao" data-id="${trc_esc(t.id)}">Recusar</button>
        </div>`;
    if (pisca) acoes = `<button type="button" class="sol-btn" data-trc-cancelar="${trc_esc(t.id)}">Cancelar pedido</button>`;
    if (modo === "dape" && t.situacao === "Aceita") acoes = t.lancada
        ? `<button type="button" class="sol-btn" data-trc-lancar="nao" data-id="${trc_esc(t.id)}">Desfazer "lançada"</button>`
        : `<button type="button" class="sol-btn sol-aprovar" data-trc-lancar="sim" data-id="${trc_esc(t.id)}">Marcar como lançada no horário</button>`;

    const situacao = pisca ? `Aguardando o aceite de ${outro}` : (convite ? "Responda este pedido" : t.situacao);
    return `
      <li class="sol-cartao trc-cartao sol-${TRC_CLASSE[t.situacao] || "pendente"}${pisca ? " trc-pisca" : ""}${convite ? " trc-convite" : ""}">
        <div class="sol-topo">
          <span class="sol-situacao">${trc_esc(situacao)}</span>
          ${modo === "dape" && t.situacao === "Aceita" ? `<span class="trc-lancada${t.lancada ? " ok" : ""}">${t.lancada ? "Lançada" : "A lançar"}</span>` : ""}
          <span class="sol-id">${trc_esc(t.tipo)} · ${trc_esc(t.id)}</span>
        </div>
        <p class="sol-onde">${modo === "dape" ? `<strong>${trc_esc(t.solicitante)}</strong> ↔ <strong>${trc_esc(t.colega)}</strong>`
            : (t.souSolicitante ? `Você pediu a <strong>${trc_esc(t.colega)}</strong>` : `<strong>${trc_esc(t.solicitante)}</strong> pediu a você`)}</p>
        <ul class="trc-mudancas">${(t.mudancas || []).map(m => `<li><strong>${trc_esc(m.data)}</strong> · ${trc_esc(m.horario)} · ${trc_esc(m.turma)}:
            <span class="trc-antes">${trc_esc(m.antes)}</span> → <span class="trc-depois">${trc_esc(m.depois)}</span></li>`).join("")}</ul>
        <p class="sol-obs">Motivo: ${trc_esc(t.motivo)}${t.descricao ? ` — ${trc_esc(t.descricao)}` : (t.reservado ? " (descrição reservada ao DAPE)" : "")}</p>
        ${t.resposta ? `<p class="sol-resposta-texto">Mensagem de ${trc_esc(t.colega)}: ${trc_esc(t.resposta)}</p>` : ""}
        ${t.situacao === "Aceita" && modo === "minhas" ? `<p class="sol-decidida">${t.lancada ? `Lançada no horário pelo DAPE (${trc_esc(t.lancadaPor)})` : "Aceita. O DAPE vai lançar no horário."}</p>` : ""}
        ${modo === "dape" && t.lancada ? `<p class="sol-decidida">Lançada por ${trc_esc(t.lancadaPor)} em ${trc_esc(t.lancadaEm)}</p>` : ""}
        ${acoes}
      </li>`;
}

function trc_desenhar() {
    const lista = trc_$("trcLista");
    if (!lista) return;
    const ordem = t => (t.souColega && t.situacao === "Aguardando aceite") ? 0 : (t.situacao === "Aguardando aceite" ? 1 : 2);
    const minhas = [...TRC.minhas].sort((a, b) => ordem(a) - ordem(b));
    lista.innerHTML = minhas.length ? minhas.map(t => trc_cartao(t, "minhas")).join("") : `<li class="sol-vazio">Nenhuma troca de aula ainda.</li>`;

    const devo = TRC.saldos.filter(x => x.devo > 0), receber = TRC.saldos.filter(x => x.aReceber > 0);
    const convites = TRC.minhas.filter(t => t.souColega && t.situacao === "Aguardando aceite").length;
    const meus = TRC.minhas.filter(t => t.souSolicitante && t.situacao === "Aguardando aceite");
    trc_$("trcAvisos").innerHTML = [
        convites ? `<p class="trc-aviso-convite"><strong>${convites} pedido${convites > 1 ? "s" : ""} de colega aguardando a sua resposta.</strong> Veja em "Meus pedidos e convites".</p>` : "",
        ...meus.map(t => `<p class="trc-aviso-pisca">Aguardando o aceite de <strong>${trc_esc(t.colega)}</strong> (${trc_esc(t.tipo.toLowerCase())} de ${trc_esc(t.aula.data)}).</p>`),
        ...devo.map(x => `<p class="trc-saldo">Você deve <strong>${x.devo} aula${x.devo > 1 ? "s" : ""}</strong> a ${trc_esc(x.colega)}. Ele pode pedir a devolução quando precisar.</p>`),
        ...receber.map(x => `<p class="trc-saldo">${trc_esc(x.colega)} te deve <strong>${x.aReceber} aula${x.aReceber > 1 ? "s" : ""}</strong>. Para usar, faça um pedido de <strong>Devolução</strong>.</p>`)
    ].join("");
    trc_desenharDape();
}

function trc_desenharDape() {
    const s = trc_sessao(), painel = trc_$("trcPainelDape");
    if (!painel) return;
    const dape = s && s.perfil === "DAPE";
    painel.hidden = !dape;
    if (!dape) return;
    const lista = TRC.filtroDape === "lancar" ? TRC.todas.filter(t => t.situacao === "Aceita" && !t.lancada) : TRC.todas;
    trc_$("trcListaDape").innerHTML = lista.length ? lista.map(t => trc_cartao(t, "dape")).join("")
        : `<li class="sol-vazio">${TRC.filtroDape === "lancar" ? "Nenhuma troca aguardando lançamento no horário." : "Nenhuma troca registrada."}</li>`;
    // meses disponíveis para o relatório
    const ms = trc_$("trcMesPdf"), antes = ms.value;
    const meses = [...new Set(TRC.todas.map(t => (t.aula.data || "").slice(3)).filter(Boolean))]
        .sort((a, b) => { const [ma, aa] = a.split("/").map(Number), [mb, ab] = b.split("/").map(Number); return ab - aa || mb - ma; });
    ms.innerHTML = `<option value="">Todos</option>` + meses.map(m => `<option value="${m}">${m}</option>`).join("");
    if ([...ms.options].some(o => o.value === antes)) ms.value = antes;
}

async function trc_cliqueLista(e) {
    const resp = e.target.closest("[data-trc-responder]");
    if (resp) {
        const id = resp.dataset.id, aceitar = resp.dataset.trcResponder === "sim";
        if (!aceitar && !confirm("Recusar este pedido?")) return;
        resp.disabled = true;
        const msg = document.querySelector(`[data-trc-msg="${CSS.escape(id)}"]`)?.value || "";
        const r = await trc_api("trocaResponder", { id, aceitar, resposta: msg });
        window.avisarLeitor?.(r && r.ok ? (aceitar ? "Pedido aceito. O DAPE foi comunicado." : "Pedido recusado.") : ((r && r.erro) || "Erro."));
        if (!r || !r.ok) alert((r && r.erro) || "Não foi possível responder.");
        return trc_atualizar(true);
    }
    const canc = e.target.closest("[data-trc-cancelar]");
    if (canc) {
        if (!confirm("Cancelar este pedido?")) return;
        const r = await trc_api("trocaCancelar", { id: canc.dataset.trcCancelar });
        if (!r || !r.ok) alert((r && r.erro) || "Não foi possível cancelar.");
        return trc_atualizar(true);
    }
    const lanc = e.target.closest("[data-trc-lancar]");
    if (lanc) {
        lanc.disabled = true;
        const r = await trc_api("trocaLancar", { id: lanc.dataset.id, desfazer: lanc.dataset.trcLancar === "nao" });
        if (!r || !r.ok) alert((r && r.erro) || "Não foi possível marcar.");
        window.avisarLeitor?.("Troca atualizada.");
        return trc_atualizar(true);
    }
}

/* ---------- PDF do DAPE ---------- */
function trc_pdf() {
    const mes = trc_$("trcMesPdf").value;
    const lista = TRC.todas.filter(t => !mes || (t.aula.data || "").slice(3) === mes);
    if (!lista.length) { alert("Nenhuma troca neste período."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const titulo = "RELATÓRIO DE TROCAS DE AULA";
    const porProf = {};
    lista.filter(t => t.situacao === "Aceita").forEach(t => [t.solicitante, t.colega].forEach(p => { porProf[p] = (porProf[p] || 0) + 1; }));
    const linhasCab = [`${mes ? `Mês ${mes}` : "Todos os meses"} | ${lista.length} pedido(s), ${lista.filter(t => t.situacao === "Aceita").length} aceito(s)`];
    const cab = () => pdfCabecalho(pdf, titulo, linhasCab, { margem: 10 });
    const topo = cab();
    const estilo = {
        theme: "grid",
        styles: { fontSize: 7, cellPadding: 1.2, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela },
        margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior },
        didDrawPage: () => cab()
    };
    pdf.autoTable({
        ...estilo, startY: topo,
        head: [["Tipo", "Solicitante", "Colega", "O que muda no horário", "Motivo", "Situação", "No horário"]],
        body: lista.map(t => [t.tipo, t.solicitante, t.colega,
            (t.mudancas || []).map(m => `${m.data} ${m.horario} ${m.turma}: ${m.antes} → ${m.depois}`).join("\n"),
            t.motivo + (t.descricao ? ` — ${t.descricao}` : ""), t.situacao, t.situacao === "Aceita" ? (t.lancada ? "Lançada" : "A lançar") : "—"]),
        columnStyles: { 3: { cellWidth: 95 }, 4: { cellWidth: 45 } }
    });
    const prof = Object.entries(porProf).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"));
    if (prof.length) pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 6, tableWidth: 120,
        head: [["Professor", "Trocas aceitas"]], body: prof });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`TROCAS DE AULA${mes ? " " + mes.replace("/", "-") : ""}`);
}

/* ---------- dados e selos ---------- */
async function trc_atualizar(forcar) {
    const s = trc_sessao();
    if (!s || typeof window.apiAreaRestrita !== "function") return;
    if (!forcar && Date.now() - TRC.ultima < 30000) return;
    TRC.ultima = Date.now();
    if (!TRC.colegas.length) {
        const c = await trc_api("trocaColegas");
        if (c && c.ok) { TRC.colegas = c.colegas || []; TRC.motivos = c.motivos || []; TRC.reservados = c.reservados || []; }
    }
    const r = await trc_api("trocaListar");
    if (!r || !r.ok) return;
    TRC.minhas = r.minhas || []; TRC.saldos = r.saldos || []; TRC.todas = r.todas || [];

    // aviso de convite novo (fora da aba)
    const novos = TRC.minhas.filter(t => t.souColega && t.situacao === "Aguardando aceite" && !TRC.conviteVistos.has(t.id));
    novos.forEach(t => TRC.conviteVistos.add(t.id));
    const naAba = document.querySelector(".tab-content.active")?.id === "solicitacoes";
    if (novos.length && !naAba) trc_toast(`${novos[0].solicitante} pediu uma ${novos[0].tipo.toLowerCase()} de aula com você.`);

    trc_selos();
    if (trc_$("trcArea")) { if (naAba) trc_preencherForm(); trc_desenhar(); }
}

function trc_toast(texto) {
    let t = trc_$("toastTroca");
    if (!t) {
        t = document.createElement("div");
        t.id = "toastTroca"; t.className = "toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite");
        document.body.appendChild(t);
    }
    t.innerHTML = `<span>${trc_esc(texto)}</span><button type="button">Ver</button>`;
    t.querySelector("button").onclick = () => { t.hidden = true; window.abrirAba?.("solicitacoes", trc_$("aba-solicitacoes")); };
    t.hidden = false;
    clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, 9000);
}

function trc_selos() {
    const s = trc_sessao();
    const convites = TRC.minhas.filter(t => t.souColega && t.situacao === "Aguardando aceite").length;
    const meus = TRC.minhas.filter(t => t.souSolicitante && t.situacao === "Aguardando aceite").length;
    const lancar = s && s.perfil === "DAPE" ? TRC.todas.filter(t => t.situacao === "Aceita" && !t.lancada).length : 0;
    TRC.contagem = { convites, meus, lancar };
    const base = (TRC.selosBase.respostas || 0) + (TRC.selosBase.pendentes || 0);
    const total = base + convites + meus + lancar;
    const rotulo = [
        TRC.selosBase.respostas ? `${TRC.selosBase.respostas} resposta(s) nova(s)` : "",
        TRC.selosBase.pendentes ? `${TRC.selosBase.pendentes} pedido(s) aguardando` : "",
        convites ? `${convites} troca(s) aguardando a sua resposta` : "",
        meus ? `${meus} troca(s) aguardando o aceite do colega` : "",
        lancar ? `${lancar} troca(s) para lançar no horário` : ""
    ].filter(Boolean).join(", ");
    document.querySelectorAll("#aba-solicitacoes .selo, .nav-inferior [data-area] .selo").forEach(el => {
        el.hidden = !total;
        el.innerHTML = `${total > 99 ? "99+" : total}<span class="sr-only"> (${rotulo})</span>`;
        el.classList.toggle("selo-pisca", meus > 0 || convites > 0);
    });
}

(function instalarTrocas() {
    const iniciar = () => {
        trc_montar();
        // o selo soma as respostas/pedidos de aula vaga com as trocas
        window.atualizarSelosRestritos = function (dados = {}) {
            Object.keys(dados).forEach(k => { if (dados[k] !== undefined) TRC.selosBase[k] = dados[k]; });
            trc_selos();
        };
        // abre a aba Solicitações → atualiza
        const sec = trc_$("solicitacoes");
        if (sec) new MutationObserver(() => { if (sec.classList.contains("active")) trc_atualizar(true); })
            .observe(sec, { attributes: true, attributeFilter: ["class"] });
        // entra/sai da área restrita
        let logado = document.body.classList.contains("logado");
        new MutationObserver(() => {
            const agora = document.body.classList.contains("logado");
            if (agora === logado) return;
            logado = agora;
            if (agora) trc_atualizar(true);
            else { TRC.minhas = []; TRC.todas = []; TRC.saldos = []; TRC.colegas = []; trc_selos(); }
        }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
        // a cada 30 s, com a página visível
        setInterval(() => { if (!document.hidden && trc_sessao()) trc_atualizar(false); }, 10000);
        if (trc_sessao()) setTimeout(() => trc_atualizar(true), 1500);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();
})();
