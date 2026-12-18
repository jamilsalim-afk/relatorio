/* =====================================================
   demandas.js — FORMULÁRIO DE DEMANDAS PARA O HORÁRIO
   (v25, item N: pedidos nº 134, 135 e 152)

   Professor (área restrita → Solicitações): cartão "Demandas para o
   horário" com os períodos que o DAPE abriu (2027/2, 2028/1…).
   Preenche, envia e pode editar até o prazo; recebe recibo por e-mail.
   13 seções; disciplinas e turmas NÃO entram (vêm da DESIGNACAO).

   DAPE (aba "Geração de horário" → etapa 1): abre e fecha
   períodos, vê quem enviou e quem falta, manda lembrete (com prévia),
   mapa de disponibilidade, choques de PRD/PGD, consolidado em PDF
   e em planilha (CSV). Motivo de saúde/pessoal: só o DAPE vê, e
   nunca sai no PDF (só a indicação "há motivo pessoal").
===================================================== */

const DEM = { periodos: [], minhas: [], atual: null, painel: null, periodoDape: null };
const DEM_DIAS = [["SEG", "Segunda"], ["TER", "Terça"], ["QUA", "Quarta"], ["QUI", "Quinta"], ["SEX", "Sexta"], ["SAB", "Sábado"]];
const DEM_TURNOS = [["M", "Manhã"], ["T", "Tarde"], ["N", "Noite"]];
const DEM_DISP = ["Prefiro", "Indiferente", "Evitar", "Não posso"];
const DEM_POSICOES = [["manhaIni", "Primeiras aulas da manhã"], ["manhaFim", "Últimas aulas da manhã"], ["tardeIni", "Primeiras aulas da tarde"],
    ["tardeFim", "Últimas aulas da tarde"], ["noiteIni", "Primeiras aulas da noite"], ["noiteFim", "Últimas aulas da noite"]];
const DEM_IMPED = [["pos", "Pós-graduação (cursando)"], ["unidade", "Trabalho em outra unidade ou campus"], ["transporte", "Transporte (mora em outra cidade, horário de ônibus)"],
    ["pesquisa", "Pesquisa ou extensão com horário fixo"], ["comissao", "Comissões ou reuniões fixas"]];
// v27 (item AP): "não posso" na primeira/última aula por dia e turno; agrupamento de 3 e 5 aulas
const DEM_PONTAS = [["INI", "1ª aula"], ["FIM", "Última aula"]];
const DEM_AGRUP3 = ["", "Juntas (3 aulas)", "Separadas (2 + 1)", "Indiferente"];
const DEM_AGRUP5 = ["", "Juntas (5 aulas)", "Separadas (3 + 2)", "Indiferente"];
const dem_rotuloPonta = k => { const [d, t, p] = String(k).split("-"); return `${(DEM_DIAS.find(x => x[0] === d) || [, d])[1]} ${(DEM_TURNOS.find(x => x[0] === t) || [, t])[1].toLowerCase()}, ${p === "INI" ? "1ª aula" : "última aula"}`; };
const dem_esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dem_api = (a, d) => window.apiAreaRestrita ? window.apiAreaRestrita(a, d) : Promise.resolve({ ok: false, erro: "Área restrita indisponível." });
// v27.7 (nº 271): PRD e PGD são o DIA INTEIRO, como no formulário dos professores
// (PRD 1ª e 2ª opção; PGD um dia). Dados antigos "SEX-M"/"SEX-T" viram "SEX".
const DEM_OPC_PRD = DEM_DIAS.filter(d => d[0] !== "SAB").map(([d, dn]) => [d, `${dn}-feira`]);
const dem_prdDias = l => [...new Set((l || []).map(x => String(x || "").split("-")[0].trim().toUpperCase()).filter(Boolean))];
const dem_rotuloPrd = v => (DEM_OPC_PRD.find(x => x[0] === String(v || "").split("-")[0]) || [, v || "—"])[1];

/* ---------- cartão do professor ---------- */
async function dem_atualizarCartao() {
    let el = document.getElementById("demandasCartao");
    const topo = document.querySelector("#solicitacoes .pagina-topo");
    if (!el && topo) { el = document.createElement("div"); el.id = "demandasCartao"; el.className = "dem-cartao-wrap"; topo.after(el); }
    if (!el) return;
    if (!document.body.classList.contains("logado")) { el.innerHTML = ""; return; }
    const r = await dem_api("demandaPeriodos");
    if (!r || !r.ok) { el.innerHTML = ""; return; }
    DEM.periodos = r.periodos || []; DEM.minhas = r.minhas || [];
    const visiveis = DEM.periodos.filter(p => p.aberto || DEM.minhas.some(m => m.periodo === p.periodo));
    if (!visiveis.length) { el.innerHTML = ""; return; }
    el.innerHTML = `<div class="controls-card dem-cartao">
        <h2 class="sol-titulo">Demandas para o horário</h2>
        <ul class="dem-lista">${visiveis.map(p => {
            const minha = DEM.minhas.find(m => m.periodo === p.periodo);
            return `<li><div><strong>${dem_esc(p.periodo)}</strong> · ${p.aberto ? `aberto até ${dem_esc(p.fecha)}` : dem_esc(p.situacao.toLowerCase())}
                <br><span class="dem-sit">${minha ? `Enviado em ${dem_esc(minha.enviadoEm)}${minha.atualizadoEm && minha.atualizadoEm !== minha.enviadoEm ? ` · alterado em ${dem_esc(minha.atualizadoEm)}` : ""}` : (p.aberto ? "Você ainda não enviou." : "")}</span></div>
              ${p.aberto ? `<button type="button" class="btn-pdf" data-dem="${dem_esc(p.periodo)}">${minha ? "Ver e alterar" : "Preencher"}</button>`
                : minha ? `<button type="button" class="btn-secundario" data-dem-ver="${dem_esc(p.periodo)}">Ver o que enviei</button>` : ""}</li>`;
        }).join("")}</ul></div>`;
    el.querySelectorAll("[data-dem]").forEach(b => b.onclick = () => dem_abrirFormulario(b.dataset.dem, b, false));
    el.querySelectorAll("[data-dem-ver]").forEach(b => b.onclick = () => dem_abrirFormulario(b.dataset.demVer, b, true));
}

