/* =====================================================
   area-restrita.js — LOGIN, ÁREA DO PROFESSOR E
   SOLICITAÇÃO DE AULA VAGA

   Público  : Horários, Sábados, Turmas, Laboratórios,
              Estatísticas, Dashboard
   Restrito : Professores, Relatórios, Solicitações
              (aparecem só depois do login com SIAPE + senha)

   O login, as senhas, o registro e os e-mails ficam no
   Google Apps Script (pasta apps-script/). Aqui só fica a
   tela. O endereço do script vai em js/config.js:
       const API_AREA_RESTRITA = "https://script.google.com/macros/s/.../exec";

   Carregar DEPOIS do ui.js no index.html.
===================================================== */

(function () {

    const CHAVE_SESSAO = "saga-sessao";
    const SECOES_RESTRITAS = ["professores", "relatorios", "solicitacoes"];
    const DIAS_A_FRENTE = 21;              // horários oferecidos: próximas 3 semanas
    const ATUALIZAR_MS = 3 * 60 * 1000;    // confere respostas/pedidos novos

    let sessao = null;                     // { token, nome, perfil }
    let destinoAposLogin = null;
    let ocupados = new Map();              // "data|horario|turma" → { situacao, meu }
    let ultimaConsulta = 0;

    const $ = id => document.getElementById(id);
    const icone = n => `<svg class="icone" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;
    const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const avisar = t => window.avisarLeitor?.(t);

    function apiConfigurada() {
        return typeof API_AREA_RESTRITA === "string" && /^https:\/\/script\.google\.com\//.test(API_AREA_RESTRITA);
    }

    // -----------------------------------------------------
    // Comunicação com o Apps Script
    // (text/plain evita a "pré-verificação" de CORS do navegador)
    // -----------------------------------------------------
    async function api(acao, dados = {}) {
        if (!apiConfigurada()) {
            return { ok: false, erro: "A área restrita ainda não foi configurada. Veja o LEIA-ME da pasta apps-script." };
        }
        try {
            const res = await fetch(API_AREA_RESTRITA, {
                method: "POST",
                body: JSON.stringify({ acao, token: sessao?.token, ...dados }),
                headers: { "Content-Type": "text/plain;charset=utf-8" },
                redirect: "follow"
            });
            const json = await res.json();
            if (json.sessaoExpirada && acao !== "login") {
                encerrarSessaoLocal();
                avisar("Sua sessão expirou. Entre novamente.");
            }
            if (json.trocarSenha && acao !== "trocarSenha") abrirTrocaSenha(true);
            return json;
        } catch (e) {
            return { ok: false, erro: "Sem conexão com o servidor. Verifique a internet e tente de novo." };
        }
    }

    // -----------------------------------------------------
    // Sessão
    // -----------------------------------------------------
    function salvarSessao(s) {
        sessao = s;
        try { sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); } catch (e) {}
        aplicarEstado();
    }

    function encerrarSessaoLocal() {
        sessao = null;
        try { sessionStorage.removeItem(CHAVE_SESSAO); } catch (e) {}
        ocupados = new Map();
        aplicarEstado();
        const ativa = document.querySelector(".tab-content.active")?.id;
        if (SECOES_RESTRITAS.includes(ativa)) window.abrirAba("horarios", $("aba-horarios"));
    }

    async function restaurarSessao() {
        let s = null;
        try { s = JSON.parse(sessionStorage.getItem(CHAVE_SESSAO) || "null"); } catch (e) {}
        if (!s?.token) { aplicarEstado(); return; }
        sessao = s;
        aplicarEstado();
        const r = await api("sessao");
        if (!r.ok) { encerrarSessaoLocal(); return; }
        salvarSessao({ ...s, nome: r.nome, perfil: r.perfil });
        if (r.trocarSenha) abrirTrocaSenha(true);
        else consultarNovidades();
    }

    function ehDape() { return sessao?.perfil === "DAPE"; }

    // mostra/esconde o que é restrito
    function aplicarEstado() {
        const logado = !!sessao;
        document.body.classList.toggle("logado", logado);
        document.body.classList.toggle("perfil-dape", logado && ehDape());

        const btn = $("btnEntrar");
        if (btn) {
            if (logado) {
                const primeiro = String(sessao.nome || "").split(" ")[0];
                btn.innerHTML = `${icone("professores")}<span class="icon-btn-texto">${esc(primeiro)}</span>`;
                btn.setAttribute("aria-label", `Área restrita de ${sessao.nome}. Abrir menu`);
                btn.setAttribute("aria-haspopup", "menu");
            } else {
                btn.innerHTML = `${icone("cadeado")}<span class="icon-btn-texto">Entrar</span>`;
                btn.setAttribute("aria-label", "Entrar na área restrita");
                btn.setAttribute("aria-haspopup", "dialog");
            }
        }

        document.querySelectorAll("[data-restrito]").forEach(el => {
            el.hidden = !logado;
        });

        window.atualizarNavegacaoRestrita?.(logado);
    }

    // -----------------------------------------------------
    // Diálogos: login e troca de senha
    // -----------------------------------------------------
    function abrirDialogo(id) {
        const d = $(id);
        if (!d) return;
        if (typeof d.showModal === "function" && !d.open) d.showModal();
        else d.setAttribute("open", "");
        d.querySelector("input")?.focus();
    }

    function fecharDialogo(id) {
        const d = $(id);
        if (d?.open) d.close();
    }

    function mostrarErro(id, texto) {
        const el = $(id);
        if (!el) return;
        el.textContent = texto || "";
        el.hidden = !texto;
    }

    function abrirLogin(destino) {
        destinoAposLogin = destino || null;
        mostrarErro("loginErro", apiConfigurada() ? "" :
            "A área restrita ainda não foi configurada neste sistema. Procure o DAPE.");
        $("formLogin")?.reset();
        abrirDialogo("dialogoLogin");
    }

    function abrirTrocaSenha(obrigatoria) {
        const d = $("dialogoSenha");
        if (!d) return;
        d.dataset.obrigatoria = obrigatoria ? "1" : "";
        $("senhaAvisoObrigatorio").hidden = !obrigatoria;
        $("senhaCancelar").hidden = !!obrigatoria;
        mostrarErro("senhaErro", "");
        $("formSenha")?.reset();
        abrirDialogo("dialogoSenha");
    }

    async function enviarLogin(e) {
        e.preventDefault();
        const botao = e.submitter || $("formLogin").querySelector("button[type=submit]");
        const siape = $("loginSiape").value.trim();
        const senha = $("loginSenha").value;
        if (!siape || !senha) { mostrarErro("loginErro", "Informe SIAPE e senha."); return; }

        botao.disabled = true;
        botao.dataset.texto = botao.textContent;
        botao.textContent = "Entrando…";
        const r = await api("login", { siape, senha });
        botao.disabled = false;
        botao.textContent = botao.dataset.texto;

        if (!r.ok) {
            mostrarErro("loginErro", r.erro || "Não foi possível entrar.");
            $("loginSenha").select();
            return;
        }

        salvarSessao({ token: r.token, nome: r.nome, perfil: r.perfil });
        fecharDialogo("dialogoLogin");
        avisar(`Bem-vindo, ${r.nome}.`);

        if (r.trocarSenha) {
            abrirTrocaSenha(true);
            return;
        }
        depoisDoLogin();
    }

    function depoisDoLogin() {
        const destino = destinoAposLogin || "horarios";   // v26 (item V): Horários depois do login
        destinoAposLogin = null;
        window.abrirAba(destino, $(`aba-${destino}`));
        consultarNovidades(true);
    }

    async function enviarSenha(e) {
        e.preventDefault();
        const atual = $("senhaAtual").value;
        const nova = $("senhaNova").value;
        const conf = $("senhaConfirma").value;
        if (nova !== conf) { mostrarErro("senhaErro", "A confirmação não é igual à nova senha."); $("senhaConfirma").focus(); return; }

        const r = await api("trocarSenha", { senhaAtual: atual, novaSenha: nova });
        if (!r.ok) { mostrarErro("senhaErro", r.erro); return; }

        const obrigatoria = $("dialogoSenha").dataset.obrigatoria === "1";
        fecharDialogo("dialogoSenha");
        avisar("Senha alterada com sucesso.");
        mostrarToast("Senha alterada com sucesso.");
        if (obrigatoria) depoisDoLogin();
    }

    async function sair() {
        await api("sair");
        encerrarSessaoLocal();
        mostrarToast("Você saiu da área restrita.");
        avisar("Você saiu da área restrita.");
    }

    // menu do usuário logado (botão do cabeçalho)
    function alternarMenuUsuario() {
        const menu = $("menuUsuario");
        if (!menu) return;
        const abrir = menu.hidden;
        menu.hidden = !abrir;
        $("btnEntrar").setAttribute("aria-expanded", String(abrir));
        if (abrir) {
            $("menuUsuarioNome").textContent = sessao.nome;
            $("menuUsuarioPerfil").textContent = ehDape() ? "DAPE" : "Professor(a)";
            menu.querySelector("button")?.focus();
        }
    }

    function fecharMenuUsuario() {
        const menu = $("menuUsuario");
        if (menu && !menu.hidden) {
            menu.hidden = true;
            $("btnEntrar").setAttribute("aria-expanded", "false");
        }
    }

    // -----------------------------------------------------
    // Proteção das seções restritas
    // -----------------------------------------------------
    function protegerAbas() {
        const original = window.abrirAba;
        if (typeof original !== "function" || original.__restrito) return;
        const nova = function (id, botao) {
            if (SECOES_RESTRITAS.includes(id) && !sessao) {
                abrirLogin(id);
                return;
            }
            const r = original.call(this, id, botao);
            if (id === "solicitacoes") {
                const t = $("toastRestrito");
                if (t) t.hidden = true;   // já está vendo as respostas
                renderSolicitacoes();
            }
            return r;
        };
        nova.__restrito = true;
        window.abrirAba = nova;
    }

    // -----------------------------------------------------
    // Horários que podem ser solicitados
    // -----------------------------------------------------
    const NOMES_DIA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    const HORA_VALIDA = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/;

    function paraData(br) {
        const [d, m, a] = String(br || "").split("/").map(Number);
        return a ? new Date(a, m - 1, d) : null;
    }

    function turno(h) {
        if (typeof turnoDoHorario === "function") return turnoDoHorario(h);   // v24: mesma regra do site
        const m = HORA_VALIDA.exec(h || "");
        if (!m) return null;
        const min = Number(m[1]) * 60 + Number(m[2]);
        return min < 12 * 60 + 30 ? "manha" : (min < 18 * 60 + 40 ? "tarde" : "noite");
    }

    function classificar(valor, turma) {
        if (typeof classificarCelulaVaga === "function") return classificarCelulaVaga(valor, turma);   // v24
        const v = normalizarTexto(valor);
        if (!v || v === normalizarTexto(turma)) return "vazio";
        return null; // v26: sem a função das vagas, nada pode ser solicitado
    }

    function horariosSolicitaveis() {
        const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
        const limite = new Date(hoje); limite.setDate(hoje.getDate() + DIAS_A_FRENTE);
        const agoraMin = new Date().getHours() * 60 + new Date().getMinutes();

        // v26 (item AE): todas as modalidades do ano
        const fontes = typeof mod_chaves === "function" ? mod_chaves().map(k => [k, mod_dados(k)]) : [
            ["INTEGRADO", typeof dadosIntegrado !== "undefined" ? dadosIntegrado : []],
            ["SUPERIOR", typeof dadosSuperior !== "undefined" ? dadosSuperior : []]
        ];

        const lista = [];

        fontes.forEach(([modalidade, dados]) => {
            if (!dados || dados.length < 2) return;
            const cab = dados[0];

            // turnos em que cada turma tem aula de verdade, por dia
            const ativos = new Set();
            for (let i = 1; i < dados.length; i++) {
                const r = dados[i];
                const t = turno(r[1]);
                if (!t) continue;
                for (let c = 2; c < cab.length; c++) {
                    const tipo = classificar(r[c], cab[c]);
                    if (tipo !== "vazio") {   // v26: aula, atividade ou vaga (textos de vaga da REGRAS)
                        if (tipo === null && /INTERVALO/i.test(r[c] || "")) continue;
                        ativos.add(`${r[0]}|${t}|${cab[c]}`);
                    }
                }
            }

            const posicaoNoDia = {};

            for (let i = 1; i < dados.length; i++) {
                const r = dados[i];
                const data = (r[0] || "").trim();
                const horario = (r[1] || "").trim();
                const m = HORA_VALIDA.exec(horario);
                if (!m) continue;   // intervalo e linhas sem horário não contam

                // posição da aula no dia (o intervalo não interrompe a sequência)
                const pos = posicaoNoDia[data] = (posicaoNoDia[data] || 0) + 1;

                const dt = paraData(data);
                if (!dt || dt < hoje || dt > limite) continue;
                // sábado complementa a carga horária: aula vaga só de segunda a sexta
                if (dt.getDay() === 0 || dt.getDay() === 6) continue;
                if (typeof isFeriado === "function" && isFeriado(data)) continue;
                if (dt.getTime() === hoje.getTime() && Number(m[1]) * 60 + Number(m[2]) <= agoraMin) continue;

                for (let c = 2; c < cab.length; c++) {
                    const turma = (cab[c] || "").trim();
                    if (!turma) continue;
                    let tipo = classificar(r[c], turma);
                    if (tipo === null) continue;
                    // v24: horário que nunca é vaga nesta modalidade (planilha REGRAS)
                    // v25: horário especial e bloqueio da turma não aceitam pedido; "só por pedido" aceita
                    if (typeof regra_horarioLivrePara === "function" && !regra_horarioLivrePara("pedido", horario, modalidade, turma, data)) continue;
                    // v24: horário de evento também não é vaga (mesma regra do site)
                    if (typeof eventoDaCelula === "function" && eventoDaCelula(data, horario, turma, modalidade)) continue;
                    if (tipo === "vazio") {
                        // célula vazia só conta se a turma tem aula naquele turno
                        if (!ativos.has(`${data}|${turno(horario)}|${turma}`)) continue;
                        tipo = "Horário vago";
                    }
                    lista.push({
                        modalidade, turma, data, horario, tipo,
                        naGrade: tipo === "Horário vago" ? "" : (r[c] || "").trim(),
                        pos,
                        turno: turno(horario),
                        ordem: dt.getTime() + (Number(m[1]) * 60 + Number(m[2])) * 60000
                    });
                }
            }
        });

        // remove repetidos e ordena por data/hora/turma
        const vistos = new Set();
        return lista
            .filter(x => { const k = `${x.data}|${x.horario}|${x.turma}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
            .sort((a, b) => a.ordem - b.ordem || a.turma.localeCompare(b.turma, "pt-BR"));
    }

    // -----------------------------------------------------
    // Disciplinas do professor logado (ano inteiro, Integrado e Superior)
    // O "Nome" da aba Acesso deve ser igual ao da lista de professores.
    // -----------------------------------------------------
    const OUTRA = "__outra__";
    let disciplinasProfessor = [];   // [{ disciplina, modalidade, turmas:Set }]

    function limparDisciplina(t) {
        return String(t || "").replace(/_Lab.*$/i, "").replace(/\s+/g, " ").trim();
    }

    function carregarDisciplinasProfessor() {
        disciplinasProfessor = [];
        if (!sessao || typeof INDEX_PROFESSOR === "undefined" || typeof traduzirProfessor !== "function") return;

        const aulas = INDEX_PROFESSOR[traduzirProfessor(sessao.nome)] || [];
        const mapa = new Map();

        aulas.forEach(a => {
            const disciplina = limparDisciplina(a.disciplina);
            if (!disciplina) return;
            const modalidade = a.modalidade || "";
            const chave = `${modalidade}|${normalizarTexto(disciplina)}`;
            if (!mapa.has(chave)) mapa.set(chave, { disciplina, modalidade, turmas: new Set() });
            if (a.turma) mapa.get(chave).turmas.add(a.turma);
        });

        disciplinasProfessor = [...mapa.values()].sort((x, y) =>
            x.modalidade.localeCompare(y.modalidade) || x.disciplina.localeCompare(y.disciplina, "pt-BR"));
    }

    function preencherDisciplinas() {
        const sel = $("solDisciplina");
        if (!sel) return;
        const atual = sel.value;

        if (!disciplinasProfessor.length) {
            sel.innerHTML = `<option value="${OUTRA}">Digitar o nome da disciplina</option>`;
            $("solDisciplinaAjuda").textContent =
                "Não encontramos suas disciplinas na grade deste ano. Se isso estiver errado, peça ao DAPE para conferir se o seu nome na área restrita é igual ao da lista de professores.";
            alternarOutra();
            return;
        }

        const grupos = [["INTEGRADO", "Integrado"], ["SUPERIOR", "Superior"]];
        let html = `<option value="">Escolha a disciplina</option>`;

        grupos.forEach(([mod, rotulo]) => {
            const itens = disciplinasProfessor.filter(d => d.modalidade === mod);
            if (!itens.length) return;
            html += `<optgroup label="${rotulo}">` + itens.map(d => {
                const turmas = [...d.turmas].sort((a, b) => a.localeCompare(b, "pt-BR"));
                const resumo = turmas.length > 3 ? `${turmas.slice(0, 3).join(", ")} e mais ${turmas.length - 3}` : turmas.join(", ");
                return `<option value="${esc(d.disciplina)}">${esc(d.disciplina)}${resumo ? ` (${esc(resumo)})` : ""}</option>`;
            }).join("") + `</optgroup>`;
        });

        const semModalidade = disciplinasProfessor.filter(d => !grupos.some(([m]) => m === d.modalidade));
        if (semModalidade.length) {
            html += semModalidade.map(d => `<option value="${esc(d.disciplina)}">${esc(d.disciplina)}</option>`).join("");
        }

        html += `<option value="${OUTRA}">Outra disciplina (digitar)</option>`;
        sel.innerHTML = html;

        if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
        $("solDisciplinaAjuda").textContent =
            `${disciplinasProfessor.length} ${disciplinasProfessor.length === 1 ? "disciplina sua" : "disciplinas suas"} neste ano letivo. Ao escolher a turma, a disciplina que você dá nela é selecionada sozinha.`;
        alternarOutra();
    }

    function alternarOutra() {
        const outra = $("solDisciplina").value === OUTRA;
        $("campoDisciplinaOutra").hidden = !outra;
    }

    function disciplinaEscolhida() {
        const v = $("solDisciplina").value;
        return v === OUTRA ? $("solDisciplinaOutra").value.trim() : v;
    }

    // -----------------------------------------------------
    // Tela "Solicitações"
    // -----------------------------------------------------
    const NOMES_LONGOS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
    const MAX_SEGUIDAS = 6;

    // horário bloqueado: já concedido ou já pedido por este professor
    function bloqueado(x) {
        const oc = ocupados.get(`${x.data}|${x.horario}|${x.turma}`);
        return oc && (oc.situacao === "Aprovada" || oc.meu) ? oc : null;
    }

    // aulas livres em sequência a partir de "inicio" (mesmo dia e turno)
    function sequenciaLivre(inicio, todasDaTurma) {
        const seq = [inicio];
        while (seq.length < MAX_SEGUIDAS) {
            const ult = seq[seq.length - 1];
            const prox = todasDaTurma.find(x => x.data === ult.data && x.pos === ult.pos + 1);
            if (!prox || prox.turno !== ult.turno || bloqueado(prox)) break;
            seq.push(prox);
        }
        return seq;
    }

    // 1) turmas que têm aula vaga (as do professor primeiro)
    function preencherTurmas() {
        const sel = $("solTurma");
        if (!sel) return;
        const atual = sel.value;

        const todos = horariosSolicitaveis();
        sel._todos = todos;

        const minhas = new Set(disciplinasProfessor.flatMap(d => [...d.turmas].map(t => `${d.modalidade}|${t}`)));
        const contagem = new Map();
        todos.forEach(x => {
            if (bloqueado(x)) return;
            const k = `${x.modalidade}|${x.turma}`;
            contagem.set(k, (contagem.get(k) || 0) + 1);
        });

        const chaves = [...contagem.keys()].sort((a, b) => a.split("|")[1].localeCompare(b.split("|")[1], "pt-BR"));
        const opcao = k => {
            const [mod, turma] = k.split("|");
            const n = contagem.get(k);
            return `<option value="${esc(k)}" ${k === atual ? "selected" : ""}>${esc(turma)} · ${mod === "SUPERIOR" ? "Superior" : "Integrado"} · ${n} ${n === 1 ? "vaga" : "vagas"}</option>`;
        };

        const doProf = chaves.filter(k => minhas.has(k));
        const outras = chaves.filter(k => !minhas.has(k));

        if (!chaves.length) {
            sel.innerHTML = `<option value="">Nenhuma aula vaga nas próximas 3 semanas</option>`;
            sel.disabled = true;
        } else {
            sel.disabled = false;
            sel.innerHTML = `<option value="">Escolha a turma</option>` +
                (doProf.length ? `<optgroup label="Minhas turmas">${doProf.map(opcao).join("")}</optgroup>` : "") +
                (outras.length ? `<optgroup label="${doProf.length ? "Outras turmas" : "Turmas"}">${outras.map(opcao).join("")}</optgroup>` : "");
        }

        preencherAulas();
    }

    // 2) aulas vagas da turma escolhida (início do pedido)
    function preencherAulas() {
        const sel = $("solHorario");
        const chave = $("solTurma").value;
        const atual = sel.value;

        if (!chave) {
            sel.innerHTML = `<option value="">Escolha a turma primeiro</option>`;
            sel.disabled = true;
            sel._lista = [];
            $("solContagem").textContent = "";
            preencherQuantidade();
            return;
        }

        const [mod, turma] = chave.split("|");
        const daTurma = ($("solTurma")._todos || []).filter(x => x.modalidade === mod && x.turma === turma);
        sel._daTurma = daTurma;
        sel._lista = daTurma;

        let html = `<option value="">Escolha a aula vaga</option>`;
        let grupo = null;
        let livres = 0;

        daTurma.forEach((x, i) => {
            const nomeGrupo = `${NOMES_LONGOS[paraData(x.data).getDay()]}, ${x.data}`;
            if (nomeGrupo !== grupo) {
                if (grupo) html += `</optgroup>`;
                html += `<optgroup label="${esc(nomeGrupo)}">`;
                grupo = nomeGrupo;
            }
            const oc = bloqueado(x);
            const outro = ocupados.get(`${x.data}|${x.horario}|${x.turma}`);
            let extra = "";
            if (oc?.situacao === "Aprovada") extra = " (já concedida)";
            else if (oc?.meu) extra = " (você já pediu)";
            else if (outro) extra = " (outro pedido em análise)";
            if (!oc) livres++;
            html += `<option value="${i}" ${oc ? "disabled" : ""} ${String(i) === atual ? "selected" : ""}>${esc(x.horario.replace(/\s*-\s*/, "–") + " · " + x.tipo + extra)}</option>`;
        });
        if (grupo) html += `</optgroup>`;

        sel.innerHTML = html;
        sel.disabled = false;
        $("solContagem").textContent = `${livres} ${livres === 1 ? "aula vaga" : "aulas vagas"} nesta turma até ${new Date(Date.now() + DIAS_A_FRENTE * 864e5).toLocaleDateString("pt-BR")}.`;

        // disciplina que o professor dá nesta turma
        const naTurma = disciplinasProfessor.filter(d => d.modalidade === mod && d.turmas.has(turma));
        if (naTurma.length && !$("solDisciplina").dataset.escolhidaPeloUsuario) {
            $("solDisciplina").value = naTurma[0].disciplina;
            alternarOutra();
        }

        preencherQuantidade();
    }

    // 3) quantas aulas seguidas (só o que está livre em sequência)
    function preencherQuantidade() {
        const selQ = $("solQuantidade");
        const selH = $("solHorario");
        const inicio = selH._lista?.[Number(selH.value)];

        if (!inicio || selH.value === "") {
            selQ.innerHTML = `<option value="1">1 aula</option>`;
            selQ.disabled = true;
            $("solSequencia").textContent = "";
            return;
        }

        const seq = sequenciaLivre(inicio, selH._daTurma || []);
        const atual = Number(selQ.value) || 1;
        selQ.innerHTML = seq.map((x, i) => {
            const n = i + 1;
            const fim = String(x.horario).split("-")[1]?.trim() || "";
            return `<option value="${n}" ${n === Math.min(atual, seq.length) ? "selected" : ""}>${n} ${n === 1 ? "aula" : "aulas seguidas"} (até ${esc(fim)})</option>`;
        }).join("");
        selQ.disabled = seq.length === 1;
        selQ._seq = seq;
        mostrarSequencia();
    }

    function mostrarSequencia() {
        const selQ = $("solQuantidade");
        const seq = (selQ._seq || []).slice(0, Number(selQ.value) || 1);
        const total = selQ._seq?.length || 1;
        $("solSequencia").textContent = seq.length
            ? (total === 1
                ? "Só esta aula está livre em sequência neste turno."
                : `Aulas: ${seq.map(x => x.horario.replace(/\s*-\s*/, "–") + (x.tipo === "Horário vago" ? "" : ` (${x.tipo.toLowerCase()})`)).join(", ")}.`)
            : "";
    }

    // mantém o nome antigo (o restante do arquivo chama preencherHorarios)
    function preencherHorarios() { preencherTurmas(); }

    async function enviarSolicitacao(e) {
        e.preventDefault();
        const selH = $("solHorario");
        const inicio = selH._lista?.[Number(selH.value)];
        const qtd = Number($("solQuantidade").value) || 1;
        const disciplina = disciplinaEscolhida();
        const observacao = $("solObservacao").value.trim();

        mostrarErro("solErro", "");
        if (!$("solTurma").value) { mostrarErro("solErro", "Escolha a turma."); $("solTurma").focus(); return; }
        if (!inicio || selH.value === "") { mostrarErro("solErro", "Escolha a aula vaga."); selH.focus(); return; }
        if (!disciplina) {
            mostrarErro("solErro", $("solDisciplina").value === OUTRA ? "Digite o nome da disciplina." : "Escolha a disciplina que vai ministrar.");
            ($("solDisciplina").value === OUTRA ? $("solDisciplinaOutra") : $("solDisciplina")).focus();
            return;
        }

        const itens = sequenciaLivre(inicio, selH._daTurma || []).slice(0, qtd).map(x => ({
            modalidade: x.modalidade, turma: x.turma, data: x.data, horario: x.horario, tipo: x.tipo, naGrade: x.naGrade
        }));

        // turno de PRD/PGD: pode pedir, mas o professor confirma e o DAPE fica sabendo
        let obsFinal = observacao;
        const emPrd = typeof pp_avisoPedido === "function" ? pp_avisoPedido(sessao?.nome, itens) : null;
        if (emPrd) {
            const ok = window.confirm(`Atenção: esta aula cai no seu turno de ${emPrd}.\n\nDeseja pedir mesmo assim? O DAPE verá esta indicação no pedido.`);
            if (!ok) { $("solHorario").focus(); return; }
            obsFinal = `[Em turno de ${emPrd}] ${observacao}`.trim();
        }

        const botao = $("solEnviar");
        botao.disabled = true;
        botao.textContent = "Enviando…";

        const r = await api("solicitar", { itens, disciplina, observacao: obsFinal });

        botao.disabled = false;
        botao.textContent = "Enviar solicitação";

        if (!r.ok) { mostrarErro("solErro", r.erro); return; }

        const criadas = r.criadas?.length || 0;
        if (!criadas) {
            mostrarErro("solErro", `Não foi possível pedir: ${r.recusadas?.[0]?.motivo || "horário indisponível"}.`);
            await consultarNovidades(true);
            return;
        }

        // limpa o formulário, mas mantém a turma para pedir outras aulas nela
        const turma = $("solTurma").value;
        $("formSolicitar").reset();
        delete $("solDisciplina").dataset.escolhidaPeloUsuario;
        alternarOutra();
        $("solTurma").value = turma;

        let msg = criadas === 1 ? "Solicitação enviada." : `Solicitação de ${criadas} aulas seguidas enviada.`;
        if (r.recusadas?.length) msg += ` ${r.recusadas.length} ${r.recusadas.length === 1 ? "aula ficou" : "aulas ficaram"} de fora (${r.recusadas[0].motivo.toLowerCase()}).`;
        msg += " O DAPE foi avisado por e-mail.";
        mostrarToast(msg);
        avisar(msg);
        await consultarNovidades(true);
    }

    const CLASSE_SITUACAO = { Pendente: "pendente", Aprovada: "aprovada", Recusada: "recusada", Cancelada: "cancelada" };

    function cartaoSolicitacao(s, modo) {
        const dt = paraData(s.data);
        const dia = dt ? `${["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][dt.getDay()]}, ${s.data}` : s.data;
        const novo = modo === "minhas" && !s.vista && s.situacao !== "Pendente" && s.situacao !== "Cancelada";

        let acoes = "";
        if (modo === "minhas" && s.situacao === "Pendente") {
            acoes = `<button type="button" class="sol-btn" data-cancelar="${esc(s.id)}">Cancelar pedido</button>`;
        }
        if (modo === "dape" && s.situacao === "Pendente") {
            acoes = `
                <label class="campo sol-resposta">
                    <span class="campo-rotulo">Resposta ao professor (opcional)</span>
                    <input type="text" maxlength="300" data-resposta="${esc(s.id)}" placeholder="Ex.: aprovado, usar a sala 12">
                </label>
                <div class="sol-decisao">
                    <button type="button" class="sol-btn sol-aprovar" data-decidir="Aprovada" data-id="${esc(s.id)}">Aprovar</button>
                    <button type="button" class="sol-btn sol-recusar" data-decidir="Recusada" data-id="${esc(s.id)}">Recusar</button>
                </div>`;
        }

        return `
            <li class="sol-cartao sol-${CLASSE_SITUACAO[s.situacao] || "pendente"}${novo ? " sol-novo" : ""}">
                <div class="sol-topo">
                    <span class="sol-situacao">${esc(s.situacao)}</span>
                    ${novo ? `<span class="sol-etiqueta-novo">Nova resposta</span>` : ""}
                    <span class="sol-id">Pedido ${esc(s.id)}</span>
                </div>
                <p class="sol-quando"><strong>${esc(dia)}</strong> · ${esc(s.horario)}</p>
                ${s.totalPedido > 1 ? `<p class="sol-parte">Aula ${esc(s.parte)} de ${esc(s.totalPedido)} do mesmo pedido (aulas seguidas)</p>` : ""}
                <p class="sol-onde">${esc(s.turma)} <span class="sol-mod">(${esc(s.modalidade)})</span> · ${esc(s.tipo)}</p>
                <p class="sol-disc">Disciplina: <strong>${esc(s.disciplina)}</strong></p>
                ${modo === "dape" ? `<p class="sol-prof">Professor(a): <strong>${esc(s.professor)}</strong> · SIAPE ${esc(s.siape)}</p>` : ""}
                ${s.observacao ? `<p class="sol-obs">Observação: ${esc(s.observacao)}</p>` : ""}
                ${s.situacao !== "Pendente" && s.decididaPor ? `<p class="sol-decidida">${esc(s.situacao)} por ${esc(s.decididaPor)} em ${esc(s.decididaEm)}</p>` : ""}
                ${s.resposta ? `<p class="sol-resposta-texto">Resposta do DAPE: ${esc(s.resposta)}</p>` : ""}
                ${acoes}
            </li>`;
    }

    let cacheMinhas = [];
    let cacheDape = [];
    let filtroDape = "pendentes";

    async function consultarNovidades(forcar) {
        if (!sessao) return;
        if (!forcar && Date.now() - ultimaConsulta < 30000) return;
        ultimaConsulta = Date.now();

        const [m, o, d] = await Promise.all([
            api("minhas"),
            api("ocupados"),
            ehDape() ? api("listar", { filtro: filtroDape }) : Promise.resolve(null)
        ]);

        if (m?.ok) cacheMinhas = m.solicitacoes || [];
        if (o?.ok) ocupados = new Map((o.ocupados || []).map(x => [x.chave, x]));
        if (d?.ok) cacheDape = d.solicitacoes || [];

        const novas = m?.ok ? m.respostasNovas : 0;
        const pendentesDape = ehDape() ? cacheDape.filter(x => x.situacao === "Pendente").length : 0;
        window.atualizarSelosRestritos?.({ respostas: novas, pendentes: pendentesDape });

        if (novas && document.querySelector(".tab-content.active")?.id !== "solicitacoes" && !$("dialogoSenha")?.open) {
            mostrarToast(novas === 1 ? "Você tem 1 resposta nova do DAPE." : `Você tem ${novas} respostas novas do DAPE.`,
                { texto: "Ver", acao: () => window.abrirAba("solicitacoes", $("aba-solicitacoes")) });
        }

        if (document.querySelector(".tab-content.active")?.id === "solicitacoes") desenharListas();
    }

    // pedido mais recente primeiro; dentro do pedido, aula 1, 2, 3...
    function ordenarPorPedido(lista) {
        return [...lista].sort((a, b) =>
            String(b.pedido || b.id).localeCompare(String(a.pedido || a.id)) || (a.parte || 1) - (b.parte || 1));
    }

    function desenharListas() {
        cacheMinhas = ordenarPorPedido(cacheMinhas);
        cacheDape = ordenarPorPedido(cacheDape);
        const minhas = $("listaMinhas");
        if (minhas) {
            minhas.innerHTML = cacheMinhas.length
                ? cacheMinhas.map(s => cartaoSolicitacao(s, "minhas")).join("")
                : `<li class="sol-vazio">Você ainda não fez solicitações.</li>`;
        }

        const dape = $("listaDape");
        if (dape) {
            dape.innerHTML = cacheDape.length
                ? cacheDape.map(s => cartaoSolicitacao(s, "dape")).join("")
                : `<li class="sol-vazio">${filtroDape === "pendentes" ? "Nenhuma solicitação aguardando decisão." : "Nenhuma solicitação registrada."}</li>`;
        }

        preencherHorarios();

        // marca respostas como vistas depois de mostrar
        if (cacheMinhas.some(s => !s.vista && s.situacao !== "Pendente" && s.situacao !== "Cancelada")) {
            setTimeout(() => api("marcarVistas").then(() => {
                cacheMinhas = cacheMinhas.map(s => ({ ...s, vista: true }));
                window.atualizarSelosRestritos?.({ respostas: 0 });
            }), 4000);
        }
    }

    async function renderSolicitacoes() {
        const sec = $("solicitacoes");
        if (!sec || !sessao) return;
        $("solNomeProfessor").textContent = sessao.nome;
        carregarDisciplinasProfessor();
        preencherDisciplinas();

        $("painelDape").hidden = !ehDape();
        desenharListas();
        await consultarNovidades(true);
    }

    async function cliqueListas(e) {
        const cancelar = e.target.closest("[data-cancelar]");
        if (cancelar) {
            if (!confirm("Cancelar este pedido?")) return;
            const r = await api("cancelar", { id: cancelar.dataset.cancelar });
            mostrarToast(r.ok ? "Pedido cancelado." : r.erro);
            await consultarNovidades(true);
            return;
        }

        const decidir = e.target.closest("[data-decidir]");
        if (decidir) {
            const id = decidir.dataset.id;
            const decisao = decidir.dataset.decidir;
            const resposta = document.querySelector(`[data-resposta="${CSS.escape(id)}"]`)?.value || "";
            decidir.disabled = true;
            const r = await api("decidir", { id, decisao, resposta });
            if (!r.ok) { mostrarToast(r.erro); decidir.disabled = false; }
            else {
                const extra = r.recusadasAutomaticamente ? ` ${r.recusadasAutomaticamente} outro(s) pedido(s) do mesmo horário foram recusados automaticamente.` : "";
                mostrarToast(`Solicitação ${decisao.toLowerCase()}.${extra}`);
                avisar(`Solicitação ${decisao.toLowerCase()}.`);
            }
            await consultarNovidades(true);
        }
    }

    // -----------------------------------------------------
    // Mensagem rápida (toast)
    // -----------------------------------------------------
    function mostrarToast(texto, botao) {
        let t = $("toastRestrito");
        if (!t) {
            t = document.createElement("div");
            t.id = "toastRestrito";
            t.className = "toast";
            t.setAttribute("role", "status");
            t.setAttribute("aria-live", "polite");
            document.body.appendChild(t);
        }
        t.innerHTML = `<span>${esc(texto)}</span>${botao ? `<button type="button">${esc(botao.texto)}</button>` : ""}`;
        if (botao) t.querySelector("button").onclick = () => { t.hidden = true; botao.acao(); };
        t.hidden = false;
        clearTimeout(t._timer);
        t._timer = setTimeout(() => { t.hidden = true; }, botao ? 9000 : 5000);
    }

    // -----------------------------------------------------
    // Início
    // -----------------------------------------------------
    function iniciar() {
        protegerAbas();

        $("btnEntrar")?.addEventListener("click", e => {
            e.stopPropagation();
            if (sessao) alternarMenuUsuario();
            else abrirLogin();
        });

        document.addEventListener("click", e => {
            if (!e.target.closest("#menuUsuario") && !e.target.closest("#btnEntrar")) fecharMenuUsuario();
        });
        document.addEventListener("keydown", e => {
            if (e.key === "Escape") fecharMenuUsuario();
        });

        $("menuUsuario")?.addEventListener("click", e => {
            const b = e.target.closest("button[data-menu]");
            if (!b) return;
            fecharMenuUsuario();
            if (b.dataset.menu === "solicitacoes") window.abrirAba("solicitacoes", $("aba-solicitacoes"));
            if (b.dataset.menu === "senha") abrirTrocaSenha(false);
            if (b.dataset.menu === "sair") sair();
        });

        $("formLogin")?.addEventListener("submit", enviarLogin);
        $("formSenha")?.addEventListener("submit", enviarSenha);
        $("formSolicitar")?.addEventListener("submit", enviarSolicitacao);

        document.querySelectorAll("[data-fechar-dialogo]").forEach(b =>
            b.addEventListener("click", () => fecharDialogo(b.dataset.fecharDialogo)));

        // troca obrigatória não pode ser fechada com Esc
        $("dialogoSenha")?.addEventListener("cancel", e => {
            if ($("dialogoSenha").dataset.obrigatoria === "1") e.preventDefault();
        });

        document.querySelectorAll("[data-mostrar-senha]").forEach(b => b.addEventListener("click", () => {
            const campo = $(b.dataset.mostrarSenha);
            const mostrar = campo.type === "password";
            campo.type = mostrar ? "text" : "password";
            b.setAttribute("aria-pressed", String(mostrar));
            b.textContent = mostrar ? "Ocultar" : "Mostrar";
        }));

        $("solTurma")?.addEventListener("change", () => { delete $("solDisciplina").dataset.escolhidaPeloUsuario; preencherAulas(); });
        $("solHorario")?.addEventListener("change", preencherQuantidade);
        $("solQuantidade")?.addEventListener("change", mostrarSequencia);
        $("solDisciplina")?.addEventListener("change", () => {
            $("solDisciplina").dataset.escolhidaPeloUsuario = "1";
            alternarOutra();
            if ($("solDisciplina").value === OUTRA) $("solDisciplinaOutra").focus();
        });

        $("listaMinhas")?.addEventListener("click", cliqueListas);
        $("listaDape")?.addEventListener("click", cliqueListas);

        document.querySelectorAll("[data-filtro-dape]").forEach(b => b.addEventListener("click", async () => {
            filtroDape = b.dataset.filtroDape;
            document.querySelectorAll("[data-filtro-dape]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
            await consultarNovidades(true);
        }));

        // confere respostas/pedidos novos a cada 3 min (só com a aba visível)
        setInterval(() => {
            if (sessao && !document.hidden && Date.now() - ultimaConsulta >= ATUALIZAR_MS) consultarNovidades(true);
        }, 20000);

        window.abrirLoginRestrito = abrirLogin;
        window.sairAreaRestrita = sair;
        window.apiAreaRestrita = api;          // outros módulos (PRD/PGD, cobranças)
        window.abrirTrocaSenhaRestrita = () => abrirTrocaSenha(false);
        window.sessaoRestrita = () => sessao;

        restaurarSessao();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
    else iniciar();

})();
