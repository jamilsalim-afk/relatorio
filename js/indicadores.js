/* =====================================================
   indicadores.js — INDICADORES DO DAPE (v24, pedido nº 118)

   Relatórios → "Indicadores mensais (DAPE)". Só na área restrita.
   Mês a mês, no ano aberto:
   • aulas normais dadas por curso (sem recuperação e exame)
   • trocas de aula (Troca, Substituição, Devolução)
   • pedidos de aula vaga (e quantos aprovados)
   • etapas atingidas
   E o débito atual (aulas a repor) por curso.
   Tudo lido do que o SAGA já tem: não cria planilha nova.
===================================================== */

const IND = { dados: null };
const IND_MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const ind_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ind_mes = br => { const m = String(br || "").match(/^\d{1,2}\/(\d{1,2})\/(\d{4})/); return m ? { mes: +m[1] - 1, ano: m[2] } : null; };

// "1-A-AGROPECUÁRIA" → AGROPECUÁRIA · "3 SEMESTRE GEOGRAFIA" → GEOGRAFIA
function ind_curso(turma) {
    const t = String(turma || "").trim()
        .replace(/^\s*\d+\s*[º°ª]?\s*(SEMESTRE|ANO|PERIODO|PERÍODO)?\s*[-–\s]*/i, "")
        .replace(/^[A-Z]\s*[-–]\s*/i, "").trim();
    return t || String(turma || "").trim();
}

function ind_aulasNormais(ano) {
    const hoje = new Date(); hoje.setHours(23, 59, 59, 0);
    const porCurso = {}, nomes = {}, mod = {};
    (Array.isArray(BASE_GERAL) ? BASE_GERAL : []).forEach(a => {
        const m = ind_mes(a.data);
        if (!m || m.ano !== String(ano) || !a.valor || !ehAulaValida(a.valor)) return;
        const [d, mm, aa] = a.data.split("/").map(Number);
        if (new Date(aa, mm - 1, d) > hoje) return;
        const modal = a.modalidade || "";
        if (typeof regra_textoVaga === "function" && regra_textoVaga(a.valor, modal)) return;
        if (typeof regra_ehRec === "function" && (regra_ehRec(a.valor, a) || regra_ehEx(a.valor, a))) return;
        const curso = ind_curso(a.turma), k = normalizarTexto(curso);
        nomes[k] = nomes[k] || curso; mod[k] = mod[k] || modal;
        (porCurso[k] = porCurso[k] || Array(12).fill(0))[m.mes]++;
    });
    return Object.keys(porCurso).map(k => ({ chave: k, curso: nomes[k], modalidade: mod[k], meses: porCurso[k], total: porCurso[k].reduce((s, x) => s + x, 0) }))
        .sort((a, b) => String(a.modalidade).localeCompare(String(b.modalidade)) || a.curso.localeCompare(b.curso, "pt-BR"));
}

async function ind_coletar() {
    const ano = String(typeof anoSelecionado !== "undefined" && anoSelecionado || new Date().getFullYear());
    const api = window.apiAreaRestrita;
    const [trocas, pedidos] = await Promise.all([
        api ? api("trocaListar").catch(() => null) : null,
        api ? api("listar", { filtro: "todas" }).catch(() => null) : null
    ]);
    const vazio = () => Array(12).fill(0);
    const trc = { Troca: vazio(), "Substituição": vazio(), "Devolução": vazio() };
    (trocas?.ok ? trocas.todas || [] : []).forEach(t => {
        const m = ind_mes(t.aula?.data); if (!m || m.ano !== ano) return;
        if (/cancel|recus/i.test(t.situacao || "")) return;
        (trc[t.tipo] || (trc[t.tipo] = vazio()))[m.mes]++;
    });
    const ped = { total: vazio(), aprovados: vazio() };
    (pedidos?.ok ? pedidos.solicitacoes || [] : []).forEach(s => {
        const m = ind_mes(s.data); if (!m || m.ano !== ano) return;
        ped.total[m.mes]++; if (/aprovad/i.test(s.situacao || "")) ped.aprovados[m.mes]++;
    });
    const etp = vazio();
    try {
        if (typeof etp_preparar === "function") {
            await etp_preparar();
            (ETP.linhas || []).forEach(l => l.etapas.forEach(e => {
                if (!e.atingida || !e.data) return;
                if (String(e.data.getFullYear()) === ano) etp[e.data.getMonth()]++;
            }));
        }
    } catch (e) { console.warn("Indicadores/etapas:", e); }
    let debitos = {};
    try {
        if (typeof calcularLinhasDebitos === "function" && typeof carregarDesignacao === "function") {
            await carregarDesignacao();
            calcularLinhasDebitos().linhas.forEach(x => { const c = ind_curso(x.l.turma); const k = normalizarTexto(c); debitos[k] = debitos[k] || { curso: c, aulas: 0, disciplinas: 0 }; debitos[k].aulas += x.falta; debitos[k].disciplinas++; });
        }
    } catch (e) { console.warn("Indicadores/débitos:", e); }
    const cursos = ind_aulasNormais(ano);
    Object.entries(debitos).forEach(([k, x]) => { const c = cursos.find(c => c.chave === k); if (c) x.curso = c.curso; });
    return { ano, cursos, trocas: trc, pedidos: ped, etapas: etp,
        debitos: Object.values(debitos).sort((a, b) => b.aulas - a.aulas), semApi: !api, quando: new Date() };
}

