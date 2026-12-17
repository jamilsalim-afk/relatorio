// v26 (itens AE e AG): semestres de cada modalidade vêm da planilha DATAS (js/instituicao.js)
const CALENDARIO_LETIVO = {};

// ======================================================
// 🔥 OBTÉM O SEMESTRE ATUAL
// ======================================================
function obterSemestreAtual(modalidade){

    const hoje = new Date();
    hoje.setHours(0,0,0,0);

    const semestres =
        (CALENDARIO_LETIVO[modalidade] || { semestres: [] }).semestres;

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

  const periodos = (CALENDARIO_LETIVO[modalidade] || { semestres: [] }).semestres;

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
   aulas, sábados e quantas segundas, terças... já aconteceram. As datas
   de recuperação e exames foram para a aba Informações.
   v23.1 (pedido nº 90): o ranking de professores NÃO fica no Dashboard,
   que é público; ele está só na área restrita (Relatórios → Ranking). */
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
    </div>`;
}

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

                if (typeof regra_textoVaga === "function" && regra_textoVaga(norm, "")) {   // v26: textos de vaga da REGRAS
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
            const r = etp_refDoSabado(ds, valoresSabado[ds] || [], modalidade);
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
