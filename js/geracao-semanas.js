/* =====================================================
   geracao-semanas.js — Fase 3 (item AR, nº 322)
   Etapa 5 da aba Geração de horário (só DAPE):
   levar uma versão da matriz para as abas semanais das planilhas
   de horário, com a recuperação (Integrado) e o exame (Integrado e
   Superior) montados pelo SAGA.
   Usa js/geracao-exportar.js (EXPH) e js/geracao-recexame.js (RECEX);
   grava pelo Apps Script (ação horarioExportar), uma semana por vez.
===================================================== */
const GS = { periodo: "", versao: "", mods: ["INTEGRADO", "SUPERIOR"], recex: true, previa: null, exportando: false };

const gs_esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const gs_n = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

// nome completo → nome do horário (1ª variação da planilha PROFESSORES)
function gs_curto(nome) {
    const n = gs_n(nome);
    const l = (typeof dadosProfessores !== "undefined" ? dadosProfessores : []).find(r => gs_n(r[0]) === n);
    const v = l && String(l[1] || "").split(/[;,]/)[0].trim();
    return v || nome;
}
// turmas (colunas) da planilha de horário da modalidade
function gs_colunas(mod) {
    const d = mod === "SUPERIOR" ? (typeof dadosSuperior !== "undefined" ? dadosSuperior : []) : (typeof dadosIntegrado !== "undefined" ? dadosIntegrado : []);
    return ((d && d[0]) || []).slice(2).map(t => String(t || "").trim()).filter(Boolean);
}
function gs_data(k) { return typeof DATAS_GERAIS !== "undefined" ? DATAS_GERAIS[k] : ""; }
// dia inteiro sem aula para a modalidade (evento que não conta aula)
function gs_diaSemAula(dia, mod) {
    if (typeof EVENTOS_TURMAS === "undefined") return false;
    const t = gs_colunas(mod)[0] || mod;
    return EVENTOS_TURMAS.some(ev => !ev.conta && !ev.informativo && !ev.turno && !ev.faixa && evt_casaData(ev, dia) && evt_casaTurma(ev, t, mod));
}
function gs_refSabado(dia, mod) {
    const r = typeof referenciaOficialSabado === "function" ? referenciaOficialSabado(dia, mod) : null;
    return r ? String(r).slice(0, 3).toUpperCase() : null;
}

async function gs_versoes() {
    const vs = await inst_ler("VERSOES", true);
    return (vs || []).slice(1).filter(l => l[0]).map(l => ({ versao: l[0], em: l[1], valido: l[2], modo: l[3], periodo: l[4], situacao: l[5], obs: l[7] }));
}
async function gs_matriz(versao) {
    const mz = await inst_ler("MATRIZ", true);
    return (mz || []).slice(1).filter(l => l[0] === versao).map(l => ({ versao: l[0], valido: l[1], mod: gs_n(l[2]), turma: l[3], dia: gs_n(l[4]).slice(0, 3), horario: l[5],
        disciplina: l[6], professor: l[7], ambiente: l[8], juncao: l[9], anp: gs_n(l[10]) === "SIM" ? "SIM" : "", origem: l[11] }));
}

