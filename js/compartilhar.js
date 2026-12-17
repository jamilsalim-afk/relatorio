/* =====================================================
   compartilhar.js — LINK E QR CODE POR TURMA (item D)

   • Cada turma tem um endereço próprio:
       .../?turma=1-A-AGROPECUÁRIA
     (com várias instituições: ...&inst=cacoal)
   • Botão "Link e QR Code" na aba Turmas: mostra o QR,
     copia o link e gera um cartaz em PDF para a porta
     da sala.
   • Ao abrir um link desses, o SAGA já vai direto para
     a turma, na semana atual.
===================================================== */

function linkDaTurma(turma) {
    // item H: com domínio próprio, o link usa o endereço público (config.js)
    const u = new URL((typeof SITE_PUBLICO === "string" && SITE_PUBLICO) ? SITE_PUBLICO : location.href);
    u.search = "";
    u.hash = "";
    u.searchParams.set("turma", turma);
    const inst = typeof instituicaoAtual === "function" ? instituicaoAtual() : null;
    if (inst && inst.sigla) u.searchParams.set("inst", inst.sigla);
    return u.toString();
}

function qrDataURL(texto, tamanhoModulo = 6) {
    if (typeof qrcode !== "function") return null;
    const qr = qrcode(0, "M");
    qr.addData(texto);
    qr.make();
    return qr.createDataURL(tamanhoModulo, 2);
}

function abrirCompartilharTurma() {
    const turma = document.getElementById("selectTurma")?.value;
    if (!turma) { window.avisarLeitor?.("Escolha uma turma primeiro."); return; }
    const link = linkDaTurma(turma);
    const img = qrDataURL(link);

    let dlg = document.getElementById("dialogoCompartilhar");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoCompartilhar";
        dlg.className = "a11y-dialogo dialogo-login";
        dlg.setAttribute("aria-labelledby", "compTitulo");
        document.body.appendChild(dlg);
    }
    dlg.innerHTML = `
      <div class="a11y-cabeca">
        <h2 id="compTitulo">Link e QR Code da turma</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button>
      </div>
      <div class="a11y-corpo comp-corpo">
        <p class="comp-turma"><strong>${turma}</strong></p>
        ${img ? `<img class="comp-qr" src="${img}" alt="QR Code que abre o horário da turma ${turma}">`
              : `<p class="msg-erro">Não foi possível gerar o QR Code (sem internet?). O link abaixo funciona normalmente.</p>`}
        <label class="campo" for="compLink"><span class="campo-rotulo">Link da turma</span>
          <input id="compLink" class="campo-texto" type="text" readonly value="${link}">
        </label>
        <div class="comp-acoes">
          <button type="button" class="btn-pdf" id="compCopiar">Copiar link</button>
          <button type="button" class="btn-secundario" id="compCartaz" ${img ? "" : "disabled"}>Baixar cartaz para a porta (PDF)</button>
        </div>
        <p class="comp-dica">Quem apontar a câmera do celular para o QR Code abre o horário desta turma, sempre atualizado.</p>
      </div>`;
    dlg.querySelector("[data-fechar]").onclick = () => dlg.close();
    dlg.querySelector("#compCopiar").onclick = async () => {
        try { await navigator.clipboard.writeText(link); }
        catch (e) { const i = dlg.querySelector("#compLink"); i.select(); document.execCommand?.("copy"); }
        window.avisarLeitor?.("Link copiado.");
        dlg.querySelector("#compCopiar").textContent = "Link copiado ✓";
    };
    dlg.querySelector("#compCartaz").onclick = () => baixarCartazTurma(turma, link);
    dlg.showModal();
}

function baixarCartazTurma(turma, link) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("p", "mm", "a4");
    const L = pdf.internal.pageSize.getWidth();
    const topo = pdfCabecalho(pdf, "HORÁRIO DA TURMA", ["Aponte a câmera do celular para o código"], { margem: 12 });
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(30);
    pdf.setTextColor(...PDF_PADRAO.verde);
    pdf.text(turma, L / 2, topo + 16, { align: "center", maxWidth: L - 30 });
    const img = qrDataURL(link, 10);
    const lado = 120;
    if (img) pdf.addImage(img, "GIF", (L - lado) / 2, topo + 26, lado, lado);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.setTextColor(...PDF_PADRAO.texto);
    pdf.text(pdf.splitTextToSize(link, L - 40), L / 2, topo + 26 + lado + 10, { align: "center" });
    pdf.setFontSize(12);
    pdf.text("O horário abre sempre atualizado, com as mudanças do dia.", L / 2, topo + 26 + lado + 24, { align: "center" });
    pdfRodape(pdf, { margem: 12 });
    pdf.save(`CARTAZ ${turma}`);
}

/* Link direto: ?turma=... abre a aba Turmas na turma pedida
   (depois que a página termina de carregar e abre a aba inicial) */
(function instalarLinkDireto() {
    const turmaPedida = new URLSearchParams(location.search).get("turma");
    if (!turmaPedida) return;
    const origOnload = window.onload;
    window.onload = async function (...a) {
        if (typeof origOnload === "function") await origOnload.apply(this, a);
        try {
            const sel = document.getElementById("selectTurma");
            const alvo = [...(sel?.options || [])].find(o => normalizarTexto(o.value) === normalizarTexto(turmaPedida));
            if (typeof abrirAba === "function") abrirAba("turmas", document.getElementById("aba-turmas"));
            if (alvo) {
                sel.value = alvo.value;
                if (typeof renderTurma === "function") renderTurma();
                window.avisarLeitor?.(`Horário da turma ${alvo.value}`);
            }
        } catch (e) { console.warn("Link da turma:", e); }
    };
})();
