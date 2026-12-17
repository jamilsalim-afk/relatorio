/* =====================================================
   pacotes.js — PACOTES DE RELATÓRIOS POR E-MAIL (v21)

   • PROFESSOR: um e-mail com todos os relatórios dele:
       – Relatório de Disciplina (cada disciplina/turma/período)
       – Carga horária oficial
   • COORDENAÇÃO: um e-mail por curso com:
       – Relatório de Turma (todas as turmas vigentes do curso)
       – Débitos do curso
   • DAPE recebe cópia de tudo (COPIA_PACOTES no Codigo.gs)
     e um resumo no fim.

   Os PDFs são EXATAMENTE os mesmos do site: este arquivo
   chama os mesmos geradores e só "captura" o PDF em vez de
   baixar. O envio é feito pelo Apps Script.

   Automático (v23): o robô (GitHub Actions, pasta robo/) acorda de
   segunda a sexta às 7h07 (Cacoal) e chama
   enviarPacotesDeRelatorios({ alvo: "todos", automatico: true }).
   O envio só sai no primeiro dia útil da semana (feriado na segunda
   → terça...) e se a semana relatada teve dia letivo.

   CUMULATIVO (v22, pedido nº 75): os Relatórios de Disciplina e
   de Turma do pacote trazem as aulas do início do período até o
   DOMINGO ANTERIOR ao envio; a cada semana o relatório aumenta.
   Os relatórios em si não mudam: só as aulas posteriores ao
   corte ficam de fora enquanto o PDF do pacote é gerado.
===================================================== */

const PAC = { rodando: false };