/* ---------- formulário (13 seções) ---------- */
function dem_formHTML(d, soLeitura) {
    const dis = soLeitura ? " disabled" : "";
    const sel = (id, opcoes, valor) => `<select id="${id}"${dis}>${opcoes.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${dem_esc(v)}"${String(valor ?? "") === String(v) ? " selected" : ""}>${dem_esc(t)}</option>`; }).join("")}</select>`;
    const campo = (id, rot, html, ajuda) => `<label class="campo" for="${id}"><span class="campo-rotulo">${rot}</span>${html}${ajuda ? `<span class="campo-ajuda">${ajuda}</span>` : ""}</label>`;
    const area = (id, rot, valor, ajuda) => campo(id, rot, `<textarea id="${id}" rows="3"${dis}>${dem_esc(valor || "")}</textarea>`, ajuda);
    const ind = ["", "Indiferente"];
    const num = (n0, n1) => [ind, ...Array.from({ length: n1 - n0 + 1 }, (_, i) => String(n0 + i))];
    const sec = (n, titulo, corpo) => `<fieldset class="dem-sec"><legend><span class="dem-num" aria-hidden="true">${n}</span> ${titulo}</legend>${corpo}</fieldset>`;
    const prdSel = (tipo, i, rot) => campo(`dem_${tipo}${i}`, rot || `${i + 1}ª opção`, sel(`dem_${tipo}${i}`, [["", "—"], ...DEM_OPC_PRD], dem_prdDias(d[tipo])[i]));
    const disp = d.disp || {};
    const pos = d.posicao || {};
    const imp = d.imped || {};
    return `
    ${sec(1, "Identificação", `<div class="tur-grade-campos">
        ${campo("dem_regime", "Regime de trabalho", sel("dem_regime", ["", "DE", "40 horas", "20 horas"], d.regime))}
        ${campo("dem_vinculo", "Vínculo", sel("dem_vinculo", ["", "Efetivo", "Substituto", "Temporário"], d.vinculo))}
        ${campo("dem_fimContrato", "Fim do contrato (se substituto)", `<input id="dem_fimContrato" inputmode="numeric" placeholder="dd/mm/aaaa" value="${dem_esc(d.fimContrato || "")}"${dis}>`)}
        ${campo("dem_funcao", "Função de gestão (coordenação, chefia…)", `<input id="dem_funcao" value="${dem_esc(d.funcao || "")}"${dis}>`)}
      </div><p class="rad-nota">Suas disciplinas e turmas vêm da designação: não precisa repetir aqui.</p>`)}
    ${sec(2, "Carga e distribuição", `<div class="tur-grade-campos">
        ${campo("dem_maxDia", "Máximo de aulas por dia", sel("dem_maxDia", num(2, 10), d.maxDia))}
        ${campo("dem_maxSeguidas", "Máximo de aulas seguidas", sel("dem_maxSeguidas", num(1, 6), d.maxSeguidas))}
        ${campo("dem_geminadas", "Aulas geminadas (de 2 em 2)", sel("dem_geminadas", ["", "Prefiro", "Indiferente", "Evitar"], d.geminadas))}
        ${campo("dem_distribuicao", "Distribuição na semana", sel("dem_distribuicao", ["", "Concentrar em poucos dias", "Espalhar pela semana", "Indiferente"], d.distribuicao))}
        ${campo("dem_janela", "Aceito janela (horário vago entre aulas)", sel("dem_janela", ["", "Sim", "Não", "Indiferente"], d.janela))}
        ${campo("dem_maxDias", "Máximo de dias com aula na semana", sel("dem_maxDias", num(1, 6), d.maxDias))}
        ${campo("dem_agrup3", "Disciplinas de 3 aulas semanais", sel("dem_agrup3", DEM_AGRUP3, d.agrup3))}
        ${campo("dem_agrup5", "Disciplinas de 5 aulas semanais", sel("dem_agrup5", DEM_AGRUP5, d.agrup5))}
      </div><p class="rad-nota">Disciplinas de 4 aulas são divididas em 2 + 2, salvo pedido seu nas observações.</p>`)}
    ${sec(3, "PRD", `<p class="rad-nota">O PRD é o dia todo, sem aulas (manhã, tarde e noite). A 2ª opção só é usada se a 1ª não for possível. PRD e PGD nunca no mesmo dia.</p><div class="tur-grade-campos">${[0, 1].map(i => prdSel("prd", i)).join("")}</div>`)}
    ${sec(4, "PGD", `<p class="rad-nota">Só para quem tem PGD: o SAGA tenta deixar o dia todo livre; se não for possível, deixa no mínimo 2 turnos livres nesse dia.</p><div class="tur-grade-campos">${prdSel("pgd", 0, "Dia do PGD")}</div>`)}
    ${sec(5, "Disponibilidade na semana", `<p class="rad-nota">Para cada dia e turno: Prefiro, Indiferente, Evitar ou Não posso. "Não posso" pede o motivo.</p>
      <div class="table-responsive" tabindex="0" aria-label="Disponibilidade por dia e turno"><table class="dem-disp"><thead><tr><th scope="col">Dia</th>${DEM_TURNOS.map(t => `<th scope="col">${t[1]}</th>`).join("")}</tr></thead>
      <tbody>${DEM_DIAS.map(([dc, dn]) => `<tr><th scope="row">${dn}</th>${DEM_TURNOS.map(([tc, tn]) => {
          const k = `${dc}-${tc}`, v = disp[k] || {};
          return `<td><label class="sr-only" for="dem_d_${k}">${dn}, ${tn}</label>${sel(`dem_d_${k}`, ["", ...DEM_DISP], v.v)}
            <input class="dem-motivo" id="dem_m_${k}" aria-label="Motivo: ${dn}, ${tn}" placeholder="Motivo" value="${dem_esc(v.motivo || "")}"${v.v === "Não posso" ? "" : " hidden"}${dis}></td>`;
      }).join("")}</tr>`).join("")}</tbody></table></div>`)}
    ${sec(6, "Posição das aulas no turno", `<div class="tur-grade-campos">${DEM_POSICOES.map(([k, t]) => campo(`dem_p_${k}`, t, sel(`dem_p_${k}`, ["", "Prefiro", "Indiferente", "Evitar"], pos[k]))).join("")}</div>
      <p class="rad-nota"><strong>Não posso</strong> dar a primeira ou a última aula do turno (marque só o que for impossível):</p>
      <div class="table-responsive" tabindex="0" aria-label="Não posso na primeira ou na última aula"><table class="dem-disp dem-pontas"><thead><tr><th scope="col">Dia</th>${DEM_TURNOS.flatMap(([, tn]) => DEM_PONTAS.map(([, pn]) => `<th scope="col">${tn}: ${pn}</th>`)).join("")}</tr></thead>
      <tbody>${DEM_DIAS.map(([dc, dn]) => `<tr><th scope="row">${dn}</th>${DEM_TURNOS.flatMap(([tc, tn]) => DEM_PONTAS.map(([pc, pn]) => { const k = `${dc}-${tc}-${pc}`;
          return `<td><input type="checkbox" id="dem_pt_${k}" aria-label="Não posso: ${dn}, ${tn}, ${pn}"${(d.pontas || []).includes(k) ? " checked" : ""}${dis}></td>`; })).join("")}</tr>`).join("")}</tbody></table></div>`)}
    ${sec(7, "Impedimentos fixos", `${DEM_IMPED.map(([k, t]) => `<div class="dem-imp"><label class="dg-passo"><input type="checkbox" id="dem_i_${k}"${imp[k]?.marcado ? " checked" : ""}${dis}> <span>${t}</span></label>
        <input id="dem_ix_${k}" aria-label="Detalhes: ${t}" placeholder="Dias, horários e detalhes" value="${dem_esc(imp[k]?.texto || "")}"${imp[k]?.marcado ? "" : " hidden"}${dis}></div>`).join("")}
      ${area("dem_pessoal", "Motivo de saúde ou pessoal (só o DAPE vê)", d.pessoal, "Não aparece em PDF nem para coordenação.")}`)}
    ${sec(8, "Espaços", `<div class="tur-grade-campos">
        ${area("dem_labs", "Laboratório por disciplina", d.labs)}
        ${campo("dem_bloco", "Aulas práticas em bloco (3 ou 4 seguidas)", sel("dem_bloco", ["", "Sim", "Não", "Indiferente"], d.bloco))}
        ${area("dem_campo", "Campo, DIEPE ou outro espaço", d.campo)}</div>`)}
    ${sec(9, "Sábados letivos, recuperação e exame", `<div class="tur-grade-campos">
        ${campo("dem_sabados", "Sábados letivos", sel("dem_sabados", ["", "Disponível", "Disponível em parte", "Indisponível"], d.sabados))}
        ${campo("dem_recex", "Recuperação e exame nos horários especiais (13:00 e 17:30)", sel("dem_recex", ["", "Disponível", "Indisponível"], d.recex))}
        ${area("dem_sabObs", "Observação sobre sábados", d.sabObs)}</div>`)}
    ${sec(10, "Afastamentos e capacitação previstos", area("dem_afast", "Datas e tipo (licença, capacitação, férias planejadas…)", d.afast))}
    ${sec(11, "Aulas em parceria", area("dem_parceria", "Colega, disciplina e turma (aula conjunta ou interdisciplinar)", d.parceria))}
    ${sec(12, "Observações", area("dem_obs", "Escreva o que mais ajudaria a montar o seu horário", d.obs))}
    ${sec(13, "Envio", `<label class="dg-passo"><input type="checkbox" id="dem_ciencia"${d.ciencia ? " checked" : ""}${dis}> <span>Declaro que as informações estão corretas e sei que são preferências: o horário é organizado pelo DAPE.</span></label>`)}`;
}

function dem_lerForm(dlg) {
    const v = id => dlg.querySelector("#" + id)?.value?.trim() || "";
    const d = {
        regime: v("dem_regime"), vinculo: v("dem_vinculo"), fimContrato: v("dem_fimContrato"), funcao: v("dem_funcao"),
        maxDia: v("dem_maxDia"), maxSeguidas: v("dem_maxSeguidas"), geminadas: v("dem_geminadas"), distribuicao: v("dem_distribuicao"), janela: v("dem_janela"), maxDias: v("dem_maxDias"),
        prd: [0, 1].map(i => v(`dem_prd${i}`)), pgd: [v("dem_pgd0")],
        agrup3: v("dem_agrup3"), agrup5: v("dem_agrup5"), pontas: [],
        disp: {}, posicao: {}, imped: {},
        pessoal: v("dem_pessoal"), labs: v("dem_labs"), bloco: v("dem_bloco"), campo: v("dem_campo"),
        sabados: v("dem_sabados"), recex: v("dem_recex"), sabObs: v("dem_sabObs"), afast: v("dem_afast"), parceria: v("dem_parceria"), obs: v("dem_obs"),
        ciencia: dlg.querySelector("#dem_ciencia")?.checked || false
    };
    DEM_DIAS.forEach(([dc]) => DEM_TURNOS.forEach(([tc]) => { const k = `${dc}-${tc}`, x = v(`dem_d_${k}`); if (x) d.disp[k] = { v: x, motivo: x === "Não posso" ? v(`dem_m_${k}`) : "" }; }));
    DEM_POSICOES.forEach(([k]) => { if (v(`dem_p_${k}`)) d.posicao[k] = v(`dem_p_${k}`); });
    DEM_DIAS.forEach(([dc]) => DEM_TURNOS.forEach(([tc]) => DEM_PONTAS.forEach(([pc]) => { const k = `${dc}-${tc}-${pc}`; if (dlg.querySelector(`#dem_pt_${k}`)?.checked) d.pontas.push(k); })));
    DEM_IMPED.forEach(([k]) => { const m = dlg.querySelector(`#dem_i_${k}`)?.checked; if (m) d.imped[k] = { marcado: true, texto: v(`dem_ix_${k}`) }; });
    return d;
}
function dem_validar(d, peloDape) {
    const esp = d.especial, hm = t => !t || /^\d{1,2}:\d{2}$/.test(t);
    if (esp && (!hm(esp.de) || !hm(esp.ateH))) return ["Horário da portaria: use o formato 13:00."];
    if (esp && esp.ate && !/^\d{2}\/\d{2}\/\d{4}$/.test(esp.ate)) return ["Vale até: use dd/mm/aaaa."];
    const erros = [];
    const turno = x => x ? x.split("-")[1] : "", dia = x => x ? x.split("-")[0] : "";
    if (!d.ciencia && !peloDape) erros.push("Marque a declaração da seção 13.");
    if (d.vinculo === "Substituto" && d.fimContrato && !/^\d{2}\/\d{2}\/\d{4}$/.test(d.fimContrato)) erros.push("Fim do contrato: use dd/mm/aaaa.");
    const g = dem_prdDias(d.pgd)[0];
    d.prd.forEach((x, i) => { if (x && x === g) erros.push(`PRD ${i + 1}ª opção e PGD no mesmo dia (${dem_rotuloPrd(x)}).`); });
    if (d.prd[0] && d.prd[0] === d.prd[1]) erros.push("PRD: a 2ª opção é igual à 1ª (deixe em branco se não houver outra).");
    Object.entries(d.disp).forEach(([k, x]) => { if (x.v === "Não posso" && !x.motivo) erros.push(`Disponibilidade ${k.replace("-", " ")}: informe o motivo do "Não posso".`); });
    void turno; void dia;
    return erros;
}

