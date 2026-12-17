/* =====================================================
   ajuda.js — AJUDA RÁPIDA (v24, pedido nº 118)

   • Um botão "Ajuda" no topo de cada tela abre o guia daquela tela.
   • No mesmo quadro, o guia por perfil: Comunidade, Professor,
     Coordenação e DAPE. Abre no perfil de quem está usando.
   Textos curtos, em linguagem simples. Nada é enviado a lugar nenhum.
===================================================== */

const AJUDA_TELAS = {
    horarios: { t: "Horários", p: [
        "Escolha Integrado ou Superior e a semana. As setas ‹ › passam de semana em semana.",
        "Buscar: digite o nome do professor ou da disciplina para destacar as aulas.",
        "Sábados: mostra só os sábados letivos e o dia a que cada um se refere.",
        "Vagas: mostra só os horários livres de cada turma.",
        "PDF: baixa o horário da semana na tela."] },
    professores: { t: "Professores", p: [
        "Escolha o professor e a semana para ver todas as aulas dele em todas as turmas.",
        "O PDF sai com o mesmo cabeçalho e rodapé dos demais relatórios."] },
    turmas: { t: "Turmas", p: [
        "Escolha a turma e a semana para ver o horário só daquela turma.",
        "Use o PDF para afixar no mural ou enviar aos alunos."] },
    laboratorios: { t: "Laboratórios", p: [
        "Mostra a ocupação de cada laboratório na semana.",
        "Os horários vêm das próprias planilhas de horário; não há lista fixa no sistema."] },
    estatisticas: { t: "Estatísticas", p: [
        "Números gerais de aulas por turma, curso e professor.",
        "Clique nos cartões para ver o detalhe."] },
    dashboard: { t: "Dashboard", p: [
        "Resumo público do ano: dias letivos, aulas, sábados e quantos de cada dia da semana já aconteceram.",
        "Não mostra dados pessoais nem ranking de professores."] },
    informacoes: { t: "Informações", p: [
        "Contatos do campus, datas do ano letivo, recuperação e exames.",
        "Lista de feriados e eventos do ano inteiro, com a modalidade de cada um (Integrado, Superior ou ambos)."] },
    relatorios: { t: "Relatórios", p: [
        "Escolha o tipo de relatório. Disciplina, Turma e Professor mostram aulas normais, recuperação (REC), exame (EX) e o total geral em colunas separadas.",
        "A carga horária da disciplina conta só as aulas normais; REC e EX contam como aula dada pelo professor.",
        "O DAPE também vê: RAD, carga horária, débitos, etapas, pacotes, diagnóstico das planilhas, virada de ano, indicadores mensais, turmas (particularidades e matriz), demandas dos professores e conferência de diários do SUAP."] },
    solicitacoes: { t: "Solicitações", p: [
        "Professor: peça uma aula vaga ou proponha troca, substituição ou devolução a um colega.",
        "Na troca, o aceite do colega basta; o DAPE recebe o aviso e altera a planilha de horário.",
        "Enquanto o colega não aceita, o pedido fica piscando para você.",
        "DAPE: decida os pedidos de aula vaga e marque as trocas como lançadas depois de alterar a planilha.",
        "Quando o DAPE abre o período, aparece aqui o formulário de demandas para o horário (PRD, PGD, disponibilidade e preferências)."] }
};

const AJUDA_PERFIS = {
    comunidade: { t: "Comunidade (alunos e visitantes)", p: [
        "Sem entrar no sistema você vê horários, turmas, laboratórios, estatísticas, dashboard e informações.",
        "Para acessibilidade: botão Acessibilidade no topo (tamanho do texto, contraste, leitura) e o VLibras para Libras.",
        "O sistema funciona no celular e pode ser instalado como aplicativo pelo navegador."] },
    professor: { t: "Professor", p: [
        "Entre com SIAPE e senha (botão Entrar). Na primeira vez, troque a senha inicial.",
        "Veja suas aulas em Professores e seus relatórios em Relatórios.",
        "Em Solicitações: peça aula vaga, proponha trocas com colegas e acompanhe as respostas.",
        "Às segundas você recebe por e-mail o pacote semanal com o que já foi registrado.",
        "Em Solicitações, preencha o formulário de demandas para o horário quando o DAPE abrir o período (a partir de 2027/2)."] },
    coordenacao: { t: "Coordenação de curso", p: [
        "Recebe às segundas o pacote do curso, com as turmas e os débitos das disciplinas.",
        "Use Turmas e Relatórios para conferir a carga horária de cada disciplina do curso."] },
    dape: { t: "DAPE", p: [
        "Ao entrar, aparecem os avisos: etapas atingidas, aulas em evento que não conta e aulas em horários especiais.",
        "Relatórios → Diagnóstico das planilhas: confere links, compartilhamento, colunas, datas e nomes, e diz como corrigir.",
        "Relatórios → Virada de ano: passo a passo para preparar o ano seguinte.",
        "Relatórios → Indicadores mensais: aulas normais por curso, trocas, pedidos, etapas e débitos.",
        "As regras do campus (aulas vagas, horários de REC/EX) ficam na planilha REGRAS; o código não precisa mudar.",
        "Relatórios → Turmas: matriz de cada turma (bloqueios como PPS, atendimento e reunião; aula fixa; só com o DAPE).",
        "Relatórios → Demandas dos professores: abrir o período, lembrete, mapa de disponibilidade, PRD/PGD e consolidado.",
        "Relatórios → Conferência de diários: envie os PDFs do SUAP; parecer por professor em PDF e por e-mail.",
        "A cópia de segurança das planilhas roda todo domingo à noite pelo Apps Script."] }
};

