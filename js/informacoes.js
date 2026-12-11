/* =====================================================
   informacoes.js — ABA "INFORMAÇÕES" (v23, pedido nº 87)

   Estrutura organizacional, contato e calendário acadêmico,
   lidos da planilha mestra (INSTITUICAO e DATAS); sem as
   planilhas, usa os valores-padrão do IFRO Cacoal.
   Campos novos aceitos na planilha INSTITUICAO:
     NOME_CURTO, COORDENACAO, CIDADE
   Períodos especiais na planilha DATAS (opcionais):
     RECUPERACAO_INICIO/FIM, EXAME_INICIO/FIM e, com mais de um,
     RECUPERACAO_1_INICIO…, EXAME_INTEGRADO_INICIO…, EXAME_SUPERIOR_1_INICIO…
===================================================== */

const INFO_PADRAO = {
    NOME_CURTO: "Instituto Federal de Rondônia",
    COORDENACAO: "Coordenação de Desenvolvimento de Ferramentas Pedagógicas",
    CIDADE: "Cacoal - RO"
};
// períodos especiais de 2026 (os que estavam fixos no dashboard)
const INFO_PERIODOS_2026 = [
    { nome: "Recuperação · Integrado (1º semestre)", ini: "22/06/2026", fim: "04/07/2026", tipo: "rec" },
    { nome: "Recuperação · Integrado (2º semestre)", ini: "30/11/2026", fim: "08/12/2026", tipo: "rec" },
    { nome: "Exames · Integrado", ini: "09/12/2026", fim: "11/12/2026", tipo: "ex" },
    { nome: "Exames · Superior (1º semestre)", ini: "29/06/2026", fim: "04/07/2026", tipo: "ex" },
    { nome: "Exames · Superior (2º semestre)", ini: "07/12/2026", fim: "11/12/2026", tipo: "ex" }
];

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
    if (!lista.length && inf_ano() === "2026") return INFO_PERIODOS_2026;
    return lista.sort((a, b) => inf_data(a.ini) - inf_data(b.ini));
}

function inf_proximosFeriados() {
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const fer = (typeof FERIADOS !== "undefined" ? FERIADOS : [])
        .map(d => ({ d, dt: inf_data(d), nome: (typeof DESCRICAO_FERIADO !== "undefined" && DESCRICAO_FERIADO[d]) || "Feriado" }))
        .filter(x => x.dt && x.dt >= hoje && String(x.dt.getFullYear()) === inf_ano());
    const eve = (typeof EVENTOS_TURMAS !== "undefined" ? EVENTOS_TURMAS : [])
        .filter(ev => ev.fim >= hoje && String(ev.ini.getFullYear()) === inf_ano())
        .map(ev => ({ d: ev.iniTxt === ev.fimTxt ? ev.iniTxt : `${ev.iniTxt} a ${ev.fimTxt}`, dt: ev.ini, nome: `${ev.nome}${ev.alvoTxt && ev.alvoTxt !== "TODAS" ? ` (${ev.alvoTxt})` : ""}`, evento: true }));
    return [...fer, ...eve].sort((a, b) => a.dt - b.dt).slice(0, 8);
}

function inf_bloco(rotulo, intervalo, classe) {
    return `<div class="inf-periodo ${classe}"><span>${inf_esc(rotulo)}</span><strong>${inf_esc(intervalo)}</strong></div>`;
}

function renderInformacoes() {
    const box = document.getElementById("informacoesConteudo");
    if (!box) return;
    const base = typeof INSTITUICAO !== "undefined" ? INSTITUICAO : {};
    // os padrões são do IFRO Cacoal: outra instituição usa só o que cadastrou
    const ehIfro = /RONDÔNIA|RONDONIA/i.test(base.NOME || "") && /CACOAL/i.test(base.CAMPUS || "");
    const I = Object.assign({}, ehIfro ? INFO_PADRAO : {}, base);
    if (!I.NOME_CURTO) I.NOME_CURTO = String(I.NOME || "").toLowerCase().replace(/(^|\s)(\S)/g, (m, e, c) => e + c.toUpperCase())
        .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, m => m.toLowerCase());
    const campus = String(I.CAMPUS || "").replace(/^campus\s+/i, "");
    const int = inf_semestres("INTEGRADO"), sup = inf_semestres("SUPERIOR");
    const ano = inf_ano();

    const cal = [];
    if (int.length) cal.push(inf_bloco("Ensino integrado (anual)", `${int[0].inicio} até ${int[int.length - 1].fim}`, "inf-int"));
    sup.forEach((s, i) => cal.push(inf_bloco(`Superior · ${i + 1}º semestre`, `${s.inicio} até ${s.fim}`, i ? "inf-sup2" : "inf-sup1")));
    const especiais = inf_periodosEspeciais();
    const proximos = inf_proximosFeriados();
    const sab = typeof SABADOS_OFICIAIS !== "undefined" && SABADOS_OFICIAIS
        ? Object.keys(SABADOS_OFICIAIS).filter(d => d.endsWith(ano)).length : null;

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
        ${sab !== null ? `<p class="inf-nota">${sab} sábado${sab === 1 ? "" : "s"} letivo${sab === 1 ? "" : "s"} cadastrado${sab === 1 ? "" : "s"} em ${inf_esc(ano)}.</p>` : ""}
      </div>
    </div>
    <div class="inf-grade">
      <div class="inf-cartao">
        <h2 class="inf-titulo">Recuperação e exames</h2>
        ${especiais.length ? especiais.map(p => inf_bloco(p.nome, `${p.ini} até ${p.fim}`, p.tipo === "ex" ? "inf-ex" : "inf-rec")).join("")
            : `<p class="inf-vazio">Sem datas cadastradas na planilha DATAS.</p>`}
      </div>
      <div class="inf-cartao">
        <h2 class="inf-titulo">Próximos feriados e eventos</h2>
        ${proximos.length ? `<ul class="inf-proximos">${proximos.map(x => `<li><strong>${inf_esc(x.d)}</strong> ${inf_esc(x.nome)}${x.evento ? ` <span class="inf-tag">evento</span>` : ""}</li>`).join("")}</ul>`
            : `<p class="inf-vazio">Nenhum feriado ou evento até o fim do ano.</p>`}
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