/* ---------- nº 299 (item AY): horário especial por portaria (só o DAPE) ----------
   Redução de carga horária, ADS (Ação de Desenvolvimento em Serviço) ou outro.
   Grade dia × turno (pode dar aula / não pode), máximo de turnos por dia e,
   quando a portaria traz horas, a faixa de horário. Sem campo de motivo. */
const DEM_ESP_TIPOS = ["", "Redução de carga horária", "ADS (Ação de Desenvolvimento em Serviço)", "Outro"];
function dem_htmlEspecial(e, soLeitura) {
    const dis = soLeitura ? " disabled" : "";
    const g = e.grade || {};
    return `<fieldset class="dem-sec"><legend>Só o DAPE preenche: horário especial (portaria)</legend>
      <p class="rad-nota">Para redução de carga horária ou ADS. O gerador segue a portaria acima de qualquer pedido. Não escreva o motivo.</p>
      <div class="tur-grade-campos">
        <label class="campo" for="dem_espTipo"><span class="campo-rotulo">Tipo</span><select id="dem_espTipo"${dis}>${DEM_ESP_TIPOS.map(t => `<option value="${t}"${(e.tipo || "") === t ? " selected" : ""}>${t || "— sem horário especial —"}</option>`).join("")}</select></label>
        <label class="campo" for="dem_espPort"><span class="campo-rotulo">Nº da portaria</span><input id="dem_espPort" maxlength="60" value="${dem_esc(e.portaria || "")}"${dis}></label>
        <label class="campo" for="dem_espAte"><span class="campo-rotulo">Vale até</span><input id="dem_espAte" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" value="${dem_esc(e.ate || "")}"${dis}></label>
        <label class="campo" for="dem_espMax"><span class="campo-rotulo">Máximo de turnos por dia</span><select id="dem_espMax"${dis}>${[["", "Sem limite"], ["1", "1 turno"], ["2", "2 turnos"]].map(([v, t]) => `<option value="${v}"${String(e.maxTurnos || "") === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="campo" for="dem_espDe"><span class="campo-rotulo">Horário da portaria: das (opcional)</span><input id="dem_espDe" placeholder="13:00" maxlength="5" value="${dem_esc(e.de || "")}"${dis}></label>
        <label class="campo" for="dem_espAteH"><span class="campo-rotulo">às (opcional)</span><input id="dem_espAteH" placeholder="17:00" maxlength="5" value="${dem_esc(e.ateH || "")}"${dis}></label>
      </div>
      <div class="tabela-rolagem"><table class="dg-tabela dem-esp-grade"><caption>Pode dar aula (desmarque o que a portaria não permite)</caption>
        <thead><tr><th scope="col">Dia</th>${[["M", "Manhã"], ["T", "Tarde"], ["N", "Noite"]].map(([, n]) => `<th scope="col">${n}</th>`).join("")}</tr></thead>
        <tbody>${DEM_OPC_PRD.map(([d, n]) => `<tr><th scope="row">${n}</th>${["M", "T", "N"].map(t => `<td><input type="checkbox" id="dem_esp_${d}-${t}" aria-label="${n}, ${{ M: "manhã", T: "tarde", N: "noite" }[t]}: pode dar aula"${g[`${d}-${t}`] === false ? "" : " checked"}${dis}></td>`).join("")}</tr>`).join("")}</tbody></table></div>
    </fieldset>`;
}
function dem_lerEspecial(dlg) {
    const v = id => (dlg.querySelector("#" + id)?.value || "").trim();
    const tipo = v("dem_espTipo");
    if (!tipo) return null;
    const grade = {};
    DEM_OPC_PRD.forEach(([d]) => ["M", "T", "N"].forEach(t => { const c = dlg.querySelector(`#dem_esp_${d}-${t}`); if (c && !c.checked) grade[`${d}-${t}`] = false; }));
    return { tipo, portaria: v("dem_espPort"), ate: v("dem_espAte"), maxTurnos: v("dem_espMax"), de: v("dem_espDe"), ateH: v("dem_espAteH"), grade };
}
function dem_seloEspecial(e) {
    if (!e || !e.tipo) return "";
    const m = String(e.ate || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const vencida = m && new Date(+m[3], +m[2] - 1, +m[1], 23, 59) < new Date();
    const curto = /ADS/.test(e.tipo) ? "ADS" : /Redu/.test(e.tipo) ? "Redução de CH" : "Horário especial";
    return ` <span class="dg-selo ${vencida ? "dg-alerta" : "dg-info"}">${curto}${e.portaria ? ` (portaria ${dem_esc(e.portaria)})` : ""}${vencida ? " — vencida" : ""}</span>`;
}

// alvo (v27, item AP): { siape, nome, dados } quando o DAPE edita a demanda de um professor
function dem_abrirFormulario(periodo, botao, soLeitura, alvo) {
    const minha = alvo ? { dados: alvo.dados } : DEM.minhas.find(m => m.periodo === periodo);
    const d = minha ? minha.dados || {} : {};
    let dlg = document.getElementById("dialogoDemandas");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoDemandas"; dlg.className = "a11y-dialogo dialogo-login dem-dialogo";
        dlg.setAttribute("aria-labelledby", "demTitulo");
        document.body.appendChild(dlg);
        dlg.addEventListener("close", () => dlg.__volta?.focus());
    }
    dlg.__volta = botao;
    const per = DEM.periodos.find(p => p.periodo === periodo);
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="demTitulo">${alvo ? `Demanda de ${dem_esc(alvo.nome)} — ${dem_esc(periodo)}` : `Demandas para o horário ${dem_esc(periodo)}`}</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        ${alvo ? `<p class="rad-nota">Edição feita pelo DAPE (fica registrada com o seu nome). O professor não recebe e-mail.${d._origem ? ` Origem: ${dem_esc(d._origem)}.` : ""}</p>`
          : `<p class="rad-nota">${per?.aberto ? `Aberto até ${dem_esc(per.fecha)}. Você pode alterar até lá.` : "Período encerrado: só leitura."} Quanto mais você preencher, melhor o DAPE consegue montar o horário.</p>`}
        ${alvo ? `<fieldset class="dem-sec"><legend>Só o DAPE preenche: PRD rotativa ou fixa</legend>
          <fieldset class="dem-subsec"><legend>PRD do ano passado (marque o dia ou os dias)</legend><div class="dem-dias-sem">${DEM_OPC_PRD.map(([v, t]) => `<label class="campo-check"><input type="checkbox" name="dem_prdAnt" value="${v}"${String(d.prdAnterior || "").split(/[;, ]+/).includes(v) ? " checked" : ""}${soLeitura ? " disabled" : ""}> ${t}</label>`).join("")}</div></fieldset>
          <p class="rad-nota">PRD rotativa: o dia do ano passado não é repetido.</p>
          <label class="campo-check"><input type="checkbox" id="dem_prdMax"${d.prdPrioridade === "MAXIMA" ? " checked" : ""}${soLeitura ? " disabled" : ""}> PRD fixa (documento da Direção Geral): a 1ª opção nunca cede e não roda</label>
          <p class="rad-nota">Não escreva o motivo aqui (pode ser dado sensível). O professor não vê estes campos.</p></fieldset>` : ""}
        ${alvo ? dem_htmlEspecial(d.especial || {}, soLeitura) : ""}
        <form id="demForm" novalidate>${dem_formHTML(d, soLeitura)}</form>
        <div class="ch-aviso" id="demErro" role="alert" hidden></div>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>${soLeitura ? "Fechar" : "Cancelar"}</button>
          ${soLeitura ? "" : `<button type="button" class="btn-pdf" id="demEnviar">${minha ? "Salvar alterações" : "Enviar"}</button>`}</div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    dlg.querySelectorAll("select[id^=dem_d_]").forEach(s => s.onchange = () => {
        const m = dlg.querySelector("#dem_m_" + s.id.slice(6)); m.hidden = s.value !== "Não posso"; if (!m.hidden) m.focus();
    });
    DEM_IMPED.forEach(([k]) => { const c = dlg.querySelector(`#dem_i_${k}`); if (c) c.onchange = () => { const t = dlg.querySelector(`#dem_ix_${k}`); t.hidden = !c.checked; if (c.checked) t.focus(); }; });
    const enviar = dlg.querySelector("#demEnviar");
    if (enviar) enviar.onclick = async () => {
        const dados = dem_lerForm(dlg);
        // nº 299: horário especial (portaria) — só o DAPE grava; o professor não vê nem altera
        if (alvo) { const e = dem_lerEspecial(dlg); if (e) dados.especial = e; } else if (d.especial) dados.especial = d.especial;
        const erros = dem_validar(dados, !!alvo), er = dlg.querySelector("#demErro");
        if (alvo && d._origem) dados._origem = d._origem;
        // nº 285: prioridade máxima do PRD (marcada só pelo DAPE; mantida quando o professor reenvia)
        if (alvo) { dados.prdPrioridade = dlg.querySelector("#dem_prdMax")?.checked ? "MAXIMA" : ""; dados.prdAnterior = [...dlg.querySelectorAll("input[name=dem_prdAnt]:checked")].map(c => c.value).join(";"); }
        else { if (d.prdPrioridade) dados.prdPrioridade = d.prdPrioridade; if (d.prdAnterior) dados.prdAnterior = d.prdAnterior; }
        if (erros.length) { er.hidden = false; er.innerHTML = `<strong>Confira:</strong><ul>${erros.map(e => `<li>${dem_esc(e)}</li>`).join("")}</ul>`; er.scrollIntoView({ block: "nearest" }); return; }
        enviar.disabled = true; enviar.textContent = "Enviando…";
        const r = alvo ? await dem_api("demandaDapeSalvar", { periodo, siape: alvo.siape, dados }) : await dem_api("demandaSalvar", { periodo, dados });
        enviar.disabled = false; enviar.textContent = minha ? "Salvar alterações" : "Enviar";
        if (!r || !r.ok) { er.hidden = false; er.textContent = r?.erro || "Não foi possível enviar."; return; }
        dlg.close();
        if (alvo) {
            window.avisarLeitor?.(`Demanda de ${alvo.nome} salva.`); saga_avisoCarga?.(`Demanda de ${alvo.nome} salva.`, false);
            // nº 286: atualiza só a linha do professor, sem recarregar o painel inteiro
            const lista = DEM.painel?.demandas, box = document.getElementById("resumoCH");
            const it = lista && lista.find(x => String(x.siape) === String(alvo.siape));
            if (it && box) {
                const agora = new Date(), z = n => String(n).padStart(2, "0");
                it.dados = dados; it.atualizadoEm = `${z(agora.getDate())}/${z(agora.getMonth() + 1)}/${agora.getFullYear()} ${z(agora.getHours())}:${z(agora.getMinutes())}`;
                const y = window.scrollY; dem_renderPainel(box); window.scrollTo(0, y);
                box.querySelector(`[data-dem-editar="${alvo.siape}"]`)?.focus({ preventScroll: true });
            } else gerarTelaDemandas();
            return;
        }
        window.avisarLeitor?.(r.novo ? "Formulário enviado. Você vai receber o recibo por e-mail." : "Alterações salvas.");
        saga_avisoCarga?.(r.novo ? "Formulário enviado. Recibo por e-mail." : "Alterações salvas.", false);
        dem_atualizarCartao();
    };
    dlg.showModal();
}

/* ---------- painel do DAPE ---------- */
async function gerarTelaDemandas() {
    const box = document.getElementById("resumoCH");
    box.style.display = "block";
    if (typeof cob_ehDape === "function" && !cob_ehDape()) { box.innerHTML = `<p class="ch-aviso">O painel de demandas é exclusivo do DAPE.</p>`; return; }
    box.innerHTML = `<div class="relatorio-placeholder" role="status">Reunindo as demandas…</div>`;
    let r = await dem_api("demandaListar", { periodo: DEM.periodoDape || "" });
    if (!r || !r.ok) { box.innerHTML = `<p class="ch-aviso">${dem_esc(r?.erro || "A área restrita não respondeu.")}</p>`; return; }
    if (!DEM.periodoDape && r.periodos.length) {
        DEM.periodoDape = (r.periodos.find(p => p.aberto) || r.periodos[r.periodos.length - 1]).periodo;
        r = await dem_api("demandaListar", { periodo: DEM.periodoDape });
    }
    DEM.painel = r;
    dem_renderPainel(box);
}

function dem_contagens(demandas) {
    const disp = {}, prd = {}, pgd = {};
    demandas.forEach(x => {
        Object.entries(x.dados.disp || {}).forEach(([k, v]) => { (disp[k] = disp[k] || { Prefiro: 0, Indiferente: 0, Evitar: 0, "Não posso": 0 })[v.v]++; });
        const p1 = dem_prdDias(x.dados.prd)[0], g1 = dem_prdDias(x.dados.pgd)[0];
        if (p1) prd[p1] = (prd[p1] || 0) + 1;
        if (g1) pgd[g1] = (pgd[g1] || 0) + 1;
    });
    return { disp, prd, pgd };
}

function dem_renderPainel(box) {
    const { periodos, demandas, professores } = DEM.painel;
    const per = periodos.find(p => p.periodo === DEM.periodoDape);
    const enviaram = new Set(demandas.map(d => d.siape));
    const faltam = professores.filter(p => !enviaram.has(p.siape));
    const c = dem_contagens(demandas);
    const max = Math.max(1, ...Object.values(c.disp).map(x => x["Não posso"] + x.Evitar));
    const choques = Object.entries(c.prd).concat(Object.entries(c.pgd).map(([k, n]) => [k + " (PGD)", n])).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);
    box.innerHTML = `
      <div class="rad-titulo"><strong>Demandas dos professores para o horário</strong>${per ? ` — ${dem_esc(per.periodo)}` : ""}</div>
      <div class="dg-topo">
        <label class="campo" for="demPer"><span class="campo-rotulo">Período</span>
          <select id="demPer">${periodos.map(p => `<option${p.periodo === DEM.periodoDape ? " selected" : ""}>${dem_esc(p.periodo)}</option>`).join("") || "<option value=''>Nenhum período</option>"}</select></label>
        <button type="button" class="btn-secundario" id="demNovoPer">Abrir ou alterar período</button>
        ${per ? `<button type="button" class="btn-secundario" id="demImportar">Importar respostas (arquivo)</button><input type="file" id="demArquivo" accept=".json,application/json" hidden>
          <button type="button" class="btn-secundario" id="demPrdAntBtn">Importar PRD do ano passado</button><input type="file" id="demPrdAntArq" accept=".txt,.tsv,.csv,text/plain,text/csv" hidden>` : ""}
      </div>
      ${per ? `<p class="dg-resumo" role="status"><span class="dg-selo ${per.aberto ? "dg-ok" : "dg-info"}">${dem_esc(per.situacao)}</span> de ${dem_esc(per.abre)} a ${dem_esc(per.fecha)} ·
        <strong>${demandas.length}</strong> de ${professores.length} professores enviaram.</p>` : `<p class="ch-aviso">Nenhum período cadastrado. Use "Abrir ou alterar período" (ex.: 2027/2, de abril a maio de 2027).</p>`}
      ${DEM.relatorioPrdAnt ? (() => { const r = DEM.relatorioPrdAnt; return `<div class="ch-aviso" role="status"><strong>Importação da PRD do ano passado (${dem_esc(r.em)}):</strong> ${r.ok} gravada(s)${r.iguais ? `; ${r.iguais} já estavam iguais` : ""}${r.erro.length ? `; não gravadas: ${dem_esc(r.erro.join(", "))}` : ""}${r.semDemanda.length ? `.<br>Sem demanda neste período ou com nome diferente (${r.semDemanda.length}): ${dem_esc(r.semDemanda.join(", "))}` : ""}.</div>`; })() : ""}
      ${faltam.length && per ? `<details class="dg-opcionais"><summary>Faltam ${faltam.length} professores</summary><ul>${faltam.map(f => `<li>${dem_esc(f.nome)}${f.temEmail ? "" : " (sem e-mail cadastrado)"}</li>`).join("")}</ul>
        ${per.aberto ? `<button type="button" class="btn-secundario" id="demLembrar">Enviar lembrete a quem falta</button>` : ""}</details>` : ""}
      ${demandas.length ? `
      <h3 class="etp-sub">Mapa de disponibilidade</h3>
      <p class="rad-nota">Em cada casa: quantos marcaram <strong>Não posso</strong> e <strong>Evitar</strong>. Quanto mais forte a cor, mais restrição.</p>
      <div class="table-responsive" tabindex="0" aria-label="Mapa de disponibilidade"><table class="dem-mapa"><thead><tr><th scope="col">Dia</th>${DEM_TURNOS.map(t => `<th scope="col">${t[1]}</th>`).join("")}</tr></thead>
        <tbody>${DEM_DIAS.map(([dc, dn]) => `<tr><th scope="row">${dn}</th>${DEM_TURNOS.map(([tc]) => { const x = c.disp[`${dc}-${tc}`] || { "Não posso": 0, Evitar: 0, Prefiro: 0 }; const n = x["Não posso"] + x.Evitar;
          return `<td style="--int:${(n / max).toFixed(2)}">${x["Não posso"]} não posso · ${x.Evitar} evitar<br><small>${x.Prefiro} prefiro</small></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
      <h3 class="etp-sub">PRD e PGD (1ª opção)</h3>
      ${choques.length ? `<p class="ch-aviso">Choques: ${choques.map(([k, n]) => `${n} professores pediram ${dem_esc(dem_rotuloPrd(k.replace(" (PGD)", "")))}${k.endsWith("(PGD)") ? " para PGD" : " para PRD"}`).join("; ")}.</p>` : `<p class="rad-nota">Nenhum dia com 3 ou mais pedidos na 1ª opção.</p>`}
      <h3 class="etp-sub">Respostas</h3>
      <div class="table-responsive" tabindex="0" aria-label="Respostas dos professores"><table class="dg-tabela"><thead><tr><th>Professor</th><th>Enviado</th><th>PRD (1ª e 2ª opção, dia inteiro)</th><th>PGD (dia inteiro)</th><th>Não posso</th><th>Observações</th><th><span class="sr-only">Ações</span></th></tr></thead>
        <tbody>${demandas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map(x => `<tr><td><strong>${dem_esc(x.nome)}</strong>${x.dados.prdPrioridade === "MAXIMA" ? ` <span class="dg-selo dg-info">PRD fixa</span>` : ""}${dem_seloEspecial(x.dados.especial)}${x.dados.prdAnterior ? ` <span class="dg-selo">PRD no ano passado: ${dem_esc(String(x.dados.prdAnterior).split(/[;, ]+/).map(dem_rotuloPrd).join(", "))}</span>` : ""}${x.dados.pessoal ? `<br><span class="dg-selo dg-aviso" title="${dem_esc(x.dados.pessoal)}">motivo pessoal</span>` : ""}</td>
          <td>${dem_esc(x.atualizadoEm || x.enviadoEm)}</td>
          <td>${dem_prdDias(x.dados.prd).map((p, i) => `${i + 1}ª ${dem_esc(dem_rotuloPrd(p))}`).join("<br>") || "—"}</td>
          <td>${dem_prdDias(x.dados.pgd).map(dem_rotuloPrd).map(dem_esc).join("<br>") || "—"}</td>
          <td>${Object.entries(x.dados.disp || {}).filter(([, v]) => v.v === "Não posso").map(([k, v]) => `${dem_esc(k.replace("-", " "))}: ${dem_esc(v.motivo)}`).join("<br>") || "—"}</td>
          <td>${dem_esc(x.dados.obs || "")}${x.dados._origem ? `<br><span class="dg-selo dg-info">${dem_esc(x.dados._origem)}</span>` : ""}</td>
          <td><button type="button" class="btn-secundario" data-dem-editar="${dem_esc(x.siape)}" aria-label="Editar a demanda de ${dem_esc(x.nome)}">Editar</button></td></tr>`).join("")}</tbody></table></div>
      <div class="comp-acoes"><button type="button" class="btn-secundario" id="demCsv">Baixar planilha (CSV)</button></div>` : ""}`;
    const $ = s => box.querySelector(s);
    $("#demPer").onchange = e => { DEM.periodoDape = e.target.value; gerarTelaDemandas(); };
    $("#demNovoPer").onclick = () => dem_dialogoPeriodo(per);
    if ($("#demLembrar")) $("#demLembrar").onclick = () => dem_lembrar(faltam);
    if ($("#demCsv")) $("#demCsv").onclick = dem_csv;
    box.querySelectorAll("[data-dem-editar]").forEach(b => b.onclick = () => {
        const x = demandas.find(y => y.siape === b.dataset.demEditar);
        if (x) dem_abrirFormulario(DEM.periodoDape, b, false, { siape: x.siape, nome: x.nome, dados: JSON.parse(JSON.stringify(x.dados || {})) });
    });
    if ($("#demPrdAntBtn")) { $("#demPrdAntBtn").onclick = () => $("#demPrdAntArq").click(); $("#demPrdAntArq").onchange = e => dem_importarPrdAnterior(e.target.files[0]); }
    if ($("#demImportar")) { $("#demImportar").onclick = () => $("#demArquivo").click(); $("#demArquivo").onchange = e => dem_importar(e.target.files[0]); }
    window.verificarRolagemTabelas?.();
}

function dem_dialogoPeriodo(per) {
    let dlg = document.getElementById("dialogoDemPer");
    if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "dialogoDemPer"; dlg.className = "a11y-dialogo dialogo-login";
        dlg.setAttribute("aria-labelledby", "demPerTitulo");
        document.body.appendChild(dlg);
    }
    const ano = new Date().getFullYear();
    dlg.innerHTML = `
      <div class="a11y-cabeca"><h2 id="demPerTitulo">Abrir ou alterar período</h2>
        <button type="button" class="a11y-fechar" data-fechar aria-label="Fechar"><svg class="icone" aria-hidden="true" focusable="false"><use href="#i-fechar"/></svg></button></div>
      <div class="a11y-corpo">
        <p class="rad-nota">Ex.: 2027/2 abre em abril de 2027. O professor só consegue enviar entre as duas datas.</p>
        <label class="campo" for="dpPer"><span class="campo-rotulo">Período</span><input id="dpPer" placeholder="${ano + 1}/1" value="${dem_esc(per?.periodo || "")}"></label>
        <label class="campo" for="dpAbre"><span class="campo-rotulo">Abre em</span><input id="dpAbre" inputmode="numeric" placeholder="dd/mm/aaaa" value="${dem_esc(per?.abre || "")}"></label>
        <label class="campo" for="dpFecha"><span class="campo-rotulo">Prazo final</span><input id="dpFecha" inputmode="numeric" placeholder="dd/mm/aaaa" value="${dem_esc(per?.fecha || "")}"></label>
        <fieldset class="dem-sec"><legend>Dias sem PRD (para todos os professores)</legend>
          <p class="rad-nota">Ex.: quarta-feira, dia da reunião de professores. Só a PRD fixa (determinação da Direção Geral) não segue esta regra.</p>
          <div class="dem-dias-sem">${DEM_OPC_PRD.map(([d, n]) => `<label class="campo-check"><input type="checkbox" name="dpSemPrd" value="${d}"${String(per?.semPrd || "").split(/[;, ]+/).includes(d) ? " checked" : ""}> ${n}</label>`).join("")}</div>
        </fieldset>
        <p class="ch-aviso" id="dpErro" role="alert" hidden></p>
        <div class="comp-acoes"><button type="button" class="btn-secundario" data-fechar>Cancelar</button><button type="button" class="btn-pdf" id="dpSalvar">Salvar período</button></div>
      </div>`;
    dlg.querySelectorAll("[data-fechar]").forEach(b => b.onclick = () => dlg.close());
    dlg.querySelector("#dpSalvar").onclick = async () => {
        const v = id => dlg.querySelector(id).value.trim();
        const semPrd = [...dlg.querySelectorAll("input[name=dpSemPrd]:checked")].map(c => c.value).join(";");
        const r = await dem_api("demandaPeriodoSalvar", { periodo: v("#dpPer"), abre: v("#dpAbre"), fecha: v("#dpFecha"), obs: per?.obs || "", semPrd });
        if (!r || !r.ok) { const e = dlg.querySelector("#dpErro"); e.hidden = false; e.textContent = r?.erro || "Não foi possível salvar."; return; }
        DEM.periodoDape = v("#dpPer"); dlg.close(); gerarTelaDemandas();
    };
    dlg.showModal();
}

/* ---------- importação de respostas (v27, item AP) ----------
   Arquivo .json preparado a partir de outro formulário (ex.: Google Forms 2027/1):
   { "periodo": "2027/1", "origem": "...", "itens": [ { "nome": "...", "email": "...", "dados": { ...mesmos campos do formulário... } } ] }
   O servidor casa cada nome com a aba Acesso; quem já enviou pelo SAGA não é sobrescrito (só se o DAPE marcar). */
async function dem_importar(arquivo) {
    if (!arquivo) return;
    let j;
    try { j = JSON.parse(await arquivo.text()); } catch (e) { alert("Arquivo inválido: não é um JSON."); return; }
    const itens = Array.isArray(j.itens) ? j.itens.filter(x => x && x.nome && x.dados) : [];
    if (!itens.length) { alert("O arquivo não tem respostas."); return; }
    if (j.periodo && j.periodo !== DEM.periodoDape && !confirm(`O arquivo é do período ${j.periodo}, mas a tela está em ${DEM.periodoDape}. Importar para ${DEM.periodoDape} mesmo assim?`)) return;
    const substituir = confirm(`Importar ${itens.length} resposta(s) para ${DEM.periodoDape}?\n\nOK = importar (quem já tem demanda no SAGA fica como está).\nDepois você pode editar cada uma pelo botão "Editar".`);
    if (!substituir) return;
    const origem = String(j.origem || "arquivo importado").slice(0, 80);
    const r = await dem_api("demandaImportar", { periodo: DEM.periodoDape, origem, itens: itens.slice(0, 200).map(x => ({ nome: x.nome, email: x.email || "", dados: { ...x.dados, _origem: origem } })) });
    if (!r || !r.ok) { alert(r?.erro || "Não foi possível importar."); return; }
    alert(`Importadas: ${r.importados}.` + (r.existentes.length ? `\nJá tinham demanda (mantidas): ${r.existentes.join(", ")}.` : "") + (r.naoEncontrados.length ? `\nNão encontrados na lista de acesso: ${r.naoEncontrados.join(", ")}.` : ""));
    gerarTelaDemandas();
}

/* ---------- nº 293: PRD do ano passado em lote ----------
   Arquivo de texto (tabela copiada da planilha, separada por TAB, ";" ou ","):
   NOME_EXIBICAO | VARIACOES | PRD - SEG M | PRD - SEG T | ... | PRD SEX T, com X nas
   marcações. Um dia conta quando a manhã ou a tarde está marcada. Grava em cada
   demanda que já existe no período (a de quem ainda não tem demanda fica de fora). */
function dem_lerTabelaPrdAnterior(texto) {
    const linhas = String(texto || "").replace(/\r/g, "").split("\n").filter(l => l.trim());
    if (linhas.length < 2) return [];
    const sep = linhas[0].includes("\t") ? "\t" : linhas[0].includes(";") ? ";" : ",";
    const cab = linhas[0].split(sep).map(c => dem_semAcento(c).toUpperCase());
    const iNome = Math.max(0, cab.findIndex(c => /NOME/.test(c)));
    const iVar = cab.findIndex(c => /VARIAC/.test(c));
    const diaDe = c => /SEG/.test(c) ? "SEG" : /TER/.test(c) ? "TER" : /QUA/.test(c) ? "QUA" : /QUI/.test(c) ? "QUI" : /SEX/.test(c) ? "SEX" : "";
    const colDia = cab.map((c, i) => /PRD/.test(c) ? diaDe(c) : "");
    return linhas.slice(1).map(l => {
        const v = l.split(sep);
        const dias = [...new Set(colDia.map((d, i) => d && /\S/.test(v[i] || "") ? d : "").filter(Boolean))];
        return { nome: String(v[iNome] || "").trim(), variacao: iVar >= 0 ? String(v[iVar] || "").trim() : "", dias };
    }).filter(x => x.nome);
}
function dem_semAcento(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
async function dem_importarPrdAnterior(arquivo) {
    if (!arquivo) return;
    const tab = dem_lerTabelaPrdAnterior(await arquivo.text());
    if (!tab.length) { alert("Não encontrei a tabela no arquivo (primeira linha com os nomes das colunas)."); return; }
    const n = t => dem_semAcento(t).toUpperCase().replace(/\s+/g, " ").trim();
    const lista = (DEM.painel && DEM.painel.demandas) || [];
    const porNome = new Map(lista.map(x => [n(x.nome), x]));
    // nº 295: nome igual; senão, todas as palavras do nome da tabela no nome da demanda
    // (ou o contrário), ou o mesmo primeiro e último nome; só vale se achar um único
    const pal = t => n(t).split(" ").filter(w => w.length > 2 && !["DOS", "DAS", "DES"].includes(w));
    const achar = nome => {
        const exato = porNome.get(n(nome)); if (exato) return exato;
        const a = pal(nome);
        const c = lista.filter(x => { const b = pal(x.nome); return a.every(w => b.includes(w)) || b.every(w => a.includes(w)) || (a[0] === b[0] && a[a.length - 1] === b[b.length - 1]); });
        return c.length === 1 ? c[0] : null;
    };
    const mudar = [], semDemanda = [];
    tab.filter(x => x.dias.length).forEach(x => {
        const d = achar(x.nome);
        if (!d) { semDemanda.push(x.nome); return; }
        const novo = x.dias.join(";");
        if (String(d.dados.prdAnterior || "") !== novo) mudar.push({ d, novo });
    });
    DEM.relatorioPrdAnt = { ok: 0, erro: [], semDemanda, iguais: tab.filter(x => x.dias.length).length - semDemanda.length, em: new Date().toLocaleTimeString("pt-BR") };
    if (!mudar.length) { const box0 = document.getElementById("resumoCH"); if (box0) dem_renderPainel(box0); alert(`Nada a gravar.${semDemanda.length ? `\nSem demanda no período (ficam de fora): ${semDemanda.join(", ")}.` : ""}`); return; }
    if (!confirm(`Gravar a PRD do ano passado em ${mudar.length} demanda(s) de ${DEM.periodoDape}?` + (semDemanda.length ? `\n\nSem demanda no período (ficam de fora): ${semDemanda.length}.` : ""))) return;
    let ok = 0; const erro = [];
    for (let i = 0; i < mudar.length; i++) {
        const { d, novo } = mudar[i];
        saga_avisoCarga?.(`Gravando PRD do ano passado: ${i + 1} de ${mudar.length}…`, true);
        const dados = { ...d.dados, prdAnterior: novo }; delete dados._editadoDape;
        const r = await dem_api("demandaDapeSalvar", { periodo: DEM.periodoDape, siape: d.siape, dados });
        if (r && r.ok) { d.dados = { ...dados }; ok++; } else erro.push(d.nome);
    }
    saga_avisoCarga?.(`PRD do ano passado gravada em ${ok} demanda(s).`, false);
    DEM.relatorioPrdAnt = { ok, erro, semDemanda, em: new Date().toLocaleTimeString("pt-BR") };
    alert(`Gravadas: ${ok}.` + (erro.length ? `\nNão gravadas: ${erro.join(", ")}.` : "") + (semDemanda.length ? `\nSem demanda no período (ficam de fora): ${semDemanda.join(", ")}.` : ""));
    const box = document.getElementById("resumoCH"); if (box) dem_renderPainel(box);
}

async function dem_lembrar(faltam) {
    const com = faltam.filter(f => f.temEmail);
    if (!com.length) { alert("Nenhum dos professores que faltam tem e-mail cadastrado."); return; }
    // prévia: quem recebe; só envia depois de confirmar
    if (!confirm(`Enviar lembrete por e-mail para ${com.length} professor(es)?\n\n${com.map(f => "• " + f.nome).join("\n")}`)) return;
    const r = await dem_api("demandaLembrar", { periodo: DEM.periodoDape, siapes: com.map(f => f.siape) });
    alert(r && r.ok ? `Lembrete enviado para ${r.enviados} professor(es).${r.semEmail.length ? `\nNão enviado: ${r.semEmail.join(", ")}` : ""}` : (r?.erro || "Não foi possível enviar."));
}

function dem_csv() {
    const { demandas } = DEM.painel;
    const cols = ["Professor", "Enviado", "Regime", "Vínculo", "Fim do contrato", "Função", "Máx. aulas/dia", "Máx. seguidas", "Geminadas", "Distribuição", "Janela", "Máx. dias", "3 aulas", "5 aulas", "Não posso 1ª/última aula",
        "PRD 1ª opção (dia)", "PRD 2ª opção (dia)", "PGD (dia)",
        ...DEM_DIAS.flatMap(([dc, dn]) => DEM_TURNOS.map(([tc, tn]) => `${dn} ${tn}`)),
        ...DEM_POSICOES.map(p => p[1]), ...DEM_IMPED.map(i => i[1]), "Laboratórios", "Práticas em bloco", "Campo/DIEPE", "Sábados", "REC/EX 13:00 e 17:30", "Obs. sábados", "Afastamentos", "Parcerias", "Observações", "Motivo pessoal"];
    const linhas = demandas.map(x => { const d = x.dados;
        return [x.nome, x.atualizadoEm || x.enviadoEm, d.regime, d.vinculo, d.fimContrato, d.funcao, d.maxDia, d.maxSeguidas, d.geminadas, d.distribuicao, d.janela, d.maxDias, d.agrup3, d.agrup5, (d.pontas || []).map(dem_rotuloPonta).join("; "),
            ...[0, 1].map(i => dem_rotuloPrd(dem_prdDias(d.prd)[i]).replace("—", "")), dem_rotuloPrd(dem_prdDias(d.pgd)[0]).replace("—", ""),
            ...DEM_DIAS.flatMap(([dc]) => DEM_TURNOS.map(([tc]) => { const v = (d.disp || {})[`${dc}-${tc}`]; return v ? v.v + (v.motivo ? `: ${v.motivo}` : "") : ""; })),
            ...DEM_POSICOES.map(([k]) => (d.posicao || {})[k] || ""), ...DEM_IMPED.map(([k]) => (d.imped || {})[k] ? (d.imped[k].texto || "Sim") : ""),
            d.labs, d.bloco, d.campo, d.sabados, d.recex, d.sabObs, d.afast, d.parceria, d.obs, d.pessoal]; });
    const csv = [cols, ...linhas].map(l => l.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `DEMANDAS ${DEM.periodoDape.replace("/", "-")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
}

function exportarDemandasPDF() {
    if (!DEM.painel || !DEM.painel.demandas.length) { alert("Ainda não há demandas neste período."); return; }
    const { demandas } = DEM.painel;
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF("l", "mm", "a4");
    const cab = () => pdfCabecalho(pdf, `DEMANDAS PARA O HORÁRIO — ${DEM.periodoDape}`, [`${demandas.length} professor(es) enviaram`], { margem: 10 });
    const topo = cab();
    const estilo = { theme: "grid", styles: { fontSize: 7, cellPadding: 1.2, lineColor: PDF_PADRAO.linha, lineWidth: 0.1, textColor: PDF_PADRAO.texto, valign: "top" },
        headStyles: { ...PDF_PADRAO.cabecalhoTabela }, margin: { left: 10, right: 10, top: pdfAlturaCabecalho(1), bottom: PDF_PADRAO.margemInferior }, didDrawPage: () => cab() };
    const c = dem_contagens(demandas);
    pdf.autoTable({ ...estilo, startY: topo, head: [["Dia", ...DEM_TURNOS.map(t => `${t[1]}: não posso / evitar / prefiro`)]],
        body: DEM_DIAS.map(([dc, dn]) => [dn, ...DEM_TURNOS.map(([tc]) => { const x = c.disp[`${dc}-${tc}`] || { "Não posso": 0, Evitar: 0, Prefiro: 0 }; return `${x["Não posso"]} / ${x.Evitar} / ${x.Prefiro}`; })]) });
    pdf.autoTable({ ...estilo, startY: pdf.lastAutoTable.finalY + 5,
        head: [["Professor", "Regime / vínculo", "PRD", "PGD", "Carga e distribuição", "Não posso (dia e turno)", "Impedimentos e espaços", "Observações"]],
        body: demandas.map(x => { const d = x.dados;
            return [x.nome + (d.pessoal ? "\n(há motivo pessoal: ver no SAGA)" : ""), [d.regime, d.vinculo, d.funcao].filter(Boolean).join("\n"),
                dem_prdDias(d.prd).map((p, i) => `${i + 1}ª ${dem_rotuloPrd(p)}`).join("\n"), dem_prdDias(d.pgd).map(dem_rotuloPrd).join("\n"),
                [d.maxDia && `máx. ${d.maxDia}/dia`, d.maxSeguidas && `máx. ${d.maxSeguidas} seguidas`, d.geminadas && `geminadas: ${d.geminadas}`, d.distribuicao, d.janela && `janela: ${d.janela}`, d.agrup3 && `3 aulas: ${d.agrup3}`, d.agrup5 && `5 aulas: ${d.agrup5}`].filter(Boolean).join("\n"),
                [...Object.entries(d.disp || {}).filter(([, v]) => v.v === "Não posso").map(([k, v]) => `${k.replace("-", " ")}: ${v.motivo}`), ...(d.pontas || []).map(dem_rotuloPonta)].join("\n"),
                [...DEM_IMPED.filter(([k]) => (d.imped || {})[k]).map(([k, t]) => `${t}: ${d.imped[k].texto || "sim"}`), d.labs && `Labs: ${d.labs}`, d.sabados && `Sábados: ${d.sabados}`].filter(Boolean).join("\n"),
                [d.afast, d.parceria, d.obs].filter(Boolean).join("\n")]; }),
        columnStyles: { 0: { cellWidth: 34, fontStyle: "bold" } } });
    pdfRodape(pdf, { margem: 10 });
    pdf.save(`DEMANDAS PARA O HORARIO - ${DEM.periodoDape.replace("/", "-")}`);
}

(function instalarDemandas() {
    // item AS (nº 290): esta tela saiu de Relatórios e foi para a aba "Geração de horário" (js/geracao-aba.js)
    const observar = () => {
        let antes = document.body.classList.contains("logado");
        new MutationObserver(() => {
            const agora = document.body.classList.contains("logado");
            if (agora !== antes) { antes = agora; dem_atualizarCartao(); }
        }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
        if (antes) dem_atualizarCartao();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observar); else observar();
})();
