/* =====================================================
   cobrancas.js — COBRANÇA DE REGULARIZAÇÃO (item C)

   Só para quem tem perfil DAPE (qualquer membro do setor).
   • Relatório "Carga horária oficial": botão "Cobrar" nas
     disciplinas com débito ou aulas a repor.
   • Relatório "Painel de débitos": todas as disciplinas
     em débito do campus, com "Cobrar" e "última cobrança".
   • A mensagem vem pronta e pode ser editada; o envio vai
     pelo Apps Script ao professor, ao coordenador do curso
     e ao DAPE, com cópia para quem enviou, e fica registrado
     (aba Cobrancas + Log).
===================================================== */

const COB = { historico: null };

function cob_ehDape() {
    try {
        return document.body.classList.contains("perfil-dape") ||
            JSON.parse(sessionStorage.getItem("saga-sessao") || "null")?.perfil === "DAPE";
    } catch (e) { return false; }
}

function cob_nomeUsuario() {
    try { return JSON.parse(sessionStorage.getItem("saga-sessao") || "null")?.nome || ""; } catch (e) { return ""; }
}

async function cob_historico(forcar) {
    if (COB.historico && !forcar) return COB.historico;
    COB.historico = {};
    if (typeof window.apiAreaRestrita !== "function") return COB.historico;
    const r = await window.apiAreaRestrita("cobrancas");
    (r && r.ok ? r.cobrancas : []).forEach(c => {
        const k = [c.professor, c.disciplina, c.turma].map(normalizarTexto).join("|");
        COB.historico[k] = c.quando;                      // fica a mais recente (lista em ordem)
    });
    return COB.historico;
}

function cob_ultima(prof, disc, turma) {
    const k = [prof, disc, turma].map(normalizarTexto).join("|");
    return COB.historico ? COB.historico[k] : null;
}

function cob_mensagem(prof, l, semanas) {
    const inst = typeof INSTITUICAO !== "undefined" ? INSTITUICAO : { DEPARTAMENTO: "Departamento de Apoio ao Ensino", DEPARTAMENTO_SIGLA: "DAPE" };
    const hoje = new Date().toLocaleDateString("pt-BR");
    const linhas = [];
    if (l.ch !== null && l.ch !== undefined) linhas.push(`• Carga horária oficial: ${l.ch} aulas`);
    linhas.push(`• Aulas dadas até ${hoje}: ${l.dadas}${l.ch ? ` (${Math.round(l.dadas / l.ch * 100)}% da CH)` : ""}`);
    if (l.debito) linhas.push(`• Débito em relação à matriz: ${l.debito} aula${l.debito > 1 ? "s" : ""}${semanas.length ? ` (semanas de ${semanas.slice(0, 6).join(", ")}${semanas.length > 6 ? "…" : ""})` : ""}`);
    if (l.repostas) linhas.push(`• Reposições já feitas: ${l.repostas}`);
    if (l.aRepor) linhas.push(`• Aulas a repor: ${l.aRepor}`);
    if (l.saldo !== null && l.saldo < 0) linhas.push(`• Faltam ${-l.saldo} aula${l.saldo < -1 ? "s" : ""} no horário para fechar a CH oficial`);
    return `Prezado(a) professor(a) ${prof},

No acompanhamento da carga horária de ${typeof anoSelecionado !== "undefined" ? anoSelecionado : ""}, identificamos que a disciplina ${l.disciplina}, na turma ${l.turma}, está com aulas a regularizar:

${linhas.join("\n")}

Para não acumular no fim do ano, pedimos que combine a reposição com a coordenação do curso e o ${inst.DEPARTAMENTO_SIGLA} (por exemplo, pela solicitação de aula vaga no SAGA).

Atenciosamente,
${cob_nomeUsuario()}
${inst.DEPARTAMENTO} – ${inst.DEPARTAMENTO_SIGLA}`;
}

