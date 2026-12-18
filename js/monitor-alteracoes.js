/* =====================================================
   monitor-alteracoes.js — AVISO AUTOMÁTICO DE ALTERAÇÕES

   Com a página aberta, a cada 1 minuto baixa as planilhas
   em segundo plano e compara com o que está na tela.
   Se algo mudou, mostra um aviso com:
     • Ver o que mudou  → lista (dia · horário · turma: antes → depois)
     • Atualizar agora  → aplica sem recarregar a página,
                          mantendo aba, professor, turma e semana
     • Depois           → esconde até surgir uma NOVA alteração

   Não muda a tela sozinho. Pausa quando a aba do navegador
   está em segundo plano e verifica ao voltar.

   Também faz o botão "Atualizar" do cabeçalho manter as
   seleções (antes, professor/turma/semana voltavam ao padrão).

   Carregar ANTES do ui.js no index.html.
===================================================== */

(function () {

    // item J (pedido do autor, 10/12/2026): 30 s para a planilha da
    // modalidade aberta, 1 min para as demais; se o Google recusar,
    // volta tudo para 1 min por 10 min. Com planilhas privadas (item G),
    // a cada 30 s só pergunta ao script "mudou?" (número da versão).
    const INTERVALO_RAPIDO = 30 * 1000;
    const INTERVALO_LENTO = 60 * 1000;
    const PAUSA_APOS_RECUSA = 10 * 60 * 1000;
    // v27.7: planilhas de apoio (calendário, designação, matriz…) mudam pouco: a cada 10 min
    const INTERVALO_APOIO = 10 * 60 * 1000;
    const INTERVALO_MS = INTERVALO_RAPIDO;
    const ultimaPorUrl = {};
    let lentoAte = 0;
    let ultimaVersao = null;
    const MAX_ITENS_LISTA = 300;

    // texto bruto de cada CSV carregado pelo sistema (por URL)
    const textosCarregados = {};
    // impressões digitais dos dados que estão na tela
    let base = null;            // { url: { hash, texto, chave } }
    let ultimaVerificacao = 0;
    let verificando = false;
    let ultimoAvisado = "";     // assinatura das mudanças já avisadas
    let mudancasPendentes = null;

    // -----------------------------------------------------
    // Utilidades
    // -----------------------------------------------------
    function hash(texto) {
        // FNV-1a 32 bits: rápido e suficiente para detectar mudança
        let h = 0x811c9dc5;
        for (let i = 0; i < texto.length; i++) {
            h ^= texto.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(16) + ":" + texto.length;
    }

    function ehCSVPlanilha(url) {
        return typeof url === "string" &&
            url.includes("docs.google.com/spreadsheets") &&
            url.includes("format=csv");
    }

    function urlDe(chave) {
        const s = (typeof SHEETS !== "undefined") ? SHEETS[chave] : null;
        if (!s || !s.id) return null;
        return `https://docs.google.com/spreadsheets/d/${s.id}/export?format=csv&gid=${s.gid}`;
    }

    function chavesMonitoradas() {
        if (typeof SHEETS === "undefined") return [];
        return Object.keys(SHEETS).filter(k => urlDe(k));
    }

    function escapar(t) {
        return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    }

    const NOMES_CHAVE = {
        INTEGRADO: "Integrado",
        SUPERIOR: "Superior",
        PROFESSORES: "Lista de professores"
    };

    // -----------------------------------------------------
    // 1) Guarda o texto de cada CSV que o sistema baixa
    //    (sem mudar nada no fetch original)
    // -----------------------------------------------------
    const fetchOriginal = window.fetch.bind(window);

    window.fetch = async function (recurso, opcoes) {
        const resposta = await fetchOriginal(recurso, opcoes);
        try {
            const url = typeof recurso === "string" ? recurso : recurso?.url;
            if (ehCSVPlanilha(url) && resposta.ok && !(opcoes && opcoes.__monitor)) {
                textosCarregados[url] = resposta.clone().text();
            }
        } catch (e) {}
        return resposta;
    };

    // -----------------------------------------------------
    // 2) Ao terminar o init(), registra a base de comparação
    // -----------------------------------------------------
    async function registrarBase() {
        const nova = {};
        for (const chave of chavesMonitoradas()) {
            const url = urlDe(chave);
            if (!textosCarregados[url]) continue;
            try {
                const texto = await textosCarregados[url];
                nova[url] = { hash: hash(texto), texto, chave };
            } catch (e) {}
        }
        base = nova;
        ultimaVerificacao = Date.now();
        mudancasPendentes = null;
        ultimoAvisado = "";
        esconderAviso();
    }

    function envolverInit() {
        if (typeof window.init !== "function" || window.init.__monitor) return;
        const original = window.init;
        const novo = async function () {
            const r = await original.apply(this, arguments);
            await registrarBase();
            return r;
        };
        novo.__monitor = true;
        window.init = novo;
    }

    // -----------------------------------------------------
    // 3) Verificação periódica
    // -----------------------------------------------------
    function modoPrivado() {
        return typeof PLANILHAS_PRIVADAS !== "undefined" && PLANILHAS_PRIVADAS &&
            typeof window.apiAreaRestrita === "function";
    }

    function chaveAberta() {
        return document.getElementById("selectModalidade")?.value || "INTEGRADO";
    }

    // quais planilhas já estão "no prazo" de serem conferidas
    function urlsDaVez(todas) {
        const agora = Date.now();
        const lento = agora < lentoAte;
        return Object.keys(base).filter(url => {
            if (todas) return true;
            const ch = base[url].chave;
            const mods = typeof mod_chaves === "function" ? mod_chaves() : ["INTEGRADO", "SUPERIOR"];
            const iv = (!lento && ch === chaveAberta()) ? INTERVALO_RAPIDO
                : (mods.includes(ch) || ch === "PROFESSORES") ? INTERVALO_LENTO : INTERVALO_APOIO;
            // folga de 6 s: o download da rodada anterior termina alguns segundos depois do
            // início da rodada; sem a folga, "30 s" virava 1 min (v27.7, item J)
            return agora - (ultimaPorUrl[url] || 0) >= iv - 6000;
        });
    }

    async function verificar(todas) {
        if (!base || verificando || !navigator.onLine) return;
        verificando = true;
        ultimaVerificacao = Date.now();

        try {
            // item G: pergunta leve ao script antes de baixar qualquer planilha
            if (modoPrivado() && !todas) {
                const v = await window.apiAreaRestrita("versao");
                if (v && v.ok) {
                    if (ultimaVersao === null) { ultimaVersao = v.versao; return; }
                    if (v.versao === ultimaVersao) return;
                    ultimaVersao = v.versao;
                    todas = true;
                }
            }

            const mudadas = [];

            for (const url of urlsDaVez(todas)) {
                ultimaPorUrl[url] = Date.now();
                const res = await fetchOriginal(url, { cache: "no-store", __monitor: true });
                if (res.status === 429 || res.status >= 500) { lentoAte = Date.now() + PAUSA_APOS_RECUSA; break; }
                if (!res.ok) continue;
                const texto = await res.text();
                if (hash(texto) !== base[url].hash) {
                    mudadas.push({ url, chave: base[url].chave, antes: base[url].texto, depois: texto });
                }
            }

            if (!mudadas.length) return;

            const assinatura = mudadas.map(m => m.url + "=" + hash(m.depois)).join("|");
            if (assinatura === ultimoAvisado) return;   // já avisado (usuário clicou "Depois")

            mudancasPendentes = { assinatura, lista: compararTudo(mudadas) };
            mostrarAviso(mudancasPendentes.lista.length);

        } catch (e) {
            // sem internet ou bloqueio momentâneo: tenta na próxima rodada
        } finally {
            verificando = false;
        }
    }

    function iniciarRelogio() {
        // cada aparelho começa num segundo diferente: os pedidos ao Google
        // (ou ao script) não chegam todos juntos
        const atraso = Math.floor(Math.random() * 10000);
        setTimeout(() => {
            setInterval(() => {
                if (document.hidden) return;
                if (Date.now() - ultimaVerificacao >= INTERVALO_MS) verificar();
            }, 5 * 1000);
        }, atraso);

        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && Date.now() - ultimaVerificacao >= INTERVALO_MS) verificar();
        });

        window.addEventListener("online", () => verificar(true));
    }

    // -----------------------------------------------------
    // 4) O que mudou (célula a célula)
    // -----------------------------------------------------
    function prepararGrade(texto, preencher) {
        let dados = parseCSV(texto);
        if (preencher && typeof aplicarPreenchimentoParaBaixo === "function") {
            dados = aplicarPreenchimentoParaBaixo(dados);
        }
        const cab = dados[0] || [];
        const mapa = new Map();
        const ocorrencias = {};

        for (let i = 1; i < dados.length; i++) {
            const r = dados[i];
            const data = (r[0] || "").trim();
            const horario = (r[1] || "").trim();
            if (!data) continue;
            const base = `${data}|${horario}`;
            ocorrencias[base] = (ocorrencias[base] || 0) + 1;
            const linha = `${base}|${ocorrencias[base]}`;

            for (let c = 2; c < cab.length; c++) {
                const turma = (cab[c] || "").trim();
                if (!turma) continue;
                mapa.set(`${linha}|${turma}`, {
                    data, horario, turma,
                    valor: (r[c] || "").trim()
                });
            }
        }
        return mapa;
    }

    function compararGrade(chave, antes, depois) {
        const a = prepararGrade(antes, true);
        const d = prepararGrade(depois, true);
        const lista = [];
        const chaves = new Set([...a.keys(), ...d.keys()]);

        chaves.forEach(k => {
            const x = a.get(k), y = d.get(k);
            const va = x ? x.valor : "";
            const vd = y ? y.valor : "";
            if (va === vd) return;
            const ref = y || x;
            if (/INTERVALO/i.test(ref.horario)) return;
            lista.push({
                modalidade: NOMES_CHAVE[chave] || chave,
                data: ref.data,
                horario: ref.horario,
                turma: ref.turma,
                antes: va,
                depois: vd
            });
        });

        return lista;
    }

    function compararLista(chave, antes, depois) {
        const ler = t => new Set(parseCSV(t).slice(1).map(l => (l[0] || "").trim()).filter(Boolean));
        const a = ler(antes), d = ler(depois);
        const lista = [];
        d.forEach(n => { if (!a.has(n)) lista.push({ modalidade: NOMES_CHAVE[chave] || chave, texto: `Incluído: ${n}` }); });
        a.forEach(n => { if (!d.has(n)) lista.push({ modalidade: NOMES_CHAVE[chave] || chave, texto: `Removido: ${n}` }); });
        if (!lista.length) lista.push({ modalidade: NOMES_CHAVE[chave] || chave, texto: "Planilha alterada" });
        return lista;
    }

    function compararTudo(mudadas) {
        let lista = [];
        mudadas.forEach(m => {
            if (m.chave === "INTEGRADO" || m.chave === "SUPERIOR") {
                lista = lista.concat(compararGrade(m.chave, m.antes, m.depois));
            } else {
                lista = lista.concat(compararLista(m.chave, m.antes, m.depois));
            }
        });

        // datas de hoje em diante primeiro, depois as passadas
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        const quando = s => {
            const [d, m, a] = String(s || "").split("/").map(Number);
            return a ? new Date(a, m - 1, d).getTime() : Infinity;
        };
        lista.sort((x, y) => {
            const tx = quando(x.data), ty = quando(y.data);
            const fx = tx >= hoje.getTime() ? 0 : 1, fy = ty >= hoje.getTime() ? 0 : 1;
            if (fx !== fy) return fx - fy;
            if (tx !== ty) return fx === 0 ? tx - ty : ty - tx;
            return String(x.horario).localeCompare(String(y.horario)) || String(x.turma).localeCompare(String(y.turma));
        });

        return lista;
    }

    // -----------------------------------------------------
    // 5) Aviso na página + lista de mudanças
    // -----------------------------------------------------
    function criarInterface() {
        if (document.getElementById("avisoAlteracoes")) return;

        const aviso = document.createElement("div");
        aviso.id = "avisoAlteracoes";
        aviso.className = "aviso-alteracoes";
        aviso.setAttribute("role", "status");
        aviso.setAttribute("aria-live", "polite");
        aviso.hidden = true;
        aviso.innerHTML = `
            <div class="aviso-alteracoes-texto">
                <strong>Novas alterações nas planilhas</strong>
                <span id="avisoAlteracoesQtd"></span>
            </div>
            <div class="aviso-alteracoes-acoes">
                <button type="button" data-aviso="ver" class="aviso-btn">Ver o que mudou</button>
                <button type="button" data-aviso="atualizar" class="aviso-btn aviso-btn-principal">Atualizar agora</button>
                <button type="button" data-aviso="depois" class="aviso-btn-fechar" aria-label="Lembrar depois">
                    <svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg>
                </button>
            </div>`;
        document.body.appendChild(aviso);

        const dialogo = document.createElement("dialog");
        dialogo.id = "dialogoAlteracoes";
        dialogo.className = "a11y-dialogo dialogo-alteracoes";
        dialogo.setAttribute("aria-labelledby", "dialogoAlteracoesTitulo");
        dialogo.innerHTML = `
            <div class="a11y-cabeca">
                <h2 id="dialogoAlteracoesTitulo">O que mudou nas planilhas</h2>
                <button type="button" class="a11y-fechar" data-dlg="fechar" aria-label="Fechar">
                    <svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg>
                </button>
            </div>
            <div class="a11y-corpo">
                <p class="pagina-descricao" id="dialogoAlteracoesResumo"></p>
                <div id="dialogoAlteracoesLista"></div>
                <button type="button" class="btn-pdf dialogo-alteracoes-aplicar" data-dlg="atualizar">Atualizar agora</button>
            </div>`;
        document.body.appendChild(dialogo);

        aviso.addEventListener("click", e => {
            const b = e.target.closest("button");
            if (!b) return;
            if (b.dataset.aviso === "ver") abrirLista();
            if (b.dataset.aviso === "atualizar") aplicar();
            if (b.dataset.aviso === "depois") {
                ultimoAvisado = mudancasPendentes?.assinatura || "";
                esconderAviso();
            }
        });

        dialogo.addEventListener("click", e => {
            if (e.target === dialogo) { dialogo.close(); return; }
            const b = e.target.closest("button");
            if (!b) return;
            if (b.dataset.dlg === "fechar") dialogo.close();
            if (b.dataset.dlg === "atualizar") { dialogo.close(); aplicar(); }
        });
    }

    function mostrarAviso(qtd) {
        const aviso = document.getElementById("avisoAlteracoes");
        if (!aviso) return;
        document.getElementById("avisoAlteracoesQtd").textContent =
            qtd === 1 ? "1 mudança encontrada" : `${qtd} mudanças encontradas`;
        aviso.hidden = false;
        document.body.classList.add("com-aviso-alteracoes");
    }

    function esconderAviso() {
        const aviso = document.getElementById("avisoAlteracoes");
        if (aviso) aviso.hidden = true;
        document.body.classList.remove("com-aviso-alteracoes");
    }

    function abrirLista() {
        const dialogo = document.getElementById("dialogoAlteracoes");
        const lista = mudancasPendentes?.lista || [];
        const nomesDia = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

        const diaSemana = data => {
            const [d, m, a] = String(data || "").split("/").map(Number);
            return a ? nomesDia[new Date(a, m - 1, d).getDay()] + " " : "";
        };

        const mostrar = lista.slice(0, MAX_ITENS_LISTA);

        document.getElementById("dialogoAlteracoesResumo").textContent =
            lista.length > MAX_ITENS_LISTA
                ? `${lista.length} mudanças. Mostrando as ${MAX_ITENS_LISTA} primeiras, de hoje em diante.`
                : `${lista.length} ${lista.length === 1 ? "mudança" : "mudanças"}, de hoje em diante primeiro.`;

        document.getElementById("dialogoAlteracoesLista").innerHTML = `
            <ul class="lista-alteracoes">
                ${mostrar.map(x => x.texto ? `
                    <li><span class="alt-onde">${escapar(x.modalidade)}</span><span class="alt-depois">${escapar(x.texto)}</span></li>` : `
                    <li>
                        <span class="alt-onde">${escapar(diaSemana(x.data) + x.data)} · ${escapar(x.horario)} · ${escapar(x.turma)} <small>(${escapar(x.modalidade)})</small></span>
                        <span class="alt-antes"><span class="sr-only">Antes: </span>${x.antes ? escapar(x.antes) : "<em>vazio</em>"}</span>
                        <span class="alt-seta" aria-hidden="true">→</span>
                        <span class="alt-depois"><span class="sr-only">Agora: </span>${x.depois ? escapar(x.depois) : "<em>vazio</em>"}</span>
                    </li>`).join("")}
            </ul>`;

        if (typeof dialogo.showModal === "function") dialogo.showModal();
        else dialogo.setAttribute("open", "");
    }

    async function aplicar() {
        esconderAviso();
        if (typeof window.atualizarTudo === "function") await window.atualizarTudo();
        window.avisarLeitor?.("Horários atualizados com as alterações das planilhas");
    }

    // -----------------------------------------------------
    // 6) "Atualizar" mantém aba, seleções e posição na tela
    // -----------------------------------------------------
    const CAMPOS_PRESERVADOS = [
        "selectModalidade", "selectSemana", "searchProf",
        "selectProfessor", "selectSemanaProfessor",
        "selectTurma", "selectSemanaTurma",
        "selectLaboratorio", "selectSemanaLaboratorio",
        "selectModalidadeEstatistica", "inputBuscaEstatistica"
    ];

    function restaurar(id, valor) {
        const el = document.getElementById(id);
        if (!el || valor == null) return false;
        if (el.tagName === "SELECT" && ![...el.options].some(o => o.value === valor)) return false;
        if (el.value === valor) return false;
        el.value = valor;
        return true;
    }

    function envolverAtualizarTudo() {
        if (typeof window.atualizarTudo !== "function" || window.atualizarTudo.__monitor) return;
        const original = window.atualizarTudo;

        const novo = async function () {
            const estado = {};
            CAMPOS_PRESERVADOS.forEach(id => {
                const el = document.getElementById(id);
                if (el) estado[id] = el.value;
            });
            const rolagem = window.scrollY;
            const sabados = document.getElementById("apenasSabados")?.checked;
            const vagas = document.getElementById("apenasVagas")?.checked;
            const semSab = document.getElementById("semestreSabados")?.value;

            const r = await original.apply(this, arguments);

            try {
                const aba = document.querySelector(".tab-content.active")?.id;

                // Horários (semana, busca e "apenas os sábados")
                const caixa = document.getElementById("apenasSabados");
                const mudouCaixa = caixa && caixa.checked !== !!sabados;
                if (caixa) caixa.checked = !!sabados;
                const mudouHorario = restaurar("selectSemana", estado.selectSemana) | restaurar("searchProf", estado.searchProf);
                const cxV = document.getElementById("apenasVagas");
                const mudouVagas = cxV && cxV.checked !== !!vagas;
                if (cxV) cxV.checked = !!vagas;
                const cxS = document.getElementById("semestreSabados");
                if (cxS && semSab) cxS.value = semSab;
                if ((mudouHorario || mudouCaixa || mudouVagas) && typeof alternarApenasSabados === "function") alternarApenasSabados();

                // Professores
                restaurar("selectProfessor", estado.selectProfessor);
                restaurar("selectSemanaProfessor", estado.selectSemanaProfessor);

                // Turmas
                restaurar("selectTurma", estado.selectTurma);
                restaurar("selectSemanaTurma", estado.selectSemanaTurma);

                // Laboratórios
                if (restaurar("selectLaboratorio", estado.selectLaboratorio) && typeof preencherSemanasLaboratorios === "function") {
                    preencherSemanasLaboratorios();
                }
                restaurar("selectSemanaLaboratorio", estado.selectSemanaLaboratorio);

                // Sábados / Estatísticas
                restaurar("selectModalidadeEstatistica", estado.selectModalidadeEstatistica);
                restaurar("inputBuscaEstatistica", estado.inputBuscaEstatistica);

                // redesenha a aba aberta com as seleções restauradas
                const redesenhar = {
                    professores: "renderProfessor",
                    turmas: "renderTurma",
                    laboratorios: "renderLaboratorio",
                    estatisticas: "atualizarRelatorio"
                }[aba];
                if (redesenhar && typeof window[redesenhar] === "function") window[redesenhar]();

                requestAnimationFrame(() => window.scrollTo(0, rolagem));
            } catch (e) {
                console.warn("Não foi possível restaurar as seleções:", e);
            }

            return r;
        };

        novo.__monitor = true;
        window.atualizarTudo = novo;
    }

    // -----------------------------------------------------
    // Inicialização
    // -----------------------------------------------------
    envolverInit();
    envolverAtualizarTudo();

    const iniciar = () => { criarInterface(); iniciarRelogio(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();

    // para testes manuais no console: verificarAlteracoesAgora()
    window.verificarAlteracoesAgora = () => { ultimaVerificacao = 0; return verificar(true); };

})();