/* ---------- tela ---------- */
async function gerarTelaSemanas() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">Exclusivo do DAPE.</p>`; return; }
    const ano = String((typeof anoSelecionado !== "undefined" && anoSelecionado) || new Date().getFullYear());
    if (!GS.periodo || GS.periodo.slice(0, 4) !== ano) GS.periodo = `${ano}/1`;
    const s = GS.periodo.slice(-1);
    const de0 = gs_data(`INTEGRADO_${s}_INICIO`) || "", ate0 = s === "1" ? (gs_data("CORTE_SEMESTRE") || gs_data("INTEGRADO_1_FIM") || "") : (gs_data("EXAME_INTEGRADO_FIM") || gs_data("INTEGRADO_2_FIM") || "");
    box.innerHTML = `
      <div class="rad-titulo"><strong>Geração de horário: levar a matriz para as semanas</strong> — ${gs_esc(GS.periodo)}</div>
      <p class="rad-nota">O SAGA escreve a versão escolhida nas abas semanais das planilhas de horário (Integrado e Superior), dia a dia. Nunca mexe em data que já passou; célula editada à mão fica como está e aparece na lista no fim. Feriado e evento que não conta aula ficam vazios; sábado letivo recebe as aulas do dia de referência. Com a opção marcada, a recuperação (Integrado) e o exame (Integrado e Superior) do semestre são montados e entram nos dias deles.</p>
      <div class="dg-topo gt-controles">
        <label class="campo" for="gsPer"><span class="campo-rotulo">Período</span><select id="gsPer">${[`${ano}/1`, `${ano}/2`].map(p => `<option${p === GS.periodo ? " selected" : ""}>${p}</option>`).join("")}</select></label>
        <label class="campo" for="gsVersao"><span class="campo-rotulo">Versão da matriz</span><select id="gsVersao"><option value="">Carregando…</option></select></label>
        <label class="campo" for="gsDe"><span class="campo-rotulo">De</span><input id="gsDe" inputmode="numeric" placeholder="dd/mm/aaaa" value="${gs_esc(GS.de || de0)}"></label>
        <label class="campo" for="gsAte"><span class="campo-rotulo">Até</span><input id="gsAte" inputmode="numeric" placeholder="dd/mm/aaaa" value="${gs_esc(GS.ate || ate0)}"></label>
      </div>
      <fieldset class="dg-topo gt-controles gs-opcoes"><legend class="campo-rotulo">O que levar</legend>
        <label class="campo-check"><input type="checkbox" id="gsInt"${GS.mods.includes("INTEGRADO") ? " checked" : ""}> Integrado</label>
        <label class="campo-check"><input type="checkbox" id="gsSup"${GS.mods.includes("SUPERIOR") ? " checked" : ""}> Superior</label>
        <label class="campo-check"><input type="checkbox" id="gsRec"${GS.recex ? " checked" : ""}> Montar recuperação e exame do semestre</label>
        <button type="button" class="btn-secundario" id="gsPrevia">Montar prévia</button>
      </fieldset>
      <p class="rad-nota" id="gsStatus" role="status" aria-live="polite"></p>
      <div id="gsResultado"></div>`;
    const $ = q => box.querySelector(q);
    $("#gsPer").onchange = e => { GS.periodo = e.target.value; GS.de = GS.ate = ""; GS.previa = null; gerarTelaSemanas(); };
    $("#gsPrevia").onclick = gs_previa;
    const vs = (await gs_versoes()).filter(v => !v.periodo || v.periodo === GS.periodo);
    const sel = $("#gsVersao"); if (!sel) return;
    const ap = vs.filter(v => gs_n(v.situacao) === "APROVADA").map(v => v.versao).pop();
    if (!GS.versao || !vs.some(v => v.versao === GS.versao)) GS.versao = ap || (vs[vs.length - 1] || {}).versao || "";
    sel.innerHTML = vs.length ? vs.slice().reverse().map(v => `<option value="${gs_esc(v.versao)}"${v.versao === GS.versao ? " selected" : ""}>${gs_esc(v.versao)} · ${gs_esc(v.situacao || "")} · desde ${gs_esc(v.valido || "")}</option>`).join("") : `<option value="">Nenhuma versão salva (etapa 4)</option>`;
    sel.onchange = e => { GS.versao = e.target.value; GS.previa = null; };
    if (GS.previa) gs_render();
}

function gs_lerTela() {
    const box = document.getElementById("resumoCH");
    GS.versao = box.querySelector("#gsVersao")?.value || "";
    GS.de = box.querySelector("#gsDe")?.value.trim() || "";
    GS.ate = box.querySelector("#gsAte")?.value.trim() || "";
    GS.mods = [box.querySelector("#gsInt")?.checked && "INTEGRADO", box.querySelector("#gsSup")?.checked && "SUPERIOR"].filter(Boolean);
    GS.recex = !!box.querySelector("#gsRec")?.checked;
}

