/* =====================================================
   informacoes.js — ABA "INFORMAÇÕES" (v23, pedido nº 87)

   Estrutura organizacional, contato e calendário acadêmico,
   lidos da planilha mestra (INSTITUICAO e DATAS).
   Campos novos aceitos na planilha INSTITUICAO:
     NOME_CURTO, COORDENACAO, CIDADE
   Períodos especiais na planilha DATAS (opcionais):
     RECUPERACAO_INICIO/FIM, EXAME_INICIO/FIM e, com mais de um,
     RECUPERACAO_1_INICIO…, EXAME_INTEGRADO_INICIO…, EXAME_SUPERIOR_1_INICIO…
===================================================== */

// v26 (itens AC e AG): sem valores-padrão de uma instituição nem períodos de 2026

const inf_esc = t => String(t ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inf_data = t => { const [d, m, a] = String(t || "").split("/").map(Number); return a ? new Date(a, m - 1, d) : null; };

function inf_ano() {
    return String(typeof anoSelecionado !== "undefined" && anoSelecionado ? anoSelecionado : new Date().getFullYear());
}

// semestres do calendário do ano escolhido (DATAS → CALENDARIO_LETIVO)
function inf_semestres(mod) {
    const cal = typeof CALENDARIO_LETIVO !== "undefined" ? CALENDARIO_LETIVO[mod] : null;
    return ((cal && cal.semestres) || []).filter(s => String(s.inicio || "").endsWith(inf_ano()));
}

function inf_periodosEspeciais() {
    const D = typeof DATAS_GERAIS !== "undefined" ? DATAS_GERAIS : {};
    const lista = [];
    Object.keys(D).forEach(k => {
        const m = k.match(/^(RECUPERACAO|EXAME)(?:_(.+))?_INICIO$/);
        if (!m) return;
        const fim = D[k.replace(/_INICIO$/, "_FIM")];
        if (!fim) return;
        const extra = (m[2] || "").replace(/_/g, " ").toLowerCase().replace(/\b(\d)\b/, "$1º").replace(/^./, c => c.toUpperCase());
        lista.push({ nome: `${m[1] === "EXAME" ? "Exames" : "Recuperação"}${extra ? " · " + extra : ""}`, ini: D[k], fim, tipo: m[1] === "EXAME" ? "ex" : "rec" });
    });
    return lista.sort((a, b) => inf_data(a.ini) - inf_data(b.ini));
}

// modalidade(s) de um evento pelas turmas alvo — v26 (item AE): qualquer modalidade
function inf_modalidadeEvento(ev) {
    const mods = typeof mod_chaves === "function" ? mod_chaves() : ["INTEGRADO", "SUPERIOR"];
    const turmas = k => ((typeof mod_dados === "function" ? mod_dados(k) : [])[0] || []).slice(2).filter(Boolean);
    const achadas = new Set();
    (ev.alvos || ["TODAS"]).forEach(a => {
        const k = normalizarTexto(a).replace(/[^A-Z0-9]/g, "");
        if (!k || k === "TODAS" || k === "TODOS" || k === "TODASASTURMAS") { mods.forEach(m => achadas.add(m)); return; }
        if (mods.includes(k)) { achadas.add(k); return; }
        const casa = t => { const tk = normalizarTexto(t).replace(/[^A-Z0-9]/g, ""); return tk === k || (/[A-Z]{4,}/.test(k) && tk.includes(k)); };
        mods.forEach(m => { if (turmas(m).some(casa)) achadas.add(m); });
    });
    const lista = (achadas.size ? [...achadas] : mods).map(m => typeof mod_info === "function" ? mod_info(m).rotulo : m);
    return lista.length > 1 ? lista.slice(0, -1).join(", ") + " e " + lista[lista.length - 1] : lista[0] || "";
}

// v23.3 (pedido nº 100): feriados e eventos do ANO INTEIRO, com a modalidade
function inf_feriadosEventosDoAno() {
    const ano = inf_ano();
    const fer = (typeof FERIADOS !== "undefined" ? FERIADOS : [])
        .map(d => ({ d, dt: inf_data(d), nome: (typeof DESCRICAO_FERIADO !== "undefined" && DESCRICAO_FERIADO[d]) || "Feriado",
            tipo: "Feriado", mod: "Integrado e Superior", detalhe: "" }))
        .filter(x => x.dt && String(x.dt.getFullYear()) === ano);
    const eve = (typeof EVENTOS_TURMAS !== "undefined" ? EVENTOS_TURMAS : [])
        .filter(ev => String(ev.ini.getFullYear()) === ano || String(ev.fim.getFullYear()) === ano)
        .map(ev => {
            const d = typeof evt_descricao === "function" ? evt_descricao(ev) : { hora: "", conta: "" };
            const alvo = ev.alvoTxt && !/^(TODAS|TODOS|INTEGRADO|SUPERIOR)$/i.test(normalizarTexto(ev.alvoTxt)) ? ev.alvoTxt : "";
            return {
                d: ev.iniTxt === ev.fimTxt ? ev.iniTxt : `${ev.iniTxt} a ${ev.fimTxt}`, dt: ev.ini, fim: ev.fim, nome: ev.nome,
                tipo: ev.informativo ? "Aviso" : "Evento", mod: inf_modalidadeEvento(ev),
                detalhe: [alvo, d.hora && d.hora !== "dia inteiro" ? d.hora : "", ev.informativo ? "" : d.conta].filter(Boolean).join(" · ")
            };
        });
    return [...fer, ...eve].sort((a, b) => a.dt - b.dt || a.tipo.localeCompare(b.tipo));
}

var INF_MES = { ano: "", mes: "" };
function inf_listaDoAnoHTML() {
    const itens = inf_feriadosEventosDoAno();
    if (!itens.length) return `<p class="inf-vazio">Nenhum feriado ou evento cadastrado para ${inf_esc(inf_ano())}.</p>`;
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    const porMes = {};
    itens.forEach(x => { (porMes[x.dt.getMonth()] = porMes[x.dt.getMonth()] || []).push(x); });
    const classeMod = m => m === "Integrado" ? "inf-m-int" : (m === "Superior" ? "inf-m-sup" : "inf-m-ambos");
    // nº 319: mostra só um mês (o atual; se não tiver nada, o próximo com feriado/evento) e
    // os outros pela lista "Mês" — ou "Todos os meses"
    const meses = Object.keys(porMes).map(Number).sort((a, b) => a - b);
    if (INF_MES.ano !== inf_ano() || (INF_MES.mes !== "TODOS" && !meses.includes(+INF_MES.mes))) {
        const atual = String(hoje.getFullYear()) === inf_ano() ? hoje.getMonth() : (String(hoje.getFullYear()) < inf_ano() ? -1 : 12);
        INF_MES.ano = inf_ano();
        INF_MES.mes = String(meses.find(m => m >= atual) ?? meses[meses.length - 1]);
    }
    const sel = `<label class="campo inf-mes-campo" for="infMes"><span class="campo-rotulo">Mês</span>
        <select id="infMes" onchange="INF_MES.mes = this.value; document.querySelector('.inf-meses').innerHTML = inf_listaDoAnoHTML(); document.getElementById('infMes')?.focus()">
          ${meses.map(m => `<option value="${m}"${String(m) === INF_MES.mes ? " selected" : ""}>${MESES[m]} (${porMes[m].length})</option>`).join("")}
          <option value="TODOS"${INF_MES.mes === "TODOS" ? " selected" : ""}>Todos os meses (${itens.length})</option>
        </select></label>`;
    const mostrar = INF_MES.mes === "TODOS" ? meses : [+INF_MES.mes];
    return sel + mostrar.map(m => `
        <div class="inf-mes">
          <h3>${MESES[m]}</h3>
          <ul class="inf-ano-lista">${porMes[m].map(x => {
              const passou = (x.fim || x.dt) < hoje;
              return `<li class="${passou ? "inf-passado" : ""}">
                <span class="inf-data">${inf_esc(x.d)}</span>
                <span class="inf-nome">${inf_esc(x.nome)}${x.detalhe ? `<small>${inf_esc(x.detalhe)}</small>` : ""}</span>
                <span class="inf-tags"><span class="inf-tag inf-t-${x.tipo.toLowerCase()}">${x.tipo}</span><span class="inf-tag ${classeMod(x.mod)}">${inf_esc(x.mod)}</span>${passou ? `<span class="sr-only"> (já passou)</span>` : ""}</span>
              </li>`; }).join("")}</ul>
        </div>`).join("");
}

function inf_bloco(rotulo, intervalo, classe) {
    return `<div class="inf-periodo ${classe}"><span>${inf_esc(rotulo)}</span><strong>${inf_esc(intervalo)}</strong></div>`;
}

function renderInformacoes() {
    const box = document.getElementById("informacoesConteudo");
    if (!box) return;
    const base = typeof INSTITUICAO !== "undefined" ? INSTITUICAO : {};
    const I = Object.assign({}, base);
    if (!I.NOME_CURTO) I.NOME_CURTO = String(I.NOME || "").toLowerCase().replace(/(^|\s)(\S)/g, (m, e, c) => e + c.toUpperCase())
        .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, m => m.toLowerCase());
    const campus = String(I.CAMPUS || "").replace(/^campus\s+/i, "");
    const int = inf_semestres("INTEGRADO"), sup = inf_semestres("SUPERIOR");
    const ano = inf_ano();

    const cal = [];
    if (int.length) cal.push(inf_bloco("Ensino integrado (anual)", `${int[0].inicio} até ${int[int.length - 1].fim}`, "inf-int"));
    sup.forEach((s, i) => cal.push(inf_bloco(`Superior · ${i + 1}º semestre`, `${s.inicio} até ${s.fim}`, i ? "inf-sup2" : "inf-sup1")));
    const especiais = inf_periodosEspeciais();
    const contaSab = mod => { const m = typeof sabadosOficiais === "function" ? sabadosOficiais(mod) : null; return m ? Object.keys(m).filter(d => d.endsWith(ano)).length : null; };
    const sabInt = contaSab("INTEGRADO"), sabSup = contaSab("SUPERIOR");
    const sabTxt = (n, nome) => n === null ? "" : `${nome}: ${n} sábado${n === 1 ? "" : "s"} letivo${n === 1 ? "" : "s"}`;
    const sab = sabInt === null && sabSup === null ? null : [sabTxt(sabInt, "Integrado"), sabTxt(sabSup, "Superior")].filter(Boolean).join(" · ");

    box.innerHTML = `
    <div class="inf-grade">
      <div class="inf-cartao">
        <h2 class="inf-titulo">Estrutura organizacional</h2>
        <dl class="inf-lista">
          <div><dt>Instituição</dt><dd>${inf_esc(I.NOME_CURTO)} - ${inf_esc(I.SIGLA)}</dd></div>
          <div><dt>Campus</dt><dd>${inf_esc(campus)}</dd></div>
          <div><dt>Departamento</dt><dd>${inf_esc(I.DEPARTAMENTO)} (${inf_esc(I.DEPARTAMENTO_SIGLA)})</dd></div>
          ${I.COORDENACAO ? `<div><dt>Coordenação</dt><dd>${inf_esc(I.COORDENACAO)}</dd></div>` : ""}
        </dl>
        <h2 class="inf-titulo">Contato e localização</h2>
        <dl class="inf-lista">
          <div><dt>Endereço</dt><dd>${inf_esc(I.ENDERECO)}${I.CIDADE ? `, ${inf_esc(I.CIDADE)}` : ""}</dd></div>
          <div><dt>Telefone</dt><dd><a href="tel:+55${String(I.TELEFONE || "").replace(/\D/g, "")}">${inf_esc(I.TELEFONE)}</a></dd></div>
          <div><dt>E-mail</dt><dd><a href="mailto:${inf_esc(I.EMAIL)}">${inf_esc(I.EMAIL)}</a></dd></div>
        </dl>
      </div>
      <div class="inf-cartao inf-calendario">
        <h2 class="inf-titulo-centro">Calendário acadêmico - ${inf_esc(ano)}</h2>
        ${cal.length ? cal.join("") : `<p class="inf-vazio">Calendário de ${inf_esc(ano)} ainda não cadastrado (planilha DATAS).</p>`}
        ${sab !== null ? `<p class="inf-nota">${inf_esc(sab)} cadastrados em ${inf_esc(ano)}.</p>` : ""}
      </div>
    </div>
    <div class="inf-grade inf-grade-ano">
      <div class="inf-cartao">
        <h2 class="inf-titulo">Recuperação e exames</h2>
        ${especiais.length ? especiais.map(p => inf_bloco(p.nome, `${p.ini} até ${p.fim}`, p.tipo === "ex" ? "inf-ex" : "inf-rec")).join("")
            : `<p class="inf-vazio">Sem datas cadastradas na planilha DATAS.</p>`}
      </div>
      <div class="inf-cartao inf-ano">
        <h2 class="inf-titulo">Feriados e eventos de ${inf_esc(ano)}</h2>
        <p class="inf-nota">Escolha o mês na lista (ou "Todos os meses"). Os que já passaram aparecem em cinza.</p>
        <div class="inf-meses">${inf_listaDoAnoHTML()}</div>
      </div>
    </div>`;
}

(function instalarInformacoes() {
    const sec = document.getElementById("informacoes");
    if (sec) new MutationObserver(() => { if (sec.classList.contains("active")) renderInformacoes(); })
        .observe(sec, { attributes: true, attributeFilter: ["class"] });
    // depois de carregar as planilhas (e ao trocar de ano), redesenha
    const origInit = window.init;
    if (typeof origInit === "function") {
        window.init = async function (...a) {
            const r = await origInit.apply(this, a);
            try { renderInformacoes(); } catch (e) { console.warn("Informações:", e); }
            return r;
        };
    }
    renderInformacoes();
})();
