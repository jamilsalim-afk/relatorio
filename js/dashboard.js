const CALENDARIO_LETIVO = {
  INTEGRADO: {
    semestres: [
      { inicio: "10/02/2026", fim: "20/06/2026" },
      { inicio: "22/07/2026", fim: "27/11/2026" }
    ]
  },

  
  SUPERIOR: {
    semestres: [
      { inicio: "09/02/2026", fim: "26/06/2026" },
      { inicio: "22/07/2026", fim: "04/12/2026" }
    ]
  }
};

// ======================================================
// 🔥 OBTÉM O SEMESTRE ATUAL
// ======================================================
function obterSemestreAtual(modalidade){

    const hoje = new Date();
    hoje.setHours(0,0,0,0);

    const semestres =
        CALENDARIO_LETIVO[modalidade].semestres;

    for(let i=0;i<semestres.length;i++){

        const [di,mi,ai] =
            semestres[i].inicio.split("/");

        const [df,mf,af] =
            semestres[i].fim.split("/");

        const inicio =
            new Date(ai,mi-1,di);

        const fim =
            new Date(af,mf-1,df);

        inicio.setHours(0,0,0,0);
        fim.setHours(23,59,59,999);

        if(
            hoje >= inicio &&
            hoje <= fim
        ){
            return i;
        }

        // Se ainda não começou o próximo semestre,
        // permanece no semestre anterior.
        if(
            i < semestres.length-1
        ){

            const [dni,mni,ani] =
                semestres[i+1].inicio.split("/");

            const proxInicio =
                new Date(ani,mni-1,dni);

            proxInicio.setHours(0,0,0,0);

            if(
                hoje > fim &&
                hoje < proxInicio
            ){
                return i;
            }

        }

    }

    return semestres.length-1;

}

function dentroPeriodoLetivo(dataStr, modalidade){

  const [d,m,a] = dataStr.split('/');
  const data = new Date(a, m-1, d);
  data.setHours(0,0,0,0);

  const periodos = CALENDARIO_LETIVO[modalidade].semestres;

  return periodos.some(p => {

    const [di,mi,ai] = p.inicio.split('/');
    const inicio = new Date(ai, mi-1, di);

    const [df,mf,af] = p.fim.split('/');
    const fim = new Date(af, mf-1, df);

    inicio.setHours(0,0,0,0);
    fim.setHours(23,59,59,999);

    return data >= inicio && data <= fim;
  });
}

/* v23 (pedido nº 88): painel unificado por modalidade — dias letivos,
   aulas, sábados e quantas segundas, terças... já aconteceram — e o
   ranking de professores (mais aulas → menos aulas), só para quem
   está logado (mesma regra do relatório de ranking). As datas de
   recuperação e exames foram para a aba Informações. */
const DASH_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DASH_DIAS_LONGO = ["", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];

function dash_painel(id, titulo, ind, meta, classe){
    const dias = [1,2,3,4,5].map(wd => {
        const ref = ind.sabadosPorDia[wd] || 0;
        return `<li><span class="dash-dia">${DASH_DIAS[wd]}</span><strong>${ind.porDia[wd] || 0}</strong>${ref ? `<small>+${ref} sáb.</small>` : ""}</li>`;
    }).join("");
    return `
    <section class="dash-painel ${classe}" aria-labelledby="${id}">
        <h2 id="${id}">${titulo}</h2>
        <div class="dash-numeros">
            <div class="dash-num"><span>Dias letivos</span><strong>${ind.diasLetivos}</strong><small>de ${meta}</small></div>
            <div class="dash-num"><span>Aulas</span><strong>${ind.aulas.toLocaleString("pt-BR")}</strong></div>
            <div class="dash-num"><span>Sábados letivos</span><strong>${ind.sabados}</strong></div>
        </div>
        ${gerarBarraProgresso(ind.diasLetivos, meta)}
        <h3 class="dash-sub">Dias letivos por dia da semana</h3>
        <ul class="dash-semana" aria-label="Dias letivos por dia da semana em ${titulo}">${dias}
            <li class="dash-sab"><span class="dash-dia">Sáb</span><strong>${ind.sabados}</strong></li></ul>
        <p class="dash-nota">"+ sáb." = sábados letivos que representaram aquele dia.</p>
    </section>`;
}

