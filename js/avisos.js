/* =====================================================
   avisos.js — v26 (item AA, pedidos nº 185–186)
   MURAL DE AVISOS DO DAPE

   • O DAPE cadastra avisos (Relatórios → "Mural de avisos (DAPE)"):
     título, texto, público, início e fim, Normal/Importante, link.
   • O site consulta ao abrir e a cada 5 minutos com a página aberta;
     avisos novos aparecem empilhados e ficam no sino (com contador).
   • O aparelho lembra o que já viu (sem login e sem dado pessoal).
   • Eventos da planilha EVENTOS viram aviso na véspera e no dia,
     filtrados pela turma do link/da aba Turmas ou pelo professor logado.
   • Professor logado pode marcar "Ciente" (o DAPE vê quantos).
   • Sem piscar (acessibilidade): Importante tem cor forte, ícone e
     é anunciado ao leitor de tela.
   ===================================================== */

// v27.7 (item AH): janela própria (centralizada, rolagem só dentro, Esc fecha, foco volta ao botão)
function saga_abrirJanela(dlg) {
    const volta = document.activeElement;
    if (!dlg.dataset.janela) {
        dlg.dataset.janela = "1";
        dlg.querySelectorAll("[data-fechar]").forEach(b => b.addEventListener("click", () => dlg.close()));
        dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    }
    dlg.addEventListener("close", () => { if (volta && document.contains(volta)) volta.focus(); }, { once: true });
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
}
window.saga_abrirJanela = saga_abrirJanela;


const AV = { lista: [], cientes: new Set(), locais: [], abertoEm: 0, painel: null };
const AV_VISTOS = "saga-avisos-vistos";
const av_esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const av_api = (a, d) => window.apiAreaRestrita ? window.apiAreaRestrita(a, d) : Promise.resolve({ ok: false });
const av_norm = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

function av_vistos() { try { return new Set(JSON.parse(localStorage.getItem(AV_VISTOS) || "[]")); } catch (e) { return new Set(); } }
function av_marcarVistos(ids) {
    try { const s = av_vistos(); ids.forEach(i => s.add(i)); localStorage.setItem(AV_VISTOS, JSON.stringify([...s].slice(-300))); } catch (e) { }
}
const av_sessao = () => (typeof window.sessaoRestrita === "function" && window.sessaoRestrita()) || null;

// contexto de quem está vendo: turmas e modalidades
function av_contexto() {
    const turmas = new Set(), mods = new Set();
    const link = new URLSearchParams(location.search).get("turma");
    if (link) turmas.add(av_norm(link));
    const t = document.getElementById("selectTurma")?.value;
    if (t) turmas.add(av_norm(t));
    const s = av_sessao();
    if (s && typeof INDEX_PROFESSOR !== "undefined" && typeof normalizarProfessor === "function") {
        const chave = Object.keys(INDEX_PROFESSOR).find(k => k === normalizarProfessor(s.nome)) ||
            (typeof traduzirProfessor === "function" ? traduzirProfessor(s.nome) : "");
        (INDEX_PROFESSOR[chave] || []).forEach(a => { turmas.add(av_norm(a.turma)); if (a.modalidade) mods.add(av_norm(a.modalidade)); });
    }
    turmas.forEach(x => { const m = typeof mod_daTurma === "function" ? mod_daTurma(x) : ""; if (m) mods.add(av_norm(m)); });
    const cursos = new Set([...turmas].map(x => typeof getCursoInfo === "function" ? av_norm(getCursoInfo(x).chave) : "").filter(Boolean));
    return { turmas, mods, cursos, logado: !!s, dape: typeof cob_ehDape === "function" && cob_ehDape() };
}

function av_paraMim(a, ctx) {
    const p = av_norm(a.publico || "TODOS");
    if (ctx.dape) return true;                                  // o DAPE vê tudo o que publicou
    if (p === "TODOS") return true;
    if (p === "ESTUDANTES") return !ctx.logado;
    if (p === "PROFESSORES") return ctx.logado;
    const [tipo, alvo] = [p.split(":")[0], p.split(":").slice(1).join(":")];
    if (tipo === "MOD") return ctx.mods.has(alvo);
    if (tipo === "CURSO") return ctx.cursos.has(alvo);
    if (tipo === "TURMA") return ctx.turmas.has(alvo);
    return false;
}