// meses com algum dado (para não mostrar 12 colunas vazias)
function ind_mesesUsados(d) {
    const usados = new Set();
    const marca = arr => arr.forEach((v, i) => { if (v) usados.add(i); });
    d.cursos.forEach(c => marca(c.meses)); Object.values(d.trocas).forEach(marca); marca(d.pedidos.total); marca(d.etapas);
    const lista = [...usados].sort((a, b) => a - b);
    if (!lista.length) return [];
    const out = []; for (let i = lista[0]; i <= lista[lista.length - 1]; i++) out.push(i);
    return out;
}

function ind_barra(v, max) {
    const p = max ? Math.round((v / max) * 100) : 0;
    return `<span class="ind-barra" aria-hidden="true"><span style="width:${p}%"></span></span>`;
}

async function gerarTelaIndicadores() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">Os indicadores são exclusivos do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Reunindo os indicadores do ano…</div>`;
    const d = IND.dados = await ind_coletar();
    const meses = ind_mesesUsados(d);
    if (!meses.length) { box.innerHTML = `<p class="ch-aviso">Ainda não há aulas dadas em ${ind_esc(d.ano)} para montar os indicadores.</p>`; return; }
    const cab = `<tr><th scope="col">Indicador</th>${meses.map(i => `<th scope="col">${IND_MESES[i]}</th>`).join("")}<th scope="col">Total</th></tr>`;
    const linha = (rot, arr, cls = "") => { const max = Math.max(...meses.map(i => arr[i])); const tot = meses.reduce((s, i) => s + arr[i], 0);
        return `<tr class="${cls}"><th scope="row">${rot}</th>${meses.map(i => `<td>${arr[i] || "–"}${ind_barra(arr[i], max)}</td>`).join("")}<td><strong>${tot}</strong></td></tr>`; };
    const totalMod = m => { const a = Array(12).fill(0); d.cursos.filter(c => c.modalidade === m).forEach(c => c.meses.forEach((v, i) => a[i] += v)); return a; };
    const totalTrocas = Array(12).fill(0); Object.values(d.trocas).forEach(arr => arr.forEach((v, i) => totalTrocas[i] += v));
    const grupo = t => `<tr class="ind-grupo"><th colspan="${meses.length + 2}" scope="colgroup">${t}</th></tr>`;
    box.innerHTML = `
      <div class="rad-titulo"><strong>Indicadores mensais</strong> — ${ind_esc(d.ano)}</div>
      <p class="rad-nota">Aulas normais dadas até hoje, sem recuperação e exame. Trocas pelo mês da aula; pedidos de aula vaga pelo mês da aula pedida. As barras comparam os meses de cada linha.</p>
      <div class="table-responsive" tabindex="0" aria-label="Indicadores mês a mês">
      <table class="ind-tabela"><thead>${cab}</thead><tbody>
        ${grupo("Aulas normais dadas por curso")}
        ${d.cursos.map(c => linha(ind_esc(c.curso), c.meses)).join("")}
        ${linha("Total Integrado", totalMod("INTEGRADO"), "ind-total")}
        ${linha("Total Superior", totalMod("SUPERIOR"), "ind-total")}
        ${grupo("Movimento")}
        ${Object.entries(d.trocas).map(([t, arr]) => linha(t === "Troca" ? "Trocas" : t === "Substituição" ? "Substituições" : t === "Devolução" ? "Devoluções" : ind_esc(t), arr)).join("")}
        ${linha("Pedidos de aula vaga", d.pedidos.total)}
        ${linha("Pedidos aprovados", d.pedidos.aprovados)}
        ${linha("Etapas atingidas", d.etapas)}
      </tbody></table></div>
      ${d.semApi ? `<p class="ch-aviso">A área restrita não respondeu: trocas e pedidos aparecem zerados.</p>` : ""}
      <h3 class="etp-sub">Débito atual por curso (aulas a repor)</h3>
      ${d.debitos.length ? `<div class="table-responsive" tabindex="0" aria-label="Débito por curso"><table class="ind-tabela ind-debito"><thead><tr><th scope="col">Curso</th><th scope="col">Disciplinas com débito</th><th scope="col">Aulas a repor</th></tr></thead>
        <tbody>${d.debitos.map(x => `<tr><th scope="row">${ind_esc(x.curso)}</th><td>${x.disciplinas}</td><td><strong>${x.aulas}</strong>${ind_barra(x.aulas, d.debitos[0].aulas)}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="dg-ok-msg">Nenhuma disciplina com débito${typeof SHEETS !== "undefined" && !SHEETS.DESIGNACAO ? " (cadastre a DESIGNACAO para calcular)" : ""}.</p>`}`;
    window.verificarRolagemTabelas?.();
}

function exportarIndicadoresPDF() {
    const d = IND.dados; if (!d) { alert("Abra os indicadores antes de baixar o PDF."); return; }
    const meses = ind_mesesUsados(d);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, `INDICADORES MENSAIS — ${d.ano}`, [`Posição em ${d.quando.toLocaleDateString("pt-BR")} | aulas normais sem recuperação e exame`], { margem: 10 });
    const topo = cab();
    const estilo = { theme: "grid", styles: { fontSize: 7.5, cellPadding: 1.3, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, halign: "center", valign: "middle" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab(),
        columnStyles: { 0: { halign: "left", cellWidth: 55 } } };
    const lin = (rot, arr) => [rot, ...meses.map(i => arr[i] || "–"), meses.reduce((s, i) => s + arr[i], 0)];
    const head = [["Indicador", ...meses.map(i => IND_MESES[i]), "Total"]];
    const tot = m => { const a = Array(12).fill(0); d.cursos.filter(c => c.modalidade === m).forEach(c => c.meses.forEach((v, i) => a[i] += v)); return a; };
    const sep = t => [{ content: t, colSpan: meses.length + 2, styles: { fontStyle: "bold", halign: "left", fillColor: [235, 242, 237] } }];
    pdf.autoTable({ ...estilo, startY: topo, head, body: [
        sep("AULAS NORMAIS DADAS POR CURSO"), ...d.cursos.map(c => lin(c.curso, c.meses)), lin("Total Integrado", tot("INTEGRADO")), lin("Total Superior", tot("SUPERIOR")),
        sep("MOVIMENTO"), ...Object.entries(d.trocas).map(([t, a]) => lin(t, a)), lin("Pedidos de aula vaga", d.pedidos.total), lin("Pedidos aprovados", d.pedidos.aprovados), lin("Etapas atingidas", d.etapas)] });
    if (d.debitos.length) pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 6, tableWidth: 150,
        head: [["Curso", "Disciplinas com débito", "Aulas a repor"]], body: d.debitos.map(x => [x.curso, x.disciplinas, x.aulas]) });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`INDICADORES MENSAIS - ${d.ano}`);
}

(function instalarIndicadores() {
    if (typeof dg_registrarTipo === "function") dg_registrarTipo("indicadores", "Indicadores mensais (DAPE)", gerarTelaIndicadores, exportarIndicadoresPDF);
})();