async function gs_previa() {
    gs_lerTela();
    const st = document.getElementById("gsStatus");
    const okData = t => /^\d{2}\/\d{2}\/\d{4}$/.test(t);
    if (!GS.versao) { st.textContent = "Escolha uma versão da matriz (salve uma na etapa 4)."; return; }
    if (!okData(GS.de) || !okData(GS.ate) || EXPH.data(GS.de) > EXPH.data(GS.ate)) { st.textContent = "Informe o intervalo (de / até) no formato dd/mm/aaaa."; return; }
    if (!GS.mods.length) { st.textContent = "Marque o Integrado, o Superior ou os dois."; return; }
    st.textContent = `Lendo a versão ${GS.versao}…`;
    try {
        const matriz = await gs_matriz(GS.versao);
        if (!matriz.length) { st.textContent = `A versão ${GS.versao} não tem aulas (ou a planilha ainda não atualizou; tente de novo em alguns segundos).`; return; }
        const s = +GS.periodo.slice(-1);
        // recuperação e exame
        let recex = null;
        if (GS.recex) {
            st.textContent = "Montando a recuperação e o exame…";
            GT.periodo = GS.periodo;
            const { E } = await gt_montarEntrada();
            const desig = E.linhas.map(l => ({ ...l, mod: (E.turmas[l.turma] || {}).mod || "" }));
            const turnos = {};
            matriz.forEach(l => { const h = parseInt(l.horario, 10); (turnos[l.turma] = turnos[l.turma] || new Set()).add(h < 12 ? "M" : h < 19 ? "T" : "N"); });
            const rx = await inst_ler("REC_EXAME", true);
            const retiradas = (rx || []).slice(1).filter(l => gs_n(l[3]) === "RETIRADA").map(l => ({ turma: l[0], disciplina: l[1], etapa: gs_n(l[2]).replace(/\s+/g, "") }));
            recex = RECEX.montar({ desig, matriz, datas: (typeof DATAS_GERAIS !== "undefined" ? DATAS_GERAIS : {}), semestre: s,
                isFeriado: d => typeof isFeriado === "function" && isFeriado(d), refSabado: gs_refSabado, diaSemAula: gs_diaSemAula,
                curto: gs_curto, retiradas, turnosTurma: t => [...(turnos[t] || [])], regras: E.regras || {} });
        }
        const hoje = new Date().toLocaleDateString("pt-BR");
        const semanas = {};
        GS.mods.forEach(mod => {
            const turmas = gs_colunas(mod);
            const semPer = ((typeof CALENDARIO_LETIVO !== "undefined" && CALENDARIO_LETIVO[mod]) || {}).semestres || [];
            const per = semPer[s - 1] ? [{ inicio: semPer[s - 1].inicio, fim: GS.ate }] : [{ inicio: GS.de, fim: GS.ate }];
            const faltam = [...new Set(matriz.filter(l => l.mod === mod && !turmas.includes(l.turma)).map(l => l.turma))];
            const ctx = { mod, turmas, linhas: matriz.filter(l => l.mod === mod), periodos: per, de: GS.de, ate: GS.ate, hoje,
                isFeriado: d => typeof isFeriado === "function" && isFeriado(d), refSabado: d => gs_refSabado(d, mod),
                diaSemAula: d => gs_diaSemAula(d, mod), naoConta: (d, h, t) => typeof evt_naoContaEm === "function" && evt_naoContaEm(d, h, t, mod),
                curto: gs_curto, recex };
            semanas[mod] = { turmas, faltam, grades: EXPH.semanas(GS.de, GS.ate).map(seg => EXPH.gradeSemana(seg, ctx)).filter(g => g.escrever.some(r => r.some(Boolean))) };
        });
        GS.previa = { matriz, recex, semanas, s };
        st.textContent = "";
        gs_render();
    } catch (e) { st.textContent = "Não foi possível montar a prévia: " + e.message; }
}