function gerarDashboard(){

    const integrado = calcularIndicadores(dadosIntegrado, "INTEGRADO");
    const superior1 = calcularIndicadores(dadosSuperior, "SUPERIOR", "1");
    const superior2 = calcularIndicadores(dadosSuperior, "SUPERIOR", "2");
    const ano = typeof anoSelecionado !== "undefined" && anoSelecionado ? anoSelecionado : new Date().getFullYear();
    const agora = new Date().toLocaleString("pt-BR");
    const I = typeof INSTITUICAO !== "undefined" ? INSTITUICAO : {};
    const n = (v, p) => { const x = parseInt(v, 10); return x > 0 ? x : p; };
    const metaInt = n(I.DIAS_LETIVOS_INTEGRADO, 200), metaSup = n(I.DIAS_LETIVOS_SUPERIOR, 100);

    document.getElementById("dashboardContent").innerHTML = `
    <div class="dashboard-header">
        <h1>Dashboard Acadêmico ${ano}</h1>
        <p>Última atualização: ${agora} · contagem até hoje</p>
    </div>
    <div class="dash-unificado">
        ${dash_painel("dashInt", "Integrado (anual)", integrado, metaInt, "dash-int")}
        ${dash_painel("dashSup1", "Superior · 1º semestre", superior1, metaSup, "dash-sup1")}
        ${dash_painel("dashSup2", "Superior · 2º semestre", superior2, metaSup, "dash-sup2")}
    </div>
    <section class="dash-painel dash-ranking" aria-labelledby="dashRankTit">
        <div class="dash-ranking-topo">
            <h2 id="dashRankTit">Ranking de professores por aulas</h2>
            <div class="agenda-alternar sol-filtro" role="group" aria-label="Modalidade do ranking">
                <button type="button" data-dash-rank="total" aria-pressed="true">Todas</button>
                <button type="button" data-dash-rank="integrado" aria-pressed="false">Integrado</button>
                <button type="button" data-dash-rank="superior" aria-pressed="false">Superior</button>
            </div>
        </div>
        <div id="dashRanking" aria-live="polite"></div>
    </section>`;
    dash_ranking();
}

// ranking: mais aulas → menos aulas (mesma contagem da RAD anual)
const DASH_RANK = { campo: "total", cache: null, chave: "" };
function dash_ranking(){
    const box = document.getElementById("dashRanking");
    if (!box) return;
    const logado = document.body.classList.contains("logado");
    if (!logado) {
        box.innerHTML = `<p class="dash-nota">Entre na área restrita para ver o ranking de aulas dos professores.</p>`;
        return;
    }
    if (typeof calcularRanking !== "function") { box.innerHTML = ""; return; }
    const chave = `${typeof anoSelecionado !== "undefined" ? anoSelecionado : ""}|${BASE_GERAL.length}`;
    if (DASH_RANK.chave !== chave) {
        try { DASH_RANK.cache = calcularRanking(); DASH_RANK.chave = chave; }
        catch (e) { console.warn("Ranking:", e); box.innerHTML = ""; return; }
    }
    const campo = DASH_RANK.campo;
    const lista = DASH_RANK.cache.filter(l => l[campo] > 0).sort((a, b) => b[campo] - a[campo] || a.professor.localeCompare(b.professor, "pt-BR"));
    const max = lista.length ? lista[0][campo] : 1;
    let pos = 0, ant = null;
    box.innerHTML = lista.length ? `<ol class="dash-rank-lista" tabindex="0" aria-label="Professores do que tem mais aulas para o que tem menos">${lista.map((l, i) => {
        if (l[campo] !== ant) pos = i + 1; ant = l[campo];
        return `<li><span class="dash-rank-pos">${pos}º</span><span class="dash-rank-nome">${String(l.professor).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))}</span>
            <span class="dash-rank-barra" aria-hidden="true"><span style="width:${Math.max(2, Math.round(l[campo] / max * 100))}%"></span></span>
            <strong class="dash-rank-n">${l[campo]}<span class="sr-only"> aulas</span></strong></li>`;
    }).join("")}</ol><p class="dash-nota">Aulas no ano letivo (mesma contagem da RAD anual e do relatório de ranking).</p>`
        : `<p class="dash-nota">Nenhuma aula encontrada.</p>`;
}