// eventos de hoje e de amanhã que tocam as turmas de quem está vendo
function av_eventos(ctx) {
    if (typeof EVENTOS_TURMAS === "undefined" || !EVENTOS_TURMAS.length) return [];
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const amanha = new Date(hoje); amanha.setDate(hoje.getDate() + 1);
    const fmt = d => d.toLocaleDateString("pt-BR");
    const out = [];
    EVENTOS_TURMAS.forEach(ev => {
        [[hoje, "Hoje"], [amanha, "Amanhã"]].forEach(([dia, quando]) => {
            if (!(ev.ini <= dia && ev.fim >= dia)) return;
            const alvos = (ev.alvos || []).map(av_norm);
            const todas = !alvos.length || alvos.some(x => /^TODA|^TODO/.test(x));
            const meu = todas || [...ctx.turmas].some(t => alvos.some(a => t === a || t.includes(a)));
            if (!meu) return;
            const d = typeof evt_descricao === "function" ? evt_descricao(ev) : { hora: "" };
            out.push({ id: `evt:${fmt(dia)}:${av_norm(ev.nome)}`, titulo: `${quando}: ${ev.nome}`,
                texto: [d.hora, d.turmas].filter(Boolean).join(" · "), prioridade: "Normal", evento: true });
        });
    });
    return out;
}

async function av_atualizar() {
    let r;
    const s = av_sessao();
    if (s) r = await av_api("avisosLogado", {});
    if (!r || !r.ok) r = await av_api("avisos", {});
    AV.lista = (r && r.ok && r.avisos) || [];
    AV.cientes = new Set((r && r.cientes) || []);
    av_mostrar();
}

function av_atuais() {
    const ctx = av_contexto();
    const vistos = new Set();
    return [...AV.locais, ...AV.lista.filter(a => av_paraMim(a, ctx)), ...av_eventos(ctx)].filter(a => !vistos.has(a.id) && vistos.add(a.id));
}

function av_mostrar() {
    const atuais = av_atuais();
    const vistos = av_vistos();
    const novos = atuais.filter(a => !vistos.has(a.id));
    const sino = document.getElementById("btnAvisos");
    if (sino) {
        sino.hidden = !atuais.length;
        const n = sino.querySelector(".selo");
        if (n) { n.textContent = novos.length || ""; n.hidden = !novos.length; }
        sino.setAttribute("aria-label", novos.length ? `Avisos: ${novos.length} novo(s)` : "Avisos");
    }
    const pilha = document.getElementById("avisosNovos");
    if (!pilha) return;
    pilha.innerHTML = novos.slice(0, 4).map(av_cartao).join("");
    const imp = novos.find(a => a.prioridade === "Importante");
    if (novos.length) window.avisarLeitor?.(`${imp ? "Aviso importante: " + imp.titulo : novos.length + " aviso(s) novo(s)"}`);
}

function av_cartao(a) {
    const imp = a.prioridade === "Importante";
    const s = av_sessao();
    const podeCiente = s && !a.evento && !a.local && !AV.cientes.has(a.id) && !(typeof cob_ehDape === "function" && cob_ehDape());
    return `<article class="aviso-cartao${imp ? " aviso-importante" : ""}${a.evento ? " aviso-evento" : ""}" data-aviso="${av_esc(a.id)}" ${imp ? 'role="alert"' : ""}>
      <div class="aviso-cabeca"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-${imp ? "info" : "horarios"}"/></svg>
        <h3 class="aviso-titulo">${imp ? '<span class="aviso-tag">Importante</span> ' : ""}${av_esc(a.titulo)}</h3>
        <button type="button" class="aviso-fechar" data-av="fechar" aria-label="Fechar o aviso ${av_esc(a.titulo)}"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      ${a.texto ? `<p class="aviso-texto">${av_esc(a.texto)}</p>` : ""}
      <div class="aviso-acoes">${a.link ? `<a href="${av_esc(a.link)}" target="_blank" rel="noopener">Abrir link</a>` : ""}
        ${podeCiente ? `<button type="button" class="btn-secundario" data-av="ciente">Ciente</button>` : ""}
        ${a.acao ? `<button type="button" class="btn-secundario" data-av="acao">${av_esc(a.acao.rotulo)}</button>` : ""}</div>
    </article>`;
}

function av_abrirPainel() {
    const d = document.getElementById("dialogoAvisos");
    if (!d) return;
    const atuais = av_atuais();
    d.querySelector(".avisos-lista").innerHTML = atuais.length ? atuais.map(av_cartao).join("") : `<p class="relatorio-placeholder">Nenhum aviso no momento.</p>`;
    av_marcarVistos(atuais.map(a => a.id));
    if (typeof d.showModal === "function") d.showModal();
    av_mostrar();
}