function gs_render() {
    const P = GS.previa, alvo = document.getElementById("gsResultado"); if (!P || !alvo) return;
    const conta = (g, re) => g.valores.reduce((a, r, i) => a + r.slice(2).filter((v, c) => g.escrever[i][c + 2] && re.test(v)).length, 0);
    const linhas = [];
    Object.entries(P.semanas).forEach(([mod, S]) => S.grades.forEach(g => linhas.push(`<tr><td>${gs_esc(mod === "INTEGRADO" ? "Integrado" : "Superior")}</td><td>${gs_esc(g.aba)}</td>
        <td>${conta(g, / - /)}</td><td>${conta(g, /\[REC\]/)}</td><td>${conta(g, /\[EX\]/)}</td>
        <td>${g.dias.filter(d => d.situacao === "FERIADO").length || ""}</td></tr>`)));
    const nc = (P.recex && P.recex.naoCoube) || [];
    const falt = Object.entries(P.semanas).filter(([, S]) => S.faltam.length).map(([m, S]) => `${m}: ${S.faltam.join(", ")}`);
    alvo.innerHTML = `
      ${falt.length ? `<p class="ch-aviso">Turmas da matriz que não têm coluna na planilha de horário (ficam de fora): ${gs_esc(falt.join(" · "))}</p>` : ""}
      ${P.recex ? `<p class="rad-nota"><strong>Recuperação:</strong> ${P.recex.resumo.rec} aula(s) · <strong>Exame:</strong> ${P.recex.resumo.ex} aula(s)${nc.length ? ` · <strong>${nc.length} não couberam</strong> (lista abaixo)` : " · tudo coube"}.</p>` : ""}
      <div class="tabela-rolavel" tabindex="0" role="region" aria-label="Prévia por semana"><table class="ch-tabela">
        <caption class="sr-only">Prévia da exportação por semana</caption>
        <thead><tr><th scope="col">Modalidade</th><th scope="col">Aba</th><th scope="col">Aulas</th><th scope="col">REC</th><th scope="col">EX</th><th scope="col">Feriados</th></tr></thead>
        <tbody>${linhas.join("") || `<tr><td colspan="6">Nada a escrever nesse intervalo (datas passadas ou fora do período letivo).</td></tr>`}</tbody></table></div>
      ${nc.length ? `<h3 class="rad-sub">Não couberam</h3><ul class="gs-lista">${nc.map(x => `<li>${gs_esc(x.tipo)} · ${gs_esc(x.turmas.join(" + "))} · ${gs_esc(x.disciplina)} (${gs_esc(x.profs.join(", "))}): faltam ${x.faltam} — ${gs_esc(x.motivo)}</li>`).join("")}</ul>` : ""}
      <p><button type="button" class="btn-secundario" id="gsCsv">Baixar a prévia da recuperação e do exame (CSV)</button>
         <button type="button" class="btn-pdf" id="gsExportar">Exportar para as semanas</button></p>
      <p class="rad-nota" id="gsProgresso" role="status" aria-live="polite"></p>
      <div id="gsMantidas"></div>`;
    alvo.querySelector("#gsCsv").onclick = gs_csvRecex;
    alvo.querySelector("#gsExportar").onclick = gs_exportar;
}

