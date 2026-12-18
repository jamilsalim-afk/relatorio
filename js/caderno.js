/* =====================================================
   caderno.js — v26 (item S, pedidos nº 160–161)
   CADERNO DO DAPE (só o DAPE vê e recebe; a coordenação não)

   • Anotações por professor/turma: falta, saúde, viagem, ocorrência…
   • Programações com período (férias, licença, capacitação) e
     situação Prevista / Confirmada / Não saiu / Cancelada.
   • Alerta 7 dias antes, com as aulas do professor no período
     (para ajustar o horário a tempo) e, no dia do início, a
     pergunta "saiu?" (Confirmada / Não saiu).
   • Os textos ficam só na planilha privada: não vão para PDF,
     e-mail, log nem para a coordenação.
   ===================================================== */

const CAD = { itens: [], filtro: "", editando: null };
const CAD_ASSUNTOS = ["Falta", "Saúde", "Viagem", "Ocorrência", "Férias", "Licença", "Capacitação", "Outro"];
const CAD_SITUACOES = ["Prevista", "Confirmada", "Não saiu", "Cancelada"];
const cad_esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cad_api = (a, d) => window.apiAreaRestrita ? window.apiAreaRestrita(a, d) : Promise.resolve({ ok: false, erro: "Área restrita indisponível." });
const cad_data = t => { const m = String(t || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
const cad_iso = br => { const m = String(br || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
const cad_br = iso => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const cad_hoje = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

// aulas do professor (e da turma, se houver) dentro do período
function cad_aulasAfetadas(item) {
    const ini = cad_data(item.inicio), fim = cad_data(item.fim) || ini;
    if (!ini || typeof INDEX_PROFESSOR === "undefined") return [];
    let lista = [];
    if (item.professor && typeof traduzirProfessor === "function") lista = INDEX_PROFESSOR[traduzirProfessor(item.professor)] || [];
    else if (item.turma && typeof INDEX_TURMA !== "undefined") lista = INDEX_TURMA[item.turma] || [];
    return lista.filter(a => { const d = cad_data(a.data); return d && d >= ini && d <= fim && (!item.turma || a.turma === item.turma) && (typeof ehAulaValida !== "function" || ehAulaValida(a.valor)); });
}

// alertas: programação Prevista/Confirmada que começa em até 7 dias; no dia, "saiu?"
function cad_alertas() {
    const hoje = cad_hoje(), limite = new Date(hoje); limite.setDate(hoje.getDate() + 7);
    return CAD.itens.filter(i => i.tipo === "PROGRAMACAO" && (i.situacao === "Prevista" || i.situacao === "Confirmada"))
        .map(i => ({ i, ini: cad_data(i.inicio) })).filter(x => x.ini && x.ini >= hoje && x.ini <= limite)
        .map(({ i, ini }) => ({ item: i, dias: Math.round((ini - hoje) / 864e5), aulas: cad_aulasAfetadas(i) }));
}

async function cad_carregar() {
    const r = await cad_api("cadernoListar", {});
    if (r && r.ok) CAD.itens = r.itens || [];
    return r;
}

// alertas do caderno entram no sino de avisos (só neste aparelho e só para o DAPE)
async function cad_avisarDape() {
    if (!(typeof cob_ehDape === "function" && cob_ehDape())) { if (typeof av_definirLocais === "function") av_definirLocais([]); return; }
    const r = await cad_carregar();
    if (!r || !r.ok || typeof av_definirLocais !== "function") return;
    av_definirLocais(cad_alertas().map(a => ({
        id: `cad:${a.item.id}:${a.dias === 0 ? "hoje" : "7d"}`,
        titulo: a.dias === 0 ? `Começa hoje: ${a.item.assunto || "programação"} — ${a.item.professor || a.item.turma}` : `Em ${a.dias} dia(s): ${a.item.assunto || "programação"} — ${a.item.professor || a.item.turma}`,
        texto: `${a.item.inicio}${a.item.fim && a.item.fim !== a.item.inicio ? " a " + a.item.fim : ""} · ${a.aulas.length} aula(s) no horário · situação: ${a.item.situacao}`,
        prioridade: "Importante",
        acao: { rotulo: "Abrir o caderno", fazer: cad_abrir }
    })));
}

function cad_abrir() {
    if (typeof abrirAba === "function") abrirAba("relatorios", document.getElementById("aba-relatorios"));
    const s = document.getElementById("selectTipoRelatorio");
    if (s) { s.value = "caderno"; if (typeof inicializarRelatorio === "function") inicializarRelatorio(); }
}

async function gerarTelaCaderno() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O caderno é exclusivo do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Abrindo o caderno…</div>`;
    const r = await cad_carregar();
    if (!r || !r.ok) { box.innerHTML = `<p class="ch-aviso">${cad_esc(r?.erro || "A área restrita não respondeu.")}</p>`; return; }
    cad_render(box);
}

function cad_render(box) {
    const alertas = cad_alertas();
    const f = CAD.filtro.toLowerCase();
    const itens = CAD.itens.filter(i => !f || [i.professor, i.turma, i.assunto, i.texto].join(" ").toLowerCase().includes(f))
        .sort((a, b) => (cad_data(b.inicio) || 0) - (cad_data(a.inicio) || 0));
    box.innerHTML = `
      <div class="avd-topo"><h2 class="ch-titulo">Caderno do DAPE</h2>
        <div class="avd-botoes"><button type="button" class="btn-secundario" data-cad="novo-ANOTACAO">Nova anotação</button>
        <button type="button" class="btn-pdf" data-cad="novo-PROGRAMACAO">Nova programação</button></div></div>
      <p class="rad-nota">Só o DAPE vê este caderno. Os textos não vão para PDF, e-mail nem para a coordenação.</p>
      ${alertas.length ? `<section class="cad-alertas" aria-labelledby="cadAlTit"><h3 id="cadAlTit">Começam nos próximos 7 dias</h3>
        ${alertas.map(a => `<div class="cad-alerta"><p><strong>${cad_esc(a.item.assunto || "Programação")}</strong> — ${cad_esc(a.item.professor || a.item.turma)}
          · ${a.dias === 0 ? "<strong>começa hoje</strong>" : `em ${a.dias} dia(s)`} (${cad_esc(a.item.inicio)}${a.item.fim !== a.item.inicio ? " a " + cad_esc(a.item.fim) : ""}) · situação: ${cad_esc(a.item.situacao)}</p>
          ${a.aulas.length ? `<details><summary>${a.aulas.length} aula(s) no horário nesse período</summary><ul>${a.aulas.slice(0, 40).map(x => `<li>${cad_esc(x.data)} · ${cad_esc(x.horario)} · ${cad_esc(x.turma)} · ${cad_esc(x.disciplina || "")}</li>`).join("")}</ul></details>` : `<p class="rad-nota">Nenhuma aula no horário nesse período.</p>`}
          ${a.dias === 0 && a.item.situacao === "Prevista" ? `<p>Saiu? <button type="button" class="btn-secundario" data-cad="sit-${cad_esc(a.item.id)}-Confirmada">Confirmada</button>
            <button type="button" class="btn-secundario" data-cad="sit-${cad_esc(a.item.id)}-Não saiu">Não saiu</button></p>` : ""}</div>`).join("")}</section>` : ""}
      <label class="campo cad-busca">Buscar<input type="search" id="cadBusca" value="${cad_esc(CAD.filtro)}" placeholder="Professor, turma, assunto ou texto"></label>
      ${itens.length ? `<div class="table-responsive"><table class="avd-tabela"><thead><tr><th>Data</th><th>Tipo</th><th>Professor / turma</th><th>Anotação</th><th>Situação</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>
        ${itens.map(i => `<tr><td>${cad_esc(i.inicio)}${i.fim && i.fim !== i.inicio ? "<br>a " + cad_esc(i.fim) : ""}</td>
          <td>${i.tipo === "PROGRAMACAO" ? "Programação" : "Anotação"}<br><small>${cad_esc(i.assunto)}</small></td>
          <td>${cad_esc(i.professor)}${i.turma ? `<br><small>${cad_esc(i.turma)}</small>` : ""}</td><td class="cad-texto">${cad_esc(i.texto)}</td>
          <td>${cad_esc(i.situacao || "—")}</td><td><button type="button" class="btn-secundario" data-cad="editar-${cad_esc(i.id)}">Editar</button></td></tr>`).join("")}
        </tbody></table></div>` : `<p class="relatorio-placeholder">${CAD.itens.length ? "Nada encontrado com essa busca." : "O caderno está vazio."}</p>`}
      <dialog id="cadDialogo" class="saga-janela" aria-labelledby="cadTitulo"><form id="cadForm" class="avd-form">
        <div class="janela-topo"><h2 id="cadTitulo">Caderno</h2><button type="button" class="janela-fechar" data-fechar aria-label="Fechar"><span aria-hidden="true">×</span></button></div><div class="janela-corpo">
        <div class="avd-linha"><label class="campo">Tipo<select id="cadTipo"><option value="ANOTACAO">Anotação</option><option value="PROGRAMACAO">Programação (com período)</option></select></label>
          <label class="campo">Assunto<input id="cadAss" list="cadAssuntos" maxlength="60"><datalist id="cadAssuntos">${CAD_ASSUNTOS.map(a => `<option value="${a}">`).join("")}</datalist></label></div>
        <label class="campo">Professor<select id="cadProf"><option value="">—</option>${cad_professores().map(n => `<option>${cad_esc(n)}</option>`).join("")}</select></label>
        <label class="campo">Turma (opcional)<select id="cadTurma"><option value="">—</option>${cad_turmas().map(t => `<option>${cad_esc(t)}</option>`).join("")}</select></label>
        <div class="avd-linha"><label class="campo">Início<input type="date" id="cadIni" required></label><label class="campo" id="cadFimCampo">Fim<input type="date" id="cadFim"></label>
          <label class="campo" id="cadSitCampo">Situação<select id="cadSit">${CAD_SITUACOES.map(s => `<option>${s}</option>`).join("")}</select></label></div>
        <label class="campo">Anotação<textarea id="cadTexto" rows="4" maxlength="2000" required></textarea></label>
        <p class="ch-aviso" id="cadErro" role="alert" hidden></p>
        </div><div class="avd-botoes janela-rodape"><button type="button" class="btn-secundario" id="cadExcluir" hidden>Excluir</button>
          <button type="button" class="btn-secundario" id="cadCancelar">Cancelar</button><button type="submit" class="btn-pdf" id="cadSalvar">Salvar</button></div>
      </form></dialog>`;
    const $ = id => document.getElementById(id);
    $("cadBusca").oninput = e => { CAD.filtro = e.target.value; const pos = e.target.selectionStart; cad_render(box); const b = $("cadBusca"); b.focus(); b.setSelectionRange(pos, pos); };
    const tipoMuda = () => { const prog = $("cadTipo").value === "PROGRAMACAO"; $("cadFimCampo").hidden = !prog; $("cadSitCampo").hidden = !prog; };
    $("cadTipo").onchange = tipoMuda;
    const abrir = (item, tipo) => {
        CAD.editando = item ? item.id : null;
        $("cadTipo").value = item?.tipo || tipo || "ANOTACAO"; $("cadAss").value = item?.assunto || "";
        $("cadProf").value = item?.professor || ""; $("cadTurma").value = item?.turma || "";
        $("cadIni").value = cad_iso(item?.inicio) || new Date().toISOString().slice(0, 10); $("cadFim").value = cad_iso(item?.fim);
        $("cadSit").value = item?.situacao || "Prevista"; $("cadTexto").value = item?.texto || "";
        $("cadExcluir").hidden = !item; $("cadErro").hidden = true; tipoMuda();
        saga_abrirJanela($("cadDialogo")); $("cadAss").focus();
    };
    box.querySelectorAll("[data-cad]").forEach(b => b.onclick = async () => {
        const v = b.dataset.cad;
        if (v.startsWith("novo-")) abrir(null, v.slice(5));
        else if (v.startsWith("editar-")) abrir(CAD.itens.find(i => i.id === v.slice(7)));
        else if (v.startsWith("sit-")) {
            const [, id, sit] = v.match(/^sit-([^-]+)-(.+)$/) || [];
            const it = CAD.itens.find(i => i.id === id); if (!it) return;
            b.disabled = true;
            const r = await cad_api("cadernoSalvar", { ...it, situacao: sit });
            if (r && r.ok) { window.avisarLeitor?.(`Situação: ${sit}.`); gerarTelaCaderno(); cad_avisarDape(); } else b.disabled = false;
        }
    });
    $("cadCancelar").onclick = () => $("cadDialogo").close();
    $("cadExcluir").onclick = async () => {
        if (!CAD.editando || !confirm("Excluir esta anotação do caderno? Não dá para desfazer.")) return;
        const r = await cad_api("cadernoExcluir", { id: CAD.editando });
        if (r && r.ok) { $("cadDialogo").close(); gerarTelaCaderno(); cad_avisarDape(); }
    };
    $("cadForm").onsubmit = async e => {
        e.preventDefault();
        const prog = $("cadTipo").value === "PROGRAMACAO";
        const dados = { id: CAD.editando || "", tipo: $("cadTipo").value, assunto: $("cadAss").value, professor: $("cadProf").value, turma: $("cadTurma").value,
            inicio: cad_br($("cadIni").value), fim: prog ? (cad_br($("cadFim").value) || cad_br($("cadIni").value)) : cad_br($("cadIni").value),
            situacao: prog ? $("cadSit").value : "", texto: $("cadTexto").value };
        if (prog && cad_data(dados.fim) < cad_data(dados.inicio)) { $("cadErro").textContent = "O fim não pode ser antes do início."; $("cadErro").hidden = false; return; }
        $("cadSalvar").disabled = true;
        const r = await cad_api("cadernoSalvar", dados);
        $("cadSalvar").disabled = false;
        if (!r || !r.ok) { $("cadErro").textContent = r?.erro || "Não foi possível salvar."; $("cadErro").hidden = false; return; }
        $("cadDialogo").close(); window.avisarLeitor?.("Anotação salva."); gerarTelaCaderno(); cad_avisarDape();
    };
}

function cad_professores() {
    return (typeof dadosProfessores !== "undefined" ? dadosProfessores.slice(1).map(l => String(l[0] || "").trim()).filter(Boolean) : []).sort((a, b) => a.localeCompare(b, "pt-BR"));
}
function cad_turmas() { return [...new Set((typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).map(a => a.turma))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR")); }

function exportarCadernoPDF() {
    document.getElementById("resumoCH")?.insertAdjacentHTML("afterbegin", `<p class="ch-aviso" role="status">O caderno não gera PDF: as anotações podem conter dados pessoais e ficam só aqui.</p>`);
}

(function () {
    if (typeof dg_registrarTipo === "function") dg_registrarTipo("caderno", "Caderno do DAPE (DAPE)", gerarTelaCaderno, exportarCadernoPDF);
    // ao entrar como DAPE (e depois de carregar a base), confere os alertas do caderno
    let antes = null;
    const conferir = () => { const dape = typeof cob_ehDape === "function" && cob_ehDape(); if (dape !== antes) { antes = dape; cad_avisarDape().catch(() => { }); } };
    new MutationObserver(conferir).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const origInit = window.init;
    if (typeof origInit === "function") window.init = async function (...a) { const r = await origInit.apply(this, a); antes = null; setTimeout(conferir, 500); return r; };
})();