// avisos que outros módulos geram só neste aparelho (ex.: alertas do Caderno do DAPE)
function av_definirLocais(lista) { AV.locais = (lista || []).map(a => ({ ...a, local: true })); av_mostrar(); }

(function () {
    document.addEventListener("click", async e => {
        const b = e.target.closest("[data-av]");
        if (!b) return;
        const cartao = b.closest("[data-aviso]"), id = cartao?.dataset.aviso;
        if (b.dataset.av === "fechar") { av_marcarVistos([id]); cartao.remove(); av_mostrar(); }
        if (b.dataset.av === "ciente") {
            b.disabled = true;
            const r = await av_api("avisoCiente", { id });
            if (r && r.ok) { AV.cientes.add(id); b.replaceWith(Object.assign(document.createElement("span"), { className: "aviso-ok", textContent: "Ciente ✓" })); }
            else b.disabled = false;
        }
        if (b.dataset.av === "acao") { const a = av_atuais().find(x => x.id === id); a?.acao?.fazer(); av_marcarVistos([id]); cartao.remove(); av_mostrar(); }
    });
    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("btnAvisos")?.addEventListener("click", av_abrirPainel);
        document.querySelector("[data-avisos='fechar']")?.addEventListener("click", () => document.getElementById("dialogoAvisos")?.close());
    });
    // depois da carga dos dados (eventos, turmas) e a cada 5 minutos com a página visível
    const origInit = window.init;
    if (typeof origInit === "function") {
        window.init = async function (...a) { const r = await origInit.apply(this, a); setTimeout(() => av_atualizar().catch(() => { }), 300); return r; };
    }
    setInterval(() => { if (document.visibilityState === "visible") av_atualizar().catch(() => { }); }, 5 * 60 * 1000);
    // entrou ou saiu da área restrita: avisos de professores mudam
    new MutationObserver(() => av_atualizar().catch(() => { })).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();