function gs_baixar(nome, linhas) {
    const csv = "\ufeff" + linhas.map(l => l.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function gs_csvRecex() {
    const P = GS.previa; if (!P || !P.recex) { alert("Monte a prévia com recuperação e exame."); return; }
    const l = [["DATA", "HORARIO", "TURMA", "AULA"]];
    Object.entries(P.recex.celulas).sort().forEach(([k, v]) => { const [d, h, t] = k.split("|"); l.push([d, h, t, v]); });
    P.recex.naoCoube.forEach(x => l.push(["", "", x.turmas.join(" + "), `NÃO COUBE: ${x.tipo} ${x.disciplina} (${x.profs.join(", ")}) faltam ${x.faltam}`]));
    gs_baixar(`recuperacao_exame_${GS.periodo.replace("/", "-")}.csv`, l);
}

async function gs_exportar() {
    const P = GS.previa; if (!P || GS.exportando) return;
    const total = Object.values(P.semanas).reduce((a, S) => a + S.grades.length, 0);
    if (!total) return;
    if (!confirm(`Exportar a versão ${GS.versao} para ${total} semana(s), de ${GS.de} a ${GS.ate}?\n\nDatas que já passaram e células editadas à mão não são mexidas.`)) return;
    GS.exportando = true;
    const pr = document.getElementById("gsProgresso"), bt = document.getElementById("gsExportar");
    bt.disabled = true;
    const mantidas = [], erros = []; let n = 0, escritas = 0;
    const ano = GS.periodo.slice(0, 4);
    for (const [mod, S] of Object.entries(P.semanas)) {
        for (const g of S.grades) {
            n++; pr.textContent = `Exportando ${mod === "INTEGRADO" ? "Integrado" : "Superior"} ${g.aba} (${n} de ${total})…`;
            const r = await window.apiAreaRestrita?.("horarioExportar", { ano, mod, versao: GS.versao, aba: g.aba, titulo: g.titulo, valores: g.valores, escrever: g.escrever });
            if (!r || !r.ok) { erros.push(`${mod} ${g.aba}: ${r?.erro || "sem resposta"}`); if (erros.length >= 3 && !escritas) break; continue; }
            escritas += r.escritas || 0;
            (r.mantidas || []).forEach(m => mantidas.push({ mod, aba: g.aba, ...m, turma: S.turmas[m.coluna - 2] || "" }));
        }
    }
    GS.exportando = false; bt.disabled = false;
    pr.textContent = `Pronto: ${escritas} célula(s) escrita(s) em ${n} semana(s).${mantidas.length ? ` ${mantidas.length} célula(s) editada(s) à mão ficaram como estavam.` : ""}${erros.length ? ` Erros: ${erros.join(" · ")}` : ""} Clique em Atualizar (no topo) para ver no horário.`;
    window.avisarLeitor?.(pr.textContent);
    const box = document.getElementById("gsMantidas");
    if (box && mantidas.length) {
        box.innerHTML = `<h3 class="rad-sub">Editadas à mão (ficaram como estavam)</h3>
          <div class="tabela-rolavel" tabindex="0" role="region" aria-label="Células mantidas"><table class="ch-tabela"><thead><tr><th scope="col">Dia</th><th scope="col">Horário</th><th scope="col">Turma</th><th scope="col">Na planilha</th><th scope="col">A matriz diria</th></tr></thead>
          <tbody>${mantidas.slice(0, 300).map(m => `<tr><td>${gs_esc(m.dia)}</td><td>${gs_esc(m.horario)}</td><td>${gs_esc(m.turma)}</td><td>${gs_esc(m.atual)}</td><td>${gs_esc(m.novo || "(vazio)")}</td></tr>`).join("")}</tbody></table></div>
          <p><button type="button" class="btn-secundario" id="gsMantCsv">Baixar a lista (CSV)</button></p>`;
        box.querySelector("#gsMantCsv").onclick = () => gs_baixar("celulas_mantidas.csv", [["MODALIDADE", "ABA", "DIA", "HORARIO", "TURMA", "NA_PLANILHA", "A_MATRIZ_DIRIA"]].concat(mantidas.map(m => [m.mod, m.aba, m.dia, m.horario, m.turma, m.atual, m.novo])));
    }
}

window.gerarTelaSemanas = gerarTelaSemanas;
window.gs_csvRecex = gs_csvRecex;
