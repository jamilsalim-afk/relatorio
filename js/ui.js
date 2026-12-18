/* =====================================================
   ui.js — INTERFACE, ACESSIBILIDADE E CELULAR

   Este arquivo NÃO altera dados, cálculos nem relatórios.
   Ele só melhora a apresentação:

   • tema claro/escuro (botão do cabeçalho)
   • painel de acessibilidade (tamanho do texto, alto
     contraste, espaçamento, reduzir animações) + atalhos
   • abas acessíveis (teclado, leitor de tela)
   • navegação inferior no celular (+ folha "Mais")
   • agenda por dia para Professor e Turma no celular
   • aviso de rolagem lateral nas tabelas
   • rótulos nas linhas da tabela de Estatísticas (celular)

   Deve ser o ÚLTIMO script carregado no index.html.
===================================================== */

(function () {

    const QUERY_CELULAR = window.matchMedia("(max-width: 768px)");
    const CHAVE_A11Y = "saga-acessibilidade";

    const SECOES = {
        horarios:     { nome: "Horários",     icone: "horarios" },
        professores:  { nome: "Professores",  icone: "professores" },
        turmas:       { nome: "Turmas",       icone: "turmas" },
        laboratorios: { nome: "Laboratórios", icone: "laboratorios" },
        estatisticas: { nome: "Estatísticas", icone: "estatisticas" },
        relatorios:   { nome: "Relatórios",   icone: "relatorios" },
        geracao:      { nome: "Geração de horário", icone: "geracao" },
        dashboard:    { nome: "Dashboard",    icone: "dashboard" },
        informacoes:  { nome: "Informações",  icone: "info" },
        solicitacoes: { nome: "Solicitações", icone: "solicitar" }
    };

    // seções que exigem login (area-restrita.js)
    const RESTRITAS = ["professores", "relatorios", "solicitacoes", "geracao"];
    const soDape = id => id !== "geracao" || (typeof cob_ehDape === "function" && cob_ehDape());   // item AS
    const logado = () => document.body.classList.contains("logado");

    // no celular: 2 atalhos + Entrar/Solicitações + "Mais"
    const NAV_INFERIOR = ["horarios", "turmas"];

    const icone = nome =>
        `<svg class="icone" aria-hidden="true" focusable="false"><use href="#i-${nome}"/></svg>`;

    function salvar(chave, valor) {
        try { localStorage.setItem(chave, valor); } catch (e) {}
    }

    function ler(chave) {
        try { return localStorage.getItem(chave); } catch (e) { return null; }
    }

    // -----------------------------------------------------
    // Aviso para leitor de tela
    // -----------------------------------------------------
    function avisar(texto) {
        const el = document.getElementById("avisoLeitor");
        if (!el) return;
        el.textContent = "";
        setTimeout(() => { el.textContent = texto; }, 60);
    }

    window.avisarLeitor = avisar;

    // -----------------------------------------------------
    // Tema claro / escuro
    // -----------------------------------------------------
    function aplicarIconeTema() {
        const btn = document.getElementById("btnTema");
        if (!btn) return;
        const escuro = document.documentElement.getAttribute("data-theme") === "dark";
        btn.innerHTML = icone(escuro ? "sol" : "lua");
        btn.setAttribute("aria-pressed", escuro ? "true" : "false");
        btn.setAttribute("aria-label", escuro ? "Tema escuro ativado. Mudar para tema claro" : "Mudar para tema escuro");
        btn.title = escuro ? "Tema claro" : "Tema escuro";
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", escuro ? "#0d1a14" : "#12372a");
    }

    window.iniciarTema = function () {
        const btn = document.getElementById("btnTema");
        if (!btn || btn.dataset.iniciado) { aplicarIconeTema(); return; }
        btn.dataset.iniciado = "1";

        aplicarIconeTema();

        btn.addEventListener("click", () => {
            const html = document.documentElement;
            const escuro = html.getAttribute("data-theme") === "dark";
            if (escuro) {
                html.removeAttribute("data-theme");
                salvar("tema", "light");
            } else {
                html.setAttribute("data-theme", "dark");
                salvar("tema", "dark");
            }
            aplicarIconeTema();
            avisar(escuro ? "Tema claro ativado" : "Tema escuro ativado");
        });
    };

    // -----------------------------------------------------
    // Painel de acessibilidade
    // -----------------------------------------------------
    function lerPreferencias() {
        try { return JSON.parse(ler(CHAVE_A11Y) || "{}"); } catch (e) { return {}; }
    }

    function aplicarPreferencias(p) {
        const r = document.documentElement;

        r.style.setProperty("--a11y-escala", p.escala || 1);
        p.contraste ? r.setAttribute("data-contraste", "alto") : r.removeAttribute("data-contraste");
        p.espacamento ? r.setAttribute("data-espacamento", "amplo") : r.removeAttribute("data-espacamento");
        p.movimento ? r.setAttribute("data-movimento", "reduzido") : r.removeAttribute("data-movimento");

        const painel = document.getElementById("painelAcessibilidade");
        if (!painel) return;

        painel.querySelectorAll("[data-escala]").forEach(b => {
            b.setAttribute("aria-pressed", String(Number(b.dataset.escala) === Number(p.escala || 1)));
        });

        painel.querySelectorAll("[data-chave]").forEach(b => {
            b.setAttribute("aria-checked", String(!!p[b.dataset.chave]));
        });
    }

    function iniciarAcessibilidade() {
        const painel = document.getElementById("painelAcessibilidade");
        const botao = document.getElementById("btnAcessibilidade");
        if (!painel || !botao) return;

        let prefs = lerPreferencias();
        aplicarPreferencias(prefs);

        const guardar = () => { salvar(CHAVE_A11Y, JSON.stringify(prefs)); aplicarPreferencias(prefs); };

        const abrir = () => {
            if (typeof painel.showModal === "function") painel.showModal();
            else painel.setAttribute("open", "");
            botao.setAttribute("aria-expanded", "true");
        };

        const fechar = () => {
            if (typeof painel.close === "function") painel.close();
            else painel.removeAttribute("open");
        };

        painel.addEventListener("close", () => {
            botao.setAttribute("aria-expanded", "false");
            botao.focus();
        });

        botao.addEventListener("click", abrir);

        // clicar fora do painel fecha
        painel.addEventListener("click", e => { if (e.target === painel) fechar(); });

        painel.querySelector('[data-a11y="fechar"]')?.addEventListener("click", fechar);

        painel.querySelectorAll("[data-escala]").forEach(b => {
            b.addEventListener("click", () => {
                prefs.escala = Number(b.dataset.escala);
                guardar();
                avisar(`Tamanho do texto: ${b.getAttribute("aria-label")}`);
                verificarRolagemTabelas();
            });
        });

        painel.querySelectorAll("[data-chave]").forEach(b => {
            b.addEventListener("click", () => {
                const k = b.dataset.chave;
                prefs[k] = !prefs[k];
                guardar();
                const nome = b.querySelector("span")?.firstChild?.textContent?.trim() || k;
                avisar(`${nome} ${prefs[k] ? "ativado" : "desativado"}`);
            });
        });

        painel.querySelector('[data-a11y="redefinir"]')?.addEventListener("click", () => {
            prefs = {};
            guardar();
            avisar("Preferências de acessibilidade redefinidas");
        });

        window.abrirPainelAcessibilidade = abrir;
    }

    // -----------------------------------------------------
    // Atalhos de teclado (padrão eMAG)
    // -----------------------------------------------------
    function iniciarAtalhos() {
        document.addEventListener("keydown", e => {
            if (!e.altKey || e.ctrlKey || e.metaKey) return;

            if (e.key === "1") {
                e.preventDefault();
                const ativa = document.querySelector(".tab-content.active");
                (ativa || document.getElementById("conteudo"))?.focus();
            }

            if (e.key === "2") {
                e.preventDefault();
                if (QUERY_CELULAR.matches) {
                    document.querySelector(".nav-inferior button[aria-current='page']")?.focus();
                } else {
                    document.querySelector(".tab.active")?.focus();
                }
            }

            if (e.key === "3") {
                e.preventDefault();
                window.abrirPainelAcessibilidade?.();
            }
        });
    }

    // -----------------------------------------------------
    // Abas acessíveis + sincronização com a navegação inferior
    // -----------------------------------------------------
    function sincronizarAbas(id) {
        document.querySelectorAll(".tab[role='tab']").forEach(t => {
            const ativa = t.getAttribute("aria-controls") === id;
            t.classList.toggle("active", ativa);
            t.setAttribute("aria-selected", String(ativa));
            t.tabIndex = ativa ? 0 : -1;
        });

        document.querySelectorAll(".nav-inferior button[data-secao], .folha-mais-grade button[data-secao]").forEach(b => {
            if (b.dataset.secao === id) b.setAttribute("aria-current", "page");
            else b.removeAttribute("aria-current");
        });

        const area = document.querySelector(".nav-inferior button[data-area]");
        if (area) {
            if (id === "solicitacoes") area.setAttribute("aria-current", "page");
            else area.removeAttribute("aria-current");
        }

        const mais = document.querySelector(".nav-inferior button[data-mais]");
        if (mais) {
            if (!NAV_INFERIOR.includes(id) && id !== "solicitacoes") mais.setAttribute("aria-current", "page");
            else mais.removeAttribute("aria-current");
        }

        const nome = SECOES[id]?.nome || "";
        if (nome) document.title = [nome, "SAGA", window.SAGA_LOCAL].filter(Boolean).join(" · ");   // v26 (item AC)
    }

    function envolverAbrirAba() {
        if (typeof window.abrirAba !== "function" || window.abrirAba.__ui) return;

        const original = window.abrirAba;

        const nova = function (id, botao) {
            // a antiga aba "Sábados" virou a caixa "Quero ver apenas os sábados"
            if (id === "sabados" && !document.getElementById("sabados")) {
                const caixa = document.getElementById("apenasSabados");
                id = "horarios";
                if (caixa && !caixa.checked) {
                    caixa.checked = true;
                    setTimeout(() => window.alternarApenasSabados?.(), 0);
                }
            }
            // botões da navegação inferior não são .tab: usa a aba equivalente
            const aba = document.getElementById(`aba-${id}`);
            const resultado = original.call(this, id, aba || botao);
            sincronizarAbas(id);
            avisar(`Seção ${SECOES[id]?.nome || id}`);
            requestAnimationFrame(() => {
                verificarRolagemTabelas();
                if (id === "estatisticas") rotularEstatisticas();
            });
            return resultado;
        };

        nova.__ui = true;
        window.abrirAba = nova;
    }

    function iniciarTecladoAbas() {
        document.querySelectorAll(".tab[role='tab']").forEach(aba => {
            aba.addEventListener("keydown", e => {
                // só as abas visíveis (as restritas somem sem login)
                const abas = [...document.querySelectorAll(".tab[role='tab']")].filter(t => !t.hidden);
                const i = abas.indexOf(aba);
                let alvo = null;
                if (e.key === "ArrowRight") alvo = abas[(i + 1) % abas.length];
                if (e.key === "ArrowLeft") alvo = abas[(i - 1 + abas.length) % abas.length];
                if (e.key === "Home") alvo = abas[0];
                if (e.key === "End") alvo = abas[abas.length - 1];
                if (!alvo) return;
                e.preventDefault();
                alvo.focus();
                alvo.click();
            });
        });
    }

    // -----------------------------------------------------
    // Navegação inferior (celular) + folha "Mais"
    // -----------------------------------------------------
    function irPara(id) {
        window.abrirAba(id, document.getElementById(`aba-${id}`));
        window.scrollTo({ top: 0, behavior: document.documentElement.hasAttribute("data-movimento") ? "auto" : "smooth" });
        const secao = document.getElementById(id);
        secao?.focus({ preventScroll: true });
    }

    function criarNavInferior() {
        if (document.querySelector(".nav-inferior")) return;

        const nav = document.createElement("nav");
        nav.className = "nav-inferior";
        nav.setAttribute("aria-label", "Navegação principal");

        nav.innerHTML = NAV_INFERIOR.map(id => `
            <button type="button" data-secao="${id}">
                ${icone(SECOES[id].icone)}<span>${SECOES[id].nome}</span>
            </button>`).join("") + `
            <button type="button" data-area>
                ${icone("cadeado")}<span>Entrar</span>
            </button>
            <button type="button" data-mais aria-haspopup="dialog" aria-expanded="false" aria-controls="folhaMais">
                ${icone("mais")}<span>Mais</span>
            </button>`;

        const folha = document.createElement("div");
        folha.className = "folha-mais";
        folha.id = "folhaMais";
        folha.setAttribute("role", "dialog");
        folha.setAttribute("aria-modal", "true");
        folha.setAttribute("aria-labelledby", "folhaMaisTitulo");

        folha.innerHTML = `
            <div class="folha-mais-painel">
                <div class="folha-mais-alca" aria-hidden="true"></div>
                <h2 id="folhaMaisTitulo">Mais seções</h2>
                <div class="folha-mais-grade">
                    <div class="folha-mais-secoes" style="display:contents"></div>
                    <button type="button" data-acao="acessibilidade">
                        ${icone("acessibilidade")}<span>Acessibilidade</span>
                    </button>
                    <button type="button" data-acao="tema">
                        ${icone("lua")}<span>Tema escuro</span>
                    </button>
                    <button type="button" data-acao="atualizar">
                        ${icone("atualizar")}<span>Atualizar dados</span>
                    </button>
                    <button type="button" data-acao="senha" data-restrito hidden>
                        ${icone("cadeado")}<span>Trocar senha</span>
                    </button>
                    <button type="button" data-acao="sair" data-restrito hidden>
                        ${icone("cadeado")}<span>Sair da área restrita</span>
                    </button>
                    <button type="button" data-acao="fechar">
                        ${icone("fechar")}<span>Fechar</span>
                    </button>
                </div>
            </div>`;

        document.body.appendChild(nav);
        document.body.appendChild(folha);

        const botaoMais = nav.querySelector("[data-mais]");

        const abrirFolha = () => {
            // seções: públicas + restritas (se logado)
            const outras = Object.keys(SECOES).filter(id =>
                !NAV_INFERIOR.includes(id) && id !== "solicitacoes" && (logado() || !RESTRITAS.includes(id)) && soDape(id));
            folha.querySelector(".folha-mais-secoes").innerHTML = outras.map(id => `
                <button type="button" data-secao="${id}">
                    ${icone(SECOES[id].icone)}<span>${SECOES[id].nome}</span>
                </button>`).join("");
            sincronizarAbas(document.querySelector(".tab-content.active")?.id || "horarios");
            folha.querySelector('[data-acao="sair"]').hidden = !logado();
            folha.querySelector('[data-acao="senha"]').hidden = !logado();
            folha.classList.add("aberta");
            botaoMais.setAttribute("aria-expanded", "true");
            folha.querySelector("button")?.focus();
        };

        const fecharFolha = () => {
            folha.classList.remove("aberta");
            botaoMais.setAttribute("aria-expanded", "false");
        };

        nav.addEventListener("click", e => {
            const b = e.target.closest("button");
            if (!b) return;
            if (b.hasAttribute("data-mais")) { abrirFolha(); return; }
            if (b.hasAttribute("data-area")) {
                if (logado()) irPara("solicitacoes");
                else window.abrirLoginRestrito?.("solicitacoes");
                return;
            }
            irPara(b.dataset.secao);
        });

        folha.addEventListener("click", e => {
            if (e.target === folha) { fecharFolha(); botaoMais.focus(); return; }
            const b = e.target.closest("button");
            if (!b) return;
            if (b.dataset.secao) { fecharFolha(); irPara(b.dataset.secao); return; }
            if (b.dataset.acao === "acessibilidade") { fecharFolha(); window.abrirPainelAcessibilidade?.(); return; }
            if (b.dataset.acao === "tema") {
                document.getElementById("btnTema")?.click();
                atualizarRotuloTemaFolha();
                return;
            }
            if (b.dataset.acao === "sair") { fecharFolha(); window.sairAreaRestrita?.(); return; }
            if (b.dataset.acao === "senha") { fecharFolha(); window.abrirTrocaSenhaRestrita?.(); return; }
            if (b.dataset.acao === "atualizar") {
                fecharFolha();
                if (typeof window.atualizarTudo === "function") window.atualizarTudo();
                return;
            }
            if (b.dataset.acao === "fechar") { fecharFolha(); botaoMais.focus(); }
        });

        folha.addEventListener("keydown", e => {
            if (e.key === "Escape") { fecharFolha(); botaoMais.focus(); }
            if (e.key === "Tab") {
                const itens = [...folha.querySelectorAll("button")].filter(b => !b.hidden);
                const primeiro = itens[0], ultimo = itens[itens.length - 1];
                if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
                else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
            }
        });

        const ativa = document.querySelector(".tab-content.active")?.id || "horarios";
        sincronizarAbas(ativa);
        atualizarRotuloTemaFolha();
    }

    // chamado pelo area-restrita.js quando entra/sai
    window.atualizarNavegacaoRestrita = function (estaLogado) {
        const area = document.querySelector(".nav-inferior button[data-area]");
        if (area) {
            area.innerHTML = estaLogado
                ? `${icone("solicitar")}<span>Solicitações</span><span class="selo" hidden></span>`
                : `${icone("cadeado")}<span>Entrar</span>`;
            area.removeAttribute("aria-label");
        }
        sincronizarAbas(document.querySelector(".tab-content.active")?.id || "horarios");
    };

    // selos com contagem (respostas novas / pedidos aguardando o DAPE)
    window.atualizarSelosRestritos = function ({ respostas, pendentes } = {}) {
        const total = (respostas || 0) + (pendentes || 0);
        const texto = total > 99 ? "99+" : String(total);
        const rotulo = [
            respostas ? `${respostas} ${respostas === 1 ? "resposta nova" : "respostas novas"}` : "",
            pendentes ? `${pendentes} ${pendentes === 1 ? "pedido aguardando" : "pedidos aguardando"}` : ""
        ].filter(Boolean).join(", ");

        document.querySelectorAll("#aba-solicitacoes .selo, .nav-inferior [data-area] .selo").forEach(s => {
            s.hidden = !total;
            s.innerHTML = `${texto}<span class="sr-only"> (${rotulo})</span>`;
        });
    };

    function atualizarRotuloTemaFolha() {
        const b = document.querySelector('.folha-mais [data-acao="tema"]');
        if (!b) return;
        const escuro = document.documentElement.getAttribute("data-theme") === "dark";
        b.innerHTML = `${icone(escuro ? "sol" : "lua")}<span>${escuro ? "Tema claro" : "Tema escuro"}</span>`;
    }

    // -----------------------------------------------------
    // Agenda por dia (Professor e Turma no celular)
    // -----------------------------------------------------
    const DIAS = [
        { chave: "SEGUNDA", curto: "Seg", longo: "Segunda-feira" },
        { chave: "TERÇA",   curto: "Ter", longo: "Terça-feira" },
        { chave: "QUARTA",  curto: "Qua", longo: "Quarta-feira" },
        { chave: "QUINTA",  curto: "Qui", longo: "Quinta-feira" },
        { chave: "SEXTA",   curto: "Sex", longo: "Sexta-feira" },
        { chave: "SÁBADO",  curto: "Sáb", longo: "Sábado" }
    ];

    const visaoEscolhida = { tabelaProfessor: null, tabelaTurma: null };
    const diaEscolhido = { tabelaProfessor: null, tabelaTurma: null };

    function dataBR(dt) {
        return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
    }

    function escapar(t) {
        return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    }

    function minutos(h) {
        const m = String(h || "").match(/(\d{1,2}):(\d{2})/);
        return m ? Number(m[1]) * 60 + Number(m[2]) : 9999;
    }

    function turno(h) {
        const min = minutos(h);
        if (min < 12 * 60 + 30) return "manha";
        if (min < 18 * 60 + 40) return "tarde";
        return "noite";
    }

    function montarAgenda(containerId, aulas, semana, descrever) {
        const container = document.getElementById(containerId);
        if (!container) return;

        container.querySelector(".agenda-alternar")?.remove();
        container.querySelector(".agenda")?.remove();

        const tabela = container.querySelector(":scope > table");
        if (!tabela || !semana) return;

        // datas da semana (segunda a sábado)
        const [d, m, a] = semana.split("/").map(Number);
        const segunda = new Date(a, m - 1, d);
        const hoje = dataBR(new Date());

        const porDia = DIAS.map((dia, i) => {
            const dt = new Date(segunda);
            dt.setDate(segunda.getDate() + i);
            const data = dataBR(dt);
            const lista = aulas
                .filter(x => x.data === data)
                .sort((x, y) => minutos(x.horario) - minutos(y.horario));
            return { ...dia, data, numero: dt.getDate(), lista };
        });

        // remove o sábado se não houver aula nele
        const dias = porDia.filter(x => x.chave !== "SÁBADO" || x.lista.length);

        let selecionado = diaEscolhido[containerId];
        if (!dias.some(x => x.data === selecionado)) {
            selecionado =
                dias.find(x => x.data === hoje)?.data ||
                dias.find(x => x.lista.length)?.data ||
                dias[0]?.data;
        }

        const visao = visaoEscolhida[containerId] || "agenda";
        container.classList.add("com-agenda");
        container.dataset.visao = visao;

        const alternar = document.createElement("div");
        alternar.className = "agenda-alternar";
        alternar.setAttribute("role", "group");
        alternar.setAttribute("aria-label", "Forma de exibição");
        alternar.innerHTML = `
            <button type="button" data-visao="agenda" aria-pressed="${visao === "agenda"}">Agenda por dia</button>
            <button type="button" data-visao="tabela" aria-pressed="${visao === "tabela"}">Tabela da semana</button>`;

        const agenda = document.createElement("div");
        agenda.className = "agenda";

        const idBase = `${containerId}-agenda`;

        const desenharLista = data => {
            const dia = dias.find(x => x.data === data);
            const painel = agenda.querySelector(".agenda-painel");
            if (!dia || !painel) return;

            painel.setAttribute("aria-labelledby", `${idBase}-${dia.chave}`);

            if (!dia.lista.length) {
                painel.innerHTML = `<div class="agenda-vazia">Sem aulas na ${dia.longo.toLowerCase()} (${dia.data}).</div>`;
                return;
            }

            let html = `<ol class="agenda-lista">`;
            let turnoAnterior = null;

            dia.lista.forEach(aula => {
                const t = turno(aula.horario);
                if (turnoAnterior && t !== turnoAnterior) {
                    const pausa = turnoAnterior === "manha" ? "Almoço" : "Jantar";
                    html += `<li class="agenda-item pausa"><div class="agenda-hora" aria-hidden="true"></div><div class="agenda-cartao">${pausa}</div></li>`;
                }
                turnoAnterior = t;

                const [ini, fim] = String(aula.horario || "").split("-").map(x => x.trim());
                const info = descrever(aula);

                html += `
                    <li class="agenda-item">
                        <div class="agenda-hora">
                            <strong>${escapar(ini)}</strong>
                            <span><span class="sr-only">até </span>${escapar(fim || "")}</span>
                        </div>
                        <div class="agenda-cartao">
                            <span class="agenda-titulo">${escapar(info.titulo)}</span>
                            ${info.sub ? `<span class="agenda-sub">${escapar(info.sub)}</span>` : ""}
                            ${info.etiqueta ? `<span class="agenda-etiqueta">${escapar(info.etiqueta)}</span>` : ""}
                        </div>
                    </li>`;
            });

            html += `</ol>`;
            painel.innerHTML = html;
        };

        agenda.innerHTML = `
            <div class="agenda-dias" role="tablist" aria-label="Dias da semana">
                ${dias.map(dia => `
                    <button type="button" role="tab"
                        id="${idBase}-${dia.chave}"
                        class="agenda-dia${dia.data === hoje ? " hoje" : ""}"
                        data-data="${dia.data}"
                        aria-selected="${dia.data === selecionado}"
                        tabindex="${dia.data === selecionado ? 0 : -1}"
>
                        <span class="agenda-dia-nome">${dia.curto}</span>
                        <span class="agenda-dia-num">${dia.numero}</span>
                        <span class="agenda-dia-qtd">${dia.lista.length ? dia.lista.length + (dia.lista.length === 1 ? " aula" : " aulas") : "livre"}</span>
                        <span class="sr-only">, ${dia.longo}, ${dia.data}${dia.data === hoje ? ", hoje" : ""}</span>
                    </button>`).join("")}
            </div>
            <div class="agenda-painel" role="tabpanel" tabindex="0"></div>`;

        const selecionar = (data, focar) => {
            diaEscolhido[containerId] = data;
            agenda.querySelectorAll(".agenda-dia").forEach(b => {
                const sel = b.dataset.data === data;
                b.setAttribute("aria-selected", String(sel));
                b.tabIndex = sel ? 0 : -1;
                if (sel && focar) b.focus();
                if (sel) b.scrollIntoView({ block: "nearest", inline: "nearest" });
            });
            desenharLista(data);
        };

        agenda.querySelector(".agenda-dias").addEventListener("click", e => {
            const b = e.target.closest(".agenda-dia");
            if (b) selecionar(b.dataset.data, false);
        });

        agenda.querySelector(".agenda-dias").addEventListener("keydown", e => {
            const botoes = [...agenda.querySelectorAll(".agenda-dia")];
            const i = botoes.indexOf(document.activeElement);
            if (i < 0) return;
            let alvo = null;
            if (e.key === "ArrowRight") alvo = botoes[(i + 1) % botoes.length];
            if (e.key === "ArrowLeft") alvo = botoes[(i - 1 + botoes.length) % botoes.length];
            if (!alvo) return;
            e.preventDefault();
            selecionar(alvo.dataset.data, true);
        });

        alternar.addEventListener("click", e => {
            const b = e.target.closest("button[data-visao]");
            if (!b) return;
            visaoEscolhida[containerId] = b.dataset.visao;
            container.dataset.visao = b.dataset.visao;
            alternar.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
            verificarRolagemTabelas();
        });

        container.insertBefore(alternar, tabela);
        container.insertBefore(agenda, tabela);

        desenharLista(selecionado);
    }

    function envolverRender(nomeFuncao, containerId, obterAulas, descrever) {
        const original = window[nomeFuncao];
        if (typeof original !== "function" || original.__ui) return;

        const nova = function () {
            const r = original.apply(this, arguments);
            try {
                const { aulas, semana } = obterAulas();

                // só aulas com horário real (o índice também traz linhas de intervalo)
                const validas = (aulas || []).filter(x => {
                    const texto = String(x.valor || x.disciplina || "").toUpperCase();
                    return /\d{1,2}:\d{2}/.test(x.horario || "") &&
                        texto.trim() !== "" &&
                        !texto.includes("INTERVALO");
                });

                montarAgenda(containerId, validas, semana, descrever);
            } catch (e) {
                console.warn("Agenda não montada:", e);
            }
            verificarRolagemTabelas();
            return r;
        };

        nova.__ui = true;
        window[nomeFuncao] = nova;
    }

    function iniciarAgendas() {
        envolverRender(
            "renderProfessor",
            "tabelaProfessor",
            () => {
                const prof = document.getElementById("selectProfessor")?.value;
                const semana = document.getElementById("selectSemanaProfessor")?.value;
                if (!prof || !semana || typeof getDadosProfessor !== "function") return { aulas: [], semana };
                return { aulas: getDadosProfessor(prof, semana), semana };
            },
            aula => ({
                titulo: aula.disciplina || aula.valor || "",
                sub: aula.turma || "",
                etiqueta: aula.modalidade === "SUPERIOR" ? "Superior" : (aula.modalidade === "INTEGRADO" ? "Integrado" : "")
            })
        );

        envolverRender(
            "renderTurma",
            "tabelaTurma",
            () => {
                const turma = document.getElementById("selectTurma")?.value;
                const semana = document.getElementById("selectSemanaTurma")?.value;
                if (!turma || !semana || typeof getDadosTurma !== "function") return { aulas: [], semana };
                return { aulas: getDadosTurma(turma, semana), semana };
            },
            aula => {
                const valor = String(aula.valor || "").trim();
                const partes = valor.split(" - ");
                if (partes.length >= 2) {
                    return { titulo: partes[0].trim(), sub: partes.slice(1).join(" - ").trim(), etiqueta: "" };
                }
                return { titulo: valor || aula.disciplina || "", sub: "", etiqueta: "" };
            }
        );
    }

    // -----------------------------------------------------
    // Rolagem lateral das tabelas: sombra indicando que há mais
    // -----------------------------------------------------
    function verificarRolagemTabelas() {
        document.querySelectorAll(".table-responsive").forEach(el => {
            el.classList.toggle("tem-rolagem", el.scrollWidth > el.clientWidth + 2);
            if (el.scrollWidth > el.clientWidth + 2) {
                if (!el.hasAttribute("tabindex")) el.tabIndex = 0;
                if (!el.hasAttribute("aria-label")) el.setAttribute("aria-label", "Tabela com rolagem lateral");
            }
        });
    }

    window.verificarRolagemTabelas = verificarRolagemTabelas;

    // -----------------------------------------------------
    // Estatísticas: rótulo em cada célula (vira cartão no celular)
    // -----------------------------------------------------
    function rotularEstatisticas() {
        const tabela = document.getElementById("tabelaRelatorioEstatistica");
        if (!tabela) return;
        const rotulos = [...tabela.querySelectorAll("thead th")].map(th => th.textContent.trim());
        tabela.querySelectorAll("tbody tr").forEach(tr => {
            [...tr.children].forEach((td, i) => {
                if (rotulos[i] && !td.dataset.rotulo) td.dataset.rotulo = rotulos[i];
            });
        });
    }

    function observarEstatisticas() {
        const corpo = document.getElementById("tabelaEstatistica");
        if (!corpo) return;
        new MutationObserver(() => rotularEstatisticas()).observe(corpo, { childList: true });
    }

    // -----------------------------------------------------
    // Títulos do dashboard: tira emojis decorativos (o leitor
    // de tela lia "chapéu de formatura", "gráfico" etc.)
    // -----------------------------------------------------
    const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu;

    function limparEmojisDashboard() {
        const box = document.getElementById("dashboardContent");
        if (!box) return;
        box.querySelectorAll("h1, h2").forEach(h => {
            h.textContent = h.textContent.replace(EMOJI, "").replace(/\s+/g, " ").trim();
        });
    }

    function observarDashboard() {
        const box = document.getElementById("dashboardContent");
        if (!box) return;
        new MutationObserver(() => limparEmojisDashboard()).observe(box, { childList: true });
    }

    // -----------------------------------------------------
    // Inicialização
    // -----------------------------------------------------
    function iniciar() {
        window.iniciarTema();
        iniciarAcessibilidade();
        iniciarAtalhos();
        envolverAbrirAba();
        iniciarTecladoAbas();
        criarNavInferior();
        iniciarAgendas();
        observarEstatisticas();
        observarDashboard();

        let t;
        window.addEventListener("resize", () => {
            clearTimeout(t);
            t = setTimeout(verificarRolagemTabelas, 150);
        });

        if (window.ResizeObserver) {
            const ro = new ResizeObserver(() => verificarRolagemTabelas());
            document.querySelectorAll(".table-responsive").forEach(el => ro.observe(el));
        }

        // tabelas redesenhadas: confere a rolagem no próximo quadro (no máximo 1x por quadro)
        let agendado = false;
        new MutationObserver(() => {
            if (agendado) return;
            agendado = true;
            requestAnimationFrame(() => { agendado = false; verificarRolagemTabelas(); });
        }).observe(document.getElementById("conteudo") || document.body, { childList: true, subtree: true });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", iniciar);
    } else {
        iniciar();
    }

})();