/* ---------- captura: pdf.save() vira anexo ---------- */
function pac_instalarCaptura() {
    if (!window.jspdf || window.jspdf.__capturaInstalada) return;
    const Orig = window.jspdf.jsPDF;
    function Capturavel(...a) {
        const doc = new Orig(...a);
        const salvar = doc.save.bind(doc);
        doc.save = function (nome, ...r) {
            if (window.__capturaPDF) {
                const arq = String(nome || "relatorio").replace(/[\\/:*?"<>|]+/g, "-");
                window.__capturaPDF.push({ nome: /\.pdf$/i.test(arq) ? arq : arq + ".pdf", base64: doc.output("datauristring").split(",")[1] });
                return doc;
            }
            return salvar(nome, ...r);
        };
        return doc;
    }
    Capturavel.API = Orig.API;
    Object.setPrototypeOf(Capturavel, Orig);
    window.jspdf.jsPDF = Capturavel;
    window.jspdf.__capturaInstalada = true;
}

async function pac_capturar(gerar) {
    pac_instalarCaptura();
    window.__capturaPDF = [];
    try { await gerar(); } finally { }
    const arquivos = window.__capturaPDF;
    window.__capturaPDF = null;
    return arquivos;
}

const pac_espera = (ms = 0) => new Promise(r => setTimeout(r, ms));

/* ---------- corte semanal: domingo anterior ao envio ---------- */
function pac_dataCorte(hoje = new Date()) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    d.setDate(d.getDate() - (d.getDay() === 0 ? 7 : d.getDay()));   // domingo anterior (nunca o próprio dia)
    return d;
}
function pac_dataBR(d) { return d.toLocaleDateString("pt-BR"); }
function pac_ate(dataBR, corte) {
    const [dd, mm, aa] = String(dataBR || "").split("/").map(Number);
    if (!aa) return false;
    return new Date(aa, mm - 1, dd) <= corte;
}
// gera com BASE_GERAL limitada ao corte e devolve tudo ao normal depois
async function pac_comCorte(corte, gerar) {
    if (!corte) return gerar();
    const original = BASE_GERAL;
    const filtrada = original.filter(a => !a.data || pac_ate(a.data, corte));
    BASE_GERAL = filtrada;                       // BASE_GERAL é "let" global (config.js)
    try { return await gerar(); }
    finally { if (BASE_GERAL === filtrada) BASE_GERAL = original; }   // se o monitor recarregou, fica o novo
}

/* ---------- quem recebe o quê ---------- */
function pac_nomeCompleto(prof) {
    const k = typeof ch_prof === "function" ? ch_prof(prof) : normalizarTexto(prof);
    return (listaProfessores || []).find(n => (typeof ch_prof === "function" ? ch_prof(n) : normalizarTexto(n)) === k) || null;
}

// { "Nome Completo": [{turma, disciplina, periodo}] }
function pac_disciplinasPorProfessor(corte = null) {
    const mapa = {};
    BASE_GERAL.forEach(a => {
        if (!a.valor || !a.data || !ehAulaValida(a.valor)) return;
        if (corte && !pac_ate(a.data, corte)) return;   // só disciplinas com aula até o corte
        const prof = pac_nomeCompleto(obterProfessorRelatorio(a.valor));
        if (!prof) return;
        const disciplina = obterDisciplinaRelatorio(a.valor);
        const periodo = obterPeriodoRelatorio(a.data, a.modalidade);
        const k = `${a.turma}|||${disciplina}|||${periodo}`;
        (mapa[prof] = mapa[prof] || new Map()).set(k, { turma: a.turma, disciplina, periodo });
    });
    const saida = {};
    Object.keys(mapa).sort((a, b) => a.localeCompare(b, "pt-BR")).forEach(p => {
        saida[p] = [...mapa[p].values()].sort((x, y) =>
            x.disciplina.localeCompare(y.disciplina, "pt-BR") || x.turma.localeCompare(y.turma, "pt-BR") || String(x.periodo).localeCompare(String(y.periodo)));
    });
    return saida;
}

// turmas com aula no semestre atual cujo nome contém o curso
function pac_turmasVigentes(curso) {
    const c = normalizarTexto(curso);
    const hoje = new Date();
    const semHoje = typeof semestreDaDataHorario === "function" ? semestreDaDataHorario(hoje.toLocaleDateString("pt-BR")) : 1;
    const ano = String(hoje.getFullYear());
    const set = new Set();
    BASE_GERAL.forEach(a => {
        if (!a.turma || !a.data || !normalizarTexto(a.turma).includes(c)) return;
        if (!a.valor || !ehAulaValida(a.valor)) return;
        if (!a.data.endsWith(ano) && typeof anoSelecionado !== "undefined" && String(anoSelecionado) === ano) return;
        if (typeof semestreDaDataHorario === "function" && semestreDaDataHorario(a.data) !== semHoje) return;
        set.add(a.turma);
    });
    return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/* ---------- geração (mesmos geradores do site) ---------- */
async function pac_pdfsProfessor(prof, itens, corte) {
    return pac_capturar(async () => {
      await pac_comCorte(corte, async () => {
        for (const it of itens) {
            Relatorio.tipo = "disciplina";
            Relatorio.professor = "";
            Relatorio.turma = it.turma;
            Relatorio.disciplina = it.disciplina;
            Relatorio.periodo = it.periodo;
            window.gerarRelatorio();
            await pac_espera();
            window.exportarRelatorioAcademicoPDF();
            // nome único por disciplina/turma/período (anexos com o mesmo nome se confundem)
            const ult = window.__capturaPDF[window.__capturaPDF.length - 1];
            if (ult) ult.nome = `DISCIPLINA ${it.disciplina} - ${it.turma}${it.periodo === "ANUAL" ? "" : ` - ${it.periodo}o SEMESTRE`}.pdf`.replace(/[\\/:*?"<>|]+/g, "-");
        }
      });
        Relatorio.tipo = "ch";
        Relatorio.professor = prof;
        await window.gerarRelatorioCH();
        await pac_espera();
        exportarRelatorioCHPDF();
    });
}

async function pac_pdfsCoordenacao(curso, debitos, corte) {
    const turmas = pac_turmasVigentes(curso);
    const arquivos = await pac_capturar(async () => {
      await pac_comCorte(corte, async () => {
        for (const t of turmas) {
            Relatorio.tipo = "turma";
            Relatorio.professor = "";
            Relatorio.disciplina = "";
            Relatorio.periodo = "";
            Relatorio.turma = t;
            window.gerarRelatorio();
            await pac_espera();
            window.exportarRelatorioAcademicoPDF();
            const ult = window.__capturaPDF[window.__capturaPDF.length - 1];
            if (ult) ult.nome = `TURMA ${t}.pdf`.replace(/[\\/:*?"<>|]+/g, "-");
        }
      });
        const c = normalizarTexto(curso);
        const linhas = debitos.linhas.filter(x => normalizarTexto(x.l.turma).includes(c));
        if (linhas.length) exportarPainelDebitosPDF({ linhas, semanasPorProf: debitos.semanasPorProf }, `Débitos do curso ${curso}`, `DEBITOS DO CURSO ${curso}`);
    });
    return { arquivos, turmas };
}

/* ---------- dia do envio automático (v23, pedido nº 85) ----------
   O robô acorda de segunda a sexta às 7h07 e só envia se:
   1) hoje é dia útil (segunda a sexta, fora dos feriados cadastrados);
   2) hoje é o PRIMEIRO dia útil da semana (feriado na segunda → terça...);
   3) a semana relatada (segunda a domingo anteriores) teve dia letivo
      pelo calendário cadastrado (planilha DATAS) — em férias e recesso,
      nada é enviado; a última semana letiva ainda é enviada. */
function pac_br(d) { return d.toLocaleDateString("pt-BR"); }
function pac_diaUtil(d) {
    const wd = d.getDay();
    return wd >= 1 && wd <= 5 && !(typeof isFeriado === "function" && isFeriado(pac_br(d)));
}
function pac_nomeFeriado(d) {
    const t = pac_br(d);
    const desc = typeof DESCRICAO_FERIADO !== "undefined" ? DESCRICAO_FERIADO[t] : "";
    return desc ? ` (${desc})` : "";
}
function pac_diaLetivo(d) {
    const t = pac_br(d), wd = d.getDay();
    if (typeof isFeriado === "function" && isFeriado(t)) return false;
    if (wd === 0) return false;
    // sábado letivo de qualquer modalidade (Integrado ou Superior)
    if (wd === 6 && !(typeof SABADOS_OFICIAIS !== "undefined" && SABADOS_OFICIAIS && Object.prototype.hasOwnProperty.call(SABADOS_OFICIAIS, t))) return false;
    // calendário cadastrado (semestres do Integrado e do Superior) do mesmo ano
    const cal = typeof CALENDARIO_LETIVO !== "undefined" ? CALENDARIO_LETIVO : {};
    const sems = Object.values(cal).flatMap(m => (m && m.semestres) || [])
        .map(s => ({ ini: pac_dataDe(s.inicio), fim: pac_dataDe(s.fim) }))
        .filter(s => s.ini && s.fim && s.ini.getFullYear() === d.getFullYear());
    if (sems.length) return sems.some(s => d >= s.ini && d <= s.fim);
    // sem calendário daquele ano: vale ter aula no horário
    return BASE_GERAL.some(a => a.data === t && ehAulaValida(a.valor));
}
function pac_dataDe(br) {
    const [d, m, a] = String(br || "").split("/").map(Number);
    return a ? new Date(a, m - 1, d) : null;
}
function pac_deveEnviarHoje(agora = new Date()) {
    const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    const corte = pac_dataCorte(hoje);
    if (hoje.getDay() === 0 || hoje.getDay() === 6) return { enviar: false, motivo: `${pac_br(hoje)} é fim de semana`, corte };
    const segunda = new Date(hoje); segunda.setDate(hoje.getDate() - (hoje.getDay() - 1));
    for (let d = new Date(segunda); d < hoje; d.setDate(d.getDate() + 1)) {
        if (pac_diaUtil(d)) return { enviar: false, motivo: `o envio desta semana já foi feito em ${pac_br(d)} (primeiro dia útil)`, corte };
    }
    if (!pac_diaUtil(hoje)) return { enviar: false, motivo: `${pac_br(hoje)} é feriado${pac_nomeFeriado(hoje)}; o envio fica para o próximo dia útil`, corte };
    const ini = new Date(corte); ini.setDate(corte.getDate() - 6);
    let letivo = false;
    for (let d = new Date(ini); d <= corte; d.setDate(d.getDate() + 1)) if (pac_diaLetivo(d)) { letivo = true; break; }
    if (!letivo) return { enviar: false, motivo: `a semana de ${pac_br(ini)} a ${pac_br(corte)} não teve dia letivo (férias ou recesso)`, corte };
    return { enviar: true, motivo: `${pac_br(hoje)} é o primeiro dia útil da semana`, corte };
}
window.pac_deveEnviarHoje = pac_deveEnviarHoje;

/* ---------- execução ---------- */
/* opções: { alvo: "todos" | {professor} | {curso}, modo: "enviar" | "baixar", aoProgredir(msg) } */
async function enviarPacotesDeRelatorios(op = {}) {
    if (PAC.rodando) return { ok: false, erro: "Já existe um envio em andamento." };
    const modo = op.modo || "enviar";
    const alvo = op.alvo || "todos";
    const log = m => { (op.aoProgredir || (() => {}))(m); console.log("[pacotes]", m); };
    const api = window.apiAreaRestrita;
    if (modo === "enviar" && typeof api !== "function") return { ok: false, erro: "Área restrita não configurada." };

    // envio automático (robô): confere feriado, primeiro dia útil e calendário letivo
    if (op.automatico && !op.forcar) {
        const dia = pac_deveEnviarHoje();
        if (!dia.enviar) { log(`Sem envio hoje: ${dia.motivo}.`); return { ok: true, pulado: true, motivo: dia.motivo }; }
        log(`Envio automático: ${dia.motivo}.`);
    }

    PAC.rodando = true;
    const corte = op.corte === null ? null : (op.corte || pac_dataCorte());
    const ate = corte ? pac_dataBR(corte) : "";
    const resumo = { inicio: new Date().toLocaleString("pt-BR"), ate, professores: [], coordenacoes: [], semEmail: [], erros: [] };
    const container = document.getElementById("relatorioContainer");
    container?.classList.add("gerando-fora");

    try {
        log("Carregando designação e matriz…");
        await Promise.all([carregarDesignacao(), carregarMatriz()]);

        // ----- professores
        if (alvo === "todos" || alvo.professor) {
            const porProf = pac_disciplinasPorProfessor(corte);
            const nomes = alvo.professor ? [pac_nomeCompleto(alvo.professor) || alvo.professor] : Object.keys(porProf);
            for (const [i, prof] of nomes.entries()) {
                const itens = porProf[prof] || [];
                log(`Professor ${i + 1}/${nomes.length}: ${prof} (${itens.length} disciplina${itens.length === 1 ? "" : "s"})`);
                try {
                    const arquivos = await pac_pdfsProfessor(prof, itens, corte);
                    if (modo === "baixar") { pac_baixar(arquivos); resumo.professores.push(prof); continue; }
                    const r = await api("enviarPacote", { tipo: "professor", destino: prof, arquivos, ate,
                        disciplinas: itens.map(x => `${x.disciplina} – ${x.turma}${x.periodo === "ANUAL" ? "" : ` (${x.periodo}º sem.)`}`) });
                    if (r && r.ok) resumo.professores.push(prof);
                    else if (r && r.semEmail) resumo.semEmail.push(`Professor: ${prof}`);
                    else resumo.erros.push(`${prof}: ${(r && r.erro) || "falha no envio"}`);
                } catch (e) { resumo.erros.push(`${prof}: ${e.message || e}`); }
                await pac_espera(50);
            }
        }

        // ----- coordenações
        if (alvo === "todos" || alvo.curso) {
            let cursos = [];
            if (alvo.curso) cursos = [alvo.curso];
            else if (typeof api === "function") {
                const r = await api("coordenadores");
                cursos = (r && r.ok ? r.cursos : []) || [];
            }
            if (cursos.length) {
                log("Calculando os débitos de todos os professores…");
                const debitos = calcularLinhasDebitos();
                for (const [i, curso] of cursos.entries()) {
                    log(`Coordenação ${i + 1}/${cursos.length}: ${curso}`);
                    try {
                        const { arquivos, turmas } = await pac_pdfsCoordenacao(curso, debitos, corte);
                        if (!turmas.length) { resumo.erros.push(`${curso}: nenhuma turma vigente encontrada`); continue; }
                        if (modo === "baixar") { pac_baixar(arquivos); resumo.coordenacoes.push(curso); continue; }
                        const r = await api("enviarPacote", { tipo: "coordenacao", destino: curso, arquivos, turmas, ate });
                        if (r && r.ok) resumo.coordenacoes.push(curso);
                        else if (r && r.semEmail) resumo.semEmail.push(`Coordenação: ${curso}`);
                        else resumo.erros.push(`${curso}: ${(r && r.erro) || "falha no envio"}`);
                    } catch (e) { resumo.erros.push(`${curso}: ${e.message || e}`); }
                }
            } else if (alvo === "todos") {
                resumo.erros.push("Nenhuma coordenação cadastrada (aba Coordenadores).");
            }
        }

        // v22: etapas, balanço do calendário e conflitos de eventos no resumo do DAPE
        if (alvo === "todos" && typeof window.etp_resumoSemanal === "function") {
            try { Object.assign(resumo, await window.etp_resumoSemanal(corte)); } catch (e) { console.warn("Resumo de etapas:", e); }
        }
        resumo.fim = new Date().toLocaleString("pt-BR");
        if (modo === "enviar" && alvo === "todos") await api("resumoPacote", { resumo });
        log(`Concluído: ${resumo.professores.length} professores e ${resumo.coordenacoes.length} coordenações.` +
            (resumo.semEmail.length ? ` Sem e-mail: ${resumo.semEmail.length}.` : "") + (resumo.erros.length ? ` Erros: ${resumo.erros.length}.` : ""));
        return { ok: !resumo.erros.length, resumo };
    } finally {
        container?.classList.remove("gerando-fora");
        if (typeof limparTabelasRelatorio === "function") window.limparTabelasRelatorio();
        PAC.rodando = false;
    }
}
window.enviarPacotesDeRelatorios = enviarPacotesDeRelatorios;

// "Gerar e baixar para conferir": lista de links (o navegador bloqueia
// muitos downloads automáticos seguidos)
function pac_baixar(arquivos) {
    const lista = document.getElementById("pacLog");
    arquivos.forEach(a => {
        const bytes = Uint8Array.from(atob(a.base64), c => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        if (lista) lista.insertAdjacentHTML("beforeend",
            `<li class="pac-arquivo"><a href="${url}" download="${ch_esc(a.nome)}">${ch_esc(a.nome)}</a></li>`);
    });
}

/* ---------- tela (Relatórios → Pacotes de relatórios) ---------- */
function pac_tela() {
    let box = document.getElementById("pacotesTela");
    if (!box) {
        box = document.createElement("div");
        box.id = "pacotesTela";
        box.className = "pac-tela";
        document.getElementById("relatorioContainer").insertAdjacentElement("afterend", box);
    }
    return box;
}

async function gerarTelaPacotes() {
    const box = pac_tela();
    box.hidden = false;
    if (typeof cob_ehDape === "function" && !cob_ehDape()) {
        box.innerHTML = `<p class="ch-aviso">Os pacotes de relatórios são exclusivos do DAPE.</p>`; return;
    }
    const profs = Object.keys(pac_disciplinasPorProfessor());
    box.innerHTML = `
      <div class="rad-titulo"><strong>Pacotes de relatórios por e-mail</strong>
        <small>(envio automático no primeiro dia útil da semana, às 7h07)</small></div>
      <p class="rad-nota">Professor: Relatório de Disciplina de cada disciplina + Carga horária oficial.
        Coordenação: Relatório de Turma das turmas vigentes do curso + Débitos do curso. O DAPE recebe cópia de tudo
        e o resumo com as etapas atingidas. Os relatórios são cumulativos: aulas do início do período até
        <strong>${pac_dataBR(pac_dataCorte())}</strong> (domingo anterior).</p>
      <div class="pac-form">
        <label class="campo" for="pacAlvo"><span class="campo-rotulo">Para quem</span>
          <select id="pacAlvo">
            <option value="todos">Todos (${profs.length} professores e as coordenações)</option>
            <optgroup label="Só um professor">${profs.map(p => `<option value="p:${ch_esc(p)}">${ch_esc(p)}</option>`).join("")}</optgroup>
            <optgroup label="Só uma coordenação" id="pacCursos"></optgroup>
          </select>
        </label>
        <div class="comp-acoes">
          <button type="button" class="btn-secundario" id="pacBaixar">Gerar e baixar para conferir</button>
          <button type="button" class="btn-pdf" id="pacEnviar">Enviar por e-mail agora</button>
        </div>
      </div>
      <ol class="pac-log" id="pacLog" aria-live="polite"></ol>`;

    if (typeof window.apiAreaRestrita === "function") {
        const r = await window.apiAreaRestrita("coordenadores");
        const g = box.querySelector("#pacCursos");
        (r && r.ok ? r.cursos : []).forEach(c => g.insertAdjacentHTML("beforeend", `<option value="c:${ch_esc(c)}">${ch_esc(c)}</option>`));
    }

    const alvoEscolhido = () => {
        const v = box.querySelector("#pacAlvo").value;
        if (v.startsWith("p:")) return { professor: v.slice(2) };
        if (v.startsWith("c:")) return { curso: v.slice(2) };
        return "todos";
    };
    const logar = m => box.querySelector("#pacLog").insertAdjacentHTML("beforeend", `<li>${ch_esc(m)}</li>`);
    const rodar = async modo => {
        const alvo = alvoEscolhido();
        if (modo === "baixar" && alvo === "todos" && !confirm("Isto baixa todos os PDFs de todos os professores e coordenações (muitos arquivos). Continuar?")) return;
        if (modo === "enviar" && !confirm(alvo === "todos"
            ? "Enviar agora o pacote de relatórios para TODOS os professores e coordenações, com cópia para o DAPE?"
            : "Enviar agora o pacote de relatórios por e-mail, com cópia para o DAPE?")) return;
        box.querySelectorAll("button").forEach(b => b.disabled = true);
        box.querySelector("#pacLog").innerHTML = "";
        const r = await enviarPacotesDeRelatorios({ alvo, modo, aoProgredir: logar });
        if (!r.ok && r.erro) logar(r.erro);
        if (r.resumo) {
            r.resumo.semEmail.forEach(x => logar(`Sem e-mail cadastrado — ${x}`));
            r.resumo.erros.forEach(x => logar(`Erro — ${x}`));
        }
        box.querySelectorAll("button").forEach(b => b.disabled = false);
    };
    box.querySelector("#pacBaixar").onclick = () => rodar("baixar");
    box.querySelector("#pacEnviar").onclick = () => rodar("enviar");
}

(function instalarPacotes() {
    const sel = document.getElementById("selectTipoRelatorio");
    if (sel && !sel.querySelector('option[value="pacotes"]')) {
        sel.insertAdjacentHTML("beforeend", `<option value="pacotes">Pacotes de relatórios por e-mail (DAPE)</option>`);
    }
    const ajustar = () => {
        const o = document.querySelector('#selectTipoRelatorio option[value="pacotes"]');
        const dape = typeof cob_ehDape === "function" && cob_ehDape();
        if (o) { o.hidden = !dape; o.disabled = !dape; }
    };
    document.addEventListener("focusin", ajustar, true);
    document.addEventListener("click", ajustar, true);
    ajustar();

    const orig = { inicializar: window.inicializarRelatorio, gerar: window.gerarRelatorio };
    window.inicializarRelatorio = function () {
        const s = document.getElementById("selectTipoRelatorio");
        const tela = document.getElementById("pacotesTela");
        if (s.value !== "pacotes") { if (tela) tela.hidden = true; orig.inicializar(); return; }
        s.value = ""; orig.inicializar(); s.value = "pacotes";
        Relatorio.tipo = "pacotes";
        document.getElementById("relatorioPlaceholder").style.display = "none";
        gerarTelaPacotes();
    };
    window.gerarRelatorio = function () {
        if (Relatorio.tipo === "pacotes") return;
        orig.gerar();
    };
})();