document.addEventListener("click", e => {
    const b = e.target.closest("[data-dash-rank]");
    if (!b) return;
    DASH_RANK.campo = b.dataset.dashRank;
    document.querySelectorAll("[data-dash-rank]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    dash_ranking();
});
// entrou/saiu da área restrita → ranking aparece/some
(function () {
    let logado = null;
    const ver = () => {
        const agora = document.body.classList.contains("logado");
        if (agora === logado) return;
        logado = agora;
        dash_ranking();
    };
    if (document.body) new MutationObserver(ver).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();

function cardDashboard(titulo,d){

return `
<div class="dash-card">

<h2>${titulo}</h2>

<div class="dash-item">
    <span>Dias Letivos</span>
    <strong>${d.diasLetivos}</strong>
</div>

<div class="dash-item">
    <span>Quantidade de Aulas</span>
    <strong>${d.aulas}</strong>
</div>

<div class="dash-item">
    <span>Sábados Letivos</span>
    <strong>${d.sabados}</strong>
</div>

</div>
`;

}

function calcularIndicadores(dados, modalidade, periodo = null){

    let diasLetivos = new Set();
    let sabadosComAula = new Set();

    let aulas = 0;
    let vagas = 0;

    const hoje = new Date();
    hoje.setHours(23,59,59,999);

    let ultimaData = "";
    const valoresSabado = {};

    for(let i=1;i<dados.length;i++){

        const row = dados[i];

        if(row[0]) ultimaData = row[0];

        const dataStr = ultimaData;

        if(!dataStr) continue;

        // 🔥 Filtra pelo período quando informado
        if(periodo !== null){

            const periodoLinha =
                obterPeriodoRelatorio(dataStr, modalidade);

            if(periodoLinha !== periodo)
                continue;

        }

        const [d,m,a] = dataStr.split('/');

        const data =
            new Date(a,m-1,d);

        // ignora datas futuras
        if(data > hoje)
            continue;

        // ignora fora do calendário letivo
        if(!dentroPeriodoLetivo(dataStr, modalidade))
            continue;

        // ignora feriados
        if(isFeriado(dataStr))
            continue;

        const horario =
            normalizarTexto(row[1] || "");

        const linhaIgnorada =
            horario.includes("INTERVALO") ||
            horario.includes("[+]") ||
            horario.includes("[R]") ||
            horario.includes("*");

        let temAulaNoDia = false;

        if(!linhaIgnorada){

            for(let j=2;j<row.length;j++){

                const val =
                    (row[j] || "").trim();

                if(!val)
                    continue;

                // 🔥 só conta como aula "DISCIPLINA - PROFESSOR"
                // (reserva, estudos, PPS, reunião, nome da turma,
                //  não são aula; [REC] e [EX] contam — mesma regra da RAD)
                if(ehAulaValida(val)) aulas++;

                // 🔥 Mesma regra da aba "Sábados": células de aula
                // extra [+], reposição [R] ou marcadas com * não
                // tornam o dia letivo (antes eram contadas, o que
                // inflava os sábados/dias letivos).
                const valNorm =
                    normalizarTexto(val);

                const celulaIgnorada =
                    valNorm.includes("INTERVALO") ||
                    valNorm.includes("[+]") ||
                    valNorm.includes("[R]") ||
                    valNorm === "*";

                if(!celulaIgnorada){
                    temAulaNoDia = true;
                }

                const norm =
                    normalizarTexto(val);

                if(
                    norm.includes("RESERVA ENSINO") ||
                    norm.includes("ESTUDOS INDIVIDUAIS")
                ){
                    vagas++;
                }

            }

        }

        if(temAulaNoDia){

            diasLetivos.add(dataStr);

            if(data.getDay() === 6){

                sabadosComAula.add(dataStr);
                (valoresSabado[dataStr] = valoresSabado[dataStr] || []).push(...row.slice(1));

            }

        }

    }

    // v23: quantos de cada dia da semana e a que dia cada sábado se refere
    const porDia = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, sabadosPorDia = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    diasLetivos.forEach(ds => {
        const [dd, mm, aa] = ds.split('/').map(Number);
        const wd = new Date(aa, mm - 1, dd).getDay();
        if (wd >= 1 && wd <= 5) porDia[wd]++;
        else if (wd === 6 && typeof etp_refDoSabado === "function") {
            const r = etp_refDoSabado(ds, valoresSabado[ds] || []);
            if (r) sabadosPorDia[r]++;
        }
    });

    return{

        porDia,

        sabadosPorDia,

        diasLetivos:
            diasLetivos.size,

        aulas,

        vagas,

        sabados:
            sabadosComAula.size

    };

}

function gerarBarraProgresso(valor,total){

    const percentual =
        Math.min(
            (valor/total)*100,
            100
        );

    return `
        <div class="progress-container">

            <div
                class="progress-bar"
                style="width:${percentual}%">
            </div>

        </div>

        <small>
            ${percentual.toFixed(1)}%
        </small>
    `;
}