function ajuda_perfilAtual() {
    try {
        const s = JSON.parse(sessionStorage.getItem("saga-sessao") || "null");
        if (s?.perfil === "DAPE" || document.body.classList.contains("perfil-dape")) return "dape";
        if (s?.coordenador || /COORD/i.test(s?.perfil || "")) return "coordenacao";
        if (s) return "professor";
    } catch (e) {}
    return "comunidade";
}

function ajuda_abrir(tela, botao) {
    let dlg = document.getElementById("dialogoAjuda");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoAjuda";
        dlg.className = "a11y-dialogo dialogo-login ajuda-dialogo";
        dlg.setAttribute("aria-labelledby", "ajudaTitulo");
        document.body.appendChild(dlg);
        dlg.addEventListener("close", () => dlg.__volta?.focus());
    }
    dlg.__volta = botao;
    const esc = t => String(t).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const tl = AJUDA_TELAS[tela];
    const perfil = ajuda_perfilAtual();
    const lista = p => `<ul>${p.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    dlg.innerHTML = `
      <div class="a11y-cabeca">
        <h2 id="ajudaTitulo">Ajuda${tl ? ` — ${esc(tl.t)}` : ""}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar a ajuda"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button>
      </div>
      <div class="a11y-corpo">
        ${tl ? `<h3>Nesta tela</h3>${lista(tl.p)}` : ""}
        <h3>Guia por perfil</h3>
        <div class="agenda-alternar sol-filtro ajuda-perfis" role="group" aria-label="Escolha o perfil">
          ${Object.entries(AJUDA_PERFIS).map(([k, v]) => `<button type="button" data-perfil="${k}" aria-pressed="${k === perfil}">${esc(v.t.split(" (")[0])}</button>`).join("")}
        </div>
        <div id="ajudaPerfil" aria-live="polite"></div>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Fechar</button></div>
      </div>`;
    const mostrar = k => {
        dlg.querySelectorAll("[data-perfil]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.perfil === k)));
        dlg.querySelector("#ajudaPerfil").innerHTML = `<p><strong>${esc(AJUDA_PERFIS[k].t)}</strong></p>${lista(AJUDA_PERFIS[k].p)}`;
    };
    dlg.querySelectorAll("[data-perfil]").forEach(b => b.onclick = () => mostrar(b.dataset.perfil));
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    mostrar(perfil);
    if (!dlg.open) dlg.showModal();
}

(function instalarAjuda() {
    const iniciar = () => {
        document.querySelectorAll("section.tab-content").forEach(sec => {
            if (sec.querySelector(".btn-ajuda")) return;
            const tela = sec.id;
            const b = document.createElement("button");
            b.type = "button";
            b.className = "btn-ajuda";
            b.setAttribute("aria-label", `Ajuda: ${AJUDA_TELAS[tela]?.t || "esta tela"}`);
            b.innerHTML = `<span aria-hidden="true" class="btn-ajuda-sinal">?</span><span>Ajuda</span>`;
            b.onclick = () => ajuda_abrir(tela, b);
            const topo = sec.querySelector(".pagina-topo, .estatistica-header");
            if (topo) { topo.classList.add("tem-ajuda"); topo.prepend(b); }
            else { const w = document.createElement("div"); w.className = "ajuda-linha"; w.appendChild(b); sec.prepend(w); }
        });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