function cob_abrir(prof, l, semanas) {
    let dlg = document.getElementById("dialogoCobranca");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoCobranca";
        dlg.className = "a11y-dialogo dialogo-login dialogo-largo";
        dlg.setAttribute("aria-labelledby", "cobTitulo");
        document.body.appendChild(dlg);
    }
    const ultima = cob_ultima(prof, l.disciplina, l.turma);
    dlg.innerHTML = `
      <form method="dialog" id="formCobranca">
        <div class="a11y-cabeca">
          <h2 id="cobTitulo">Cobrar regularização</h2>
          <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button>
        </div>
        <div class="a11y-corpo cob-corpo">
          <p class="cob-para"><strong>Para:</strong> ${ch_esc(prof)}, coordenação do curso e DAPE <span class="cob-dica">(cópia para você)</span></p>
          ${ultima ? `<p class="ch-aviso" role="note">Última cobrança desta disciplina: ${ch_esc(ultima)}.</p>` : ""}
          <label class="campo" for="cobAssunto"><span class="campo-rotulo">Assunto</span>
            <input id="cobAssunto" class="campo-texto" maxlength="160" value="Regularização de aulas: ${ch_esc(l.disciplina)} – ${ch_esc(l.turma)}">
          </label>
          <label class="campo" for="cobTexto"><span class="campo-rotulo">Mensagem (pode editar)</span>
            <textarea id="cobTexto" class="campo-texto cob-texto" rows="14"></textarea>
          </label>
          <p id="cobErro" class="msg-erro" role="alert" hidden></p>
          <div class="comp-acoes">
            <button type="submit" class="btn-pdf" id="cobEnviar">Enviar cobrança</button>
            <button type="button" class="btn-secundario" data-fechar>Cancelar</button>
          </div>
        </div>
      </form>`;
    dlg.querySelector("#cobTexto").value = cob_mensagem(prof, l, semanas);
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    dlg.querySelector("#formCobranca").onsubmit = async ev => {
        ev.preventDefault();
        const btn = dlg.querySelector("#cobEnviar"), err = dlg.querySelector("#cobErro");
        btn.disabled = true; btn.textContent = "Enviando…"; err.hidden = true;
        const r = await window.apiAreaRestrita("cobrar", {
            professor: prof, disciplina: l.disciplina, turma: l.turma,
            debito: String(l.aRepor || l.debito || (l.saldo < 0 ? -l.saldo : "")),
            assunto: dlg.querySelector("#cobAssunto").value,
            mensagem: dlg.querySelector("#cobTexto").value
        });
        btn.disabled = false; btn.textContent = "Enviar cobrança";
        if (!r || !r.ok) { err.textContent = (r && r.erro) || "Não foi possível enviar."; err.hidden = false; return; }
        dlg.close();
        await cob_historico(true);
        const aviso = `Cobrança enviada para ${r.enviados.length} e-mail${r.enviados.length > 1 ? "s" : ""}.` +
            (r.faltando && r.faltando.length ? ` Atenção: ${r.faltando.join("; ")}.` : "");
        window.avisarLeitor?.(aviso);
        alert(aviso);
        document.querySelectorAll(`[data-cob-ultima="${CSS.escape([prof, l.disciplina, l.turma].map(normalizarTexto).join("|"))}"]`)
            .forEach(e => e.textContent = `Cobrado em ${new Date().toLocaleDateString("pt-BR")}`);
    };
    dlg.showModal();
}

/* ---------- botão "Cobrar" no relatório de carga horária ---------- */
async function cob_marcarRelatorioCH() {
    if (!cob_ehDape()) return;
    const u = CH_ESTADO.ultimo;
    if (!u || u.tipo !== "ch") return;
    await cob_historico();
    const r = u.dados;
    document.querySelectorAll("#resumoCH .ch-tabela tbody tr").forEach(tr => {
        const disc = tr.querySelector('[data-rotulo="Disciplina"]')?.textContent.trim();
        const turma = tr.querySelector('[data-rotulo="Turma"]')?.textContent.trim();
        if (!disc || !turma) return;
        const l = r.lista.find(x => x.disciplina === disc && x.turma === turma);
        if (!l || !((l.aRepor || 0) > 0 || (l.saldo !== null && l.saldo < 0))) return;
        const sit = tr.querySelector('[data-rotulo="Situação"]');
        const sem = (r.semanasDebito || []).filter(w => w.disciplina === l.disciplina && w.turma === l.turma).map(w => w.semana);
        const ult = cob_ultima(r.professor, disc, turma);
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn-cobrar"; b.textContent = "Cobrar";
        b.setAttribute("aria-label", `Cobrar regularização de ${disc}, ${turma}`);
        b.onclick = () => cob_abrir(r.professor, l, sem);
        const info = document.createElement("small");
        info.className = "cob-ultima";
        info.dataset.cobUltima = [r.professor, disc, turma].map(normalizarTexto).join("|");
        info.textContent = ult ? `Cobrado em ${String(ult).split(" ")[0]}` : "";
        sit.append(" ", b, info);
    });
}