/* ---------------- DAPE: gerenciar os avisos (Relatórios) ---------------- */
const AVD = { lista: [], editando: null };
async function gerarTelaAvisos() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O mural de avisos é exclusivo do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Buscando os avisos…</div>`;
    const r = await av_api("avisoListarTodos", {});
    if (!r || !r.ok) { box.innerHTML = `<p class="ch-aviso">${av_esc(r?.erro || "A área restrita não respondeu.")}</p>`; return; }
    AVD.lista = r.avisos || [];
    const pub = p => { const [t, a] = [String(p).split(":")[0], String(p).split(":").slice(1).join(":")];
        return { TODOS: "Todos", ESTUDANTES: "Estudantes", PROFESSORES: "Professores", MOD: `Modalidade ${a}`, CURSO: `Curso ${a}`, TURMA: `Turma ${a}` }[t] || p; };
    box.innerHTML = `
      <div class="avd-topo"><h2 class="ch-titulo">Mural de avisos</h2>
        <button type="button" class="btn-pdf" id="avdNovo">Novo aviso</button></div>
      <p class="rad-nota">Avisos ativos aparecem para o público escolhido entre a data de início e a de fim. Professores podem marcar "Ciente".</p>
      ${AVD.lista.length ? `<div class="table-responsive"><table class="avd-tabela"><thead><tr><th>Aviso</th><th>Público</th><th>Período</th><th>Prioridade</th><th>Ciente</th><th>Situação</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>
        ${AVD.lista.slice().reverse().map(a => `<tr><td><strong>${av_esc(a.titulo)}</strong><br><small>${av_esc(a.texto)}</small></td><td>${av_esc(pub(a.publico))}</td>
          <td>${av_esc([a.inicio, a.fim].filter(Boolean).join(" a ") || "sem prazo")}</td><td>${av_esc(a.prioridade)}</td><td>${a.ciente}</td>
          <td>${a.ativo ? "Ativo" : "Encerrado"}</td><td><button type="button" class="btn-secundario" data-avd="${av_esc(a.id)}">Editar</button></td></tr>`).join("")}
        </tbody></table></div>` : `<p class="relatorio-placeholder">Nenhum aviso cadastrado.</p>`}
      <dialog id="avdDialogo" class="saga-janela" aria-labelledby="avdTitulo"><form method="dialog" id="avdForm" class="avd-form">
        <div class="janela-topo"><h2 id="avdTitulo">Aviso</h2><button type="button" class="janela-fechar" data-fechar aria-label="Fechar"><span aria-hidden="true">×</span></button></div><div class="janela-corpo">
        <label class="campo">Título<input id="avdTit" maxlength="120" required></label>
        <label class="campo">Texto<textarea id="avdTex" maxlength="1500" rows="4"></textarea></label>
        <label class="campo">Público<select id="avdPub"></select></label>
        <div class="avd-linha"><label class="campo">Início<input type="date" id="avdIni"></label><label class="campo">Fim<input type="date" id="avdFim"></label></div>
        <div class="avd-linha"><label class="campo">Prioridade<select id="avdPri"><option>Normal</option><option>Importante</option></select></label>
          <label class="campo">Situação<select id="avdAtv"><option value="1">Ativo</option><option value="0">Encerrado</option></select></label></div>
        <label class="campo">Link (opcional, https://)<input id="avdLink" type="url" placeholder="https://"></label>
        <p class="ch-aviso" id="avdErro" role="alert" hidden></p>
        </div><div class="avd-botoes janela-rodape"><button type="button" class="btn-secundario" id="avdCancelar">Cancelar</button><button type="submit" class="btn-pdf" id="avdSalvar">Salvar aviso</button></div>
      </form></dialog>`;
    const opcoes = [["TODOS", "Todos"], ["ESTUDANTES", "Estudantes"], ["PROFESSORES", "Professores"],
        ...(typeof MODALIDADES !== "undefined" ? MODALIDADES.map(m => [`MOD:${m.chave}`, `Modalidade: ${m.rotulo}`]) : []),
        ...(typeof CURSOS_TAB !== "undefined" && CURSOS_TAB ? [...CURSOS_TAB.values()].map(c => [`CURSO:${av_norm(c.chave)}`, `Curso: ${c.chave}`]) : []),
        ...[...new Set((typeof BASE_GERAL !== "undefined" ? BASE_GERAL : []).map(a => a.turma))].sort().map(t => [`TURMA:${av_norm(t)}`, `Turma: ${t}`])];
    document.getElementById("avdPub").innerHTML = opcoes.map(([v, t]) => `<option value="${av_esc(v)}">${av_esc(t)}</option>`).join("");
    const dlg = document.getElementById("avdDialogo");
    const iso = br => { const m = String(br || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
    const br = iso => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
    const abrir = a => {
        AVD.editando = a ? a.id : null;
        document.getElementById("avdTit").value = a?.titulo || ""; document.getElementById("avdTex").value = a?.texto || "";
        document.getElementById("avdPub").value = a?.publico || "TODOS"; document.getElementById("avdIni").value = iso(a?.inicio);
        document.getElementById("avdFim").value = iso(a?.fim); document.getElementById("avdPri").value = a?.prioridade || "Normal";
        document.getElementById("avdAtv").value = a && !a.ativo ? "0" : "1"; document.getElementById("avdLink").value = a?.link || "";
        document.getElementById("avdErro").hidden = true; saga_abrirJanela(dlg); document.getElementById("avdTit").focus();
    };
    document.getElementById("avdNovo").onclick = () => abrir(null);
    box.querySelectorAll("[data-avd]").forEach(b => b.onclick = () => abrir(AVD.lista.find(a => a.id === b.dataset.avd)));
    document.getElementById("avdCancelar").onclick = () => dlg.close();
    document.getElementById("avdForm").onsubmit = async e => {
        e.preventDefault();
        const bt = document.getElementById("avdSalvar"); bt.disabled = true;
        const r = await av_api("avisoSalvar", { id: AVD.editando || "", titulo: document.getElementById("avdTit").value, texto: document.getElementById("avdTex").value,
            publico: document.getElementById("avdPub").value, inicio: br(document.getElementById("avdIni").value), fim: br(document.getElementById("avdFim").value),
            prioridade: document.getElementById("avdPri").value, ativo: document.getElementById("avdAtv").value === "1", link: document.getElementById("avdLink").value });
        bt.disabled = false;
        if (!r || !r.ok) { const er = document.getElementById("avdErro"); er.textContent = r?.erro || "Não foi possível salvar."; er.hidden = false; return; }
        dlg.close(); window.avisarLeitor?.("Aviso salvo."); gerarTelaAvisos(); av_atualizar().catch(() => { });
    };
}
function exportarAvisosPDF() {
    const box = document.getElementById("resumoCH");
    box?.insertAdjacentHTML("afterbegin", `<p class="ch-aviso" role="status">O mural de avisos não gera PDF: os avisos aparecem no próprio site.</p>`);
}
(function () { if (typeof dg_registrarTipo === "function") dg_registrarTipo("avisos", "Mural de avisos (DAPE)", gerarTelaAvisos, exportarAvisosPDF); })();