/* ---------- Painel de débitos (todas as disciplinas do campus) ---------- */
// usado pelo painel e pelo pacote mensal (débitos do curso)
function calcularLinhasDebitos() {
    const linhas = [];
    const semanasPorProf = {};
    [...new Set(listaProfessores || [])].forEach(prof => {
        const c = calcularCargaHoraria(prof);
        semanasPorProf[prof] = c.semanasDebito || [];
        c.lista.forEach(l => {
            const falta = Math.max(l.aRepor || 0, l.saldo !== null && l.saldo < 0 ? -l.saldo : 0);
            if (falta > 0) linhas.push({ prof, l, falta });
        });
    });
    linhas.sort((a, b) => b.falta - a.falta || a.prof.localeCompare(b.prof, "pt-BR"));
    return { linhas, semanasPorProf };
}

async function gerarPainelDebitos() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (!cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O painel de débitos é exclusivo do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Calculando os débitos de todos os professores…</div>`;
    await Promise.all([carregarDesignacao(), carregarMatriz(), cob_historico()]);
    await new Promise(r => setTimeout(r, 20));

    const { linhas, semanasPorProf } = calcularLinhasDebitos();
    window.COB_PAINEL = { linhas, semanasPorProf };

    if (!linhas.length) { box.innerHTML = `<p class="ch-aviso">Nenhuma disciplina em débito. 🎉</p>`; return; }

    box.innerHTML = `
      <div class="rad-titulo"><strong>Painel de débitos</strong> — ${linhas.length} disciplina${linhas.length > 1 ? "s" : ""} com aulas a regularizar
        <small>(maior débito primeiro)</small></div>
      <p class="rad-nota">Débito = aulas da matriz que não aconteceram (menos as reposições) ou aulas que faltam no horário para fechar a CH oficial; vale o maior dos dois.</p>
      <div class="table-responsive"><table class="rad-tabela-semestres ch-tabela">
        <thead><tr><th>Professor</th><th>Disciplina</th><th>Turma</th><th>CH oficial</th><th>Dadas</th><th>A regularizar</th><th>Cobrança</th></tr></thead>
        <tbody>${linhas.map((x, i) => {
            const ult = cob_ultima(x.prof, x.l.disciplina, x.l.turma);
            return `<tr>
              <td class="col-texto" data-rotulo="Professor">${ch_esc(x.prof)}</td>
              <td class="col-texto" data-rotulo="Disciplina">${ch_esc(x.l.disciplina)}</td>
              <td class="col-texto" data-rotulo="Turma">${ch_esc(x.l.turma)}</td>
              <td data-rotulo="CH oficial">${x.l.ch ?? "—"}</td>
              <td data-rotulo="Dadas">${x.l.dadas}</td>
              <td data-rotulo="A regularizar"><strong>${x.falta}</strong></td>
              <td class="col-texto" data-rotulo="Cobrança"><button type="button" class="btn-cobrar" data-i="${i}" aria-label="Cobrar regularização de ${ch_esc(x.l.disciplina)}, ${ch_esc(x.l.turma)}, ${ch_esc(x.prof)}">Cobrar</button>
                <small class="cob-ultima" data-cob-ultima="${[x.prof, x.l.disciplina, x.l.turma].map(normalizarTexto).join("|")}">${ult ? `Cobrado em ${String(ult).split(" ")[0]}` : ""}</small></td>
            </tr>`; }).join("")}</tbody></table></div>`;
    box.querySelectorAll(".btn-cobrar").forEach(b => b.onclick = () => {
        const x = linhas[Number(b.dataset.i)];
        const sem = (semanasPorProf[x.prof] || []).filter(w => w.disciplina === x.l.disciplina && w.turma === x.l.turma).map(w => w.semana);
        cob_abrir(x.prof, x.l, sem);
    });
    window.verificarRolagemTabelas?.();
}

function exportarPainelDebitosPDF(dados, subtitulo, nomeArquivo) {
    const p = dados || window.COB_PAINEL;
    if (!p || !p.linhas.length) { if (!dados) alert("Gere o painel antes de baixar o PDF."); return; }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const linhasCab = [`${subtitulo || "Disciplinas com aulas a regularizar"} | Posição em ${new Date().toLocaleDateString("pt-BR")}`];
    const topo = pdfCabecalho(pdf, "PAINEL DE DÉBITOS DE CARGA HORÁRIA", linhasCab, { margem: 10 });
    pdf.autoTable({
        startY: topo, theme: "grid",
        head: [["Professor", "Disciplina", "Turma", "CH", "Dadas", "A regularizar", "Última cobrança"]],
        body: p.linhas.map(x => [x.prof, x.l.disciplina, x.l.turma, x.l.ch ?? "—", x.l.dadas, x.falta,
            String(cob_ultima(x.prof, x.l.disciplina, x.l.turma) || "—").split(" ")[0]]),
        styles: { fontSize: 7.5, cellPadding: 1.3, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, halign: "center" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela },
        columnStyles: { 0: { halign: "left" }, 1: { halign: "left" }, 2: { halign: "left" }, 5: { fontStyle: "bold" } },
        margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior },
        didDrawPage: () => pdfCabecalho(pdf, "PAINEL DE DÉBITOS DE CARGA HORÁRIA", linhasCab, { margem: 10 })
    });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(nomeArquivo || "PAINEL DE DEBITOS");
}

(function instalarCobrancas() {
    // botão "Cobrar" depois de desenhar o relatório de carga horária
    const origCH = window.gerarRelatorioCH;
    if (typeof origCH === "function") {
        window.gerarRelatorioCH = async function (...a) {
            const r = await origCH.apply(this, a);
            try { await cob_marcarRelatorioCH(); } catch (e) { console.warn(e); }
            return r;
        };
    }

    const sel = document.getElementById("selectTipoRelatorio");
    if (sel && !sel.querySelector('option[value="debitos"]')) {
        sel.insertAdjacentHTML("beforeend", `<option value="debitos" data-so-dape>Painel de débitos (DAPE)</option>`);
    }
    // a opção só aparece para quem é do DAPE
    const ajustarOpcao = () => {
        const o = document.querySelector('#selectTipoRelatorio option[value="debitos"]');
        if (o) { o.hidden = !cob_ehDape(); o.disabled = !cob_ehDape(); }
    };
    document.addEventListener("click", ajustarOpcao, true);
    document.addEventListener("focusin", ajustarOpcao, true);
    ajustarOpcao();

    const orig = { inicializar: window.inicializarRelatorio, gerar: window.gerarRelatorio, exportar: window.exportarRelatorioAcademicoPDF };
    window.inicializarRelatorio = function () {
        const s = document.getElementById("selectTipoRelatorio");
        if (s.value !== "debitos") { orig.inicializar(); return; }
        s.value = ""; orig.inicializar(); s.value = "debitos";
        Relatorio.tipo = "debitos";
        document.getElementById("relatorioContainer").style.display = "block";
        document.getElementById("relatorioPlaceholder").style.display = "none";
        gerarPainelDebitos();
    };
    window.gerarRelatorio = function () {
        if (Relatorio.tipo === "debitos") { gerarPainelDebitos(); return; }
        orig.gerar();
    };
    window.exportarRelatorioAcademicoPDF = function () {
        if (Relatorio.tipo === "debitos") { exportarPainelDebitosPDF(); return; }
        orig.exportar();
    };
})();
