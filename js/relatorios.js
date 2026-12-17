function extrairDisciplinaRelatorio(valor) {
  if (!valor) return "";

  if (!valor.includes(" - ")) return "";

  const partes = valor.split(" - ");

  const disciplina = partes[0]?.trim();
  const professor = partes[1]?.trim();

  // regra principal: só vale se tiver os dois lados
  if (!disciplina || !professor) return "";

  // bloqueios de lixo comum
  const bloqueados = [
    "INTERVALO",
    "REUNIÃO",
    "REUNIAO",
    "ALMOÇO",
    "ALMOCO",
    "EVENTO",
    "ATIVIDADE"
  ];

  if (bloqueados.includes(disciplina.toUpperCase())) return "";

  return disciplina;
}

const Relatorio = {
  tipo: "",
  professor: "",
  turma: "",
  disciplina: "",
  periodo: ""
};

function inicializarRelatorio() {
  const tipo = document.getElementById("selectTipoRelatorio").value;

  Relatorio.tipo = tipo;
  Relatorio.professor = "";
  Relatorio.turma = "";
  Relatorio.disciplina = "";
  Relatorio.periodo = "";

  // 🔥 LIMPEZA TOTAL DA TELA
  const container = document.getElementById("relatorioContainer");
  const placeholder = document.getElementById("relatorioPlaceholder");

  container.style.display = "none";
  placeholder.style.display = "block";

  // limpa tabelas antigas
  // v27 (nº 256): os ids certos são tabelaResumoRelatorio / tabelaDetalhadaRelatorio (os antigos ficam por segurança)
  const t1 = document.getElementById("tabelaResumoRelatorio") || document.getElementById("tabelaRelatorioResumo");
  const t2 = document.getElementById("tabelaDetalhadaRelatorio") || document.getElementById("tabelaRelatorioDetalhado");
  const ref = document.getElementById("referenciasRelatorio"); if (ref) ref.innerHTML = "";
  const rch = document.getElementById("resumoCH"); if (rch) { rch.innerHTML = ""; rch.style.display = "none"; }

  [t1, t2].forEach(t => { if (!t) return; const th = t.querySelector("thead"), tb = t.querySelector("tbody"); if (th) th.innerHTML = ""; if (tb) tb.innerHTML = ""; });

  esconderTodosSelects();

  if (!tipo) return;

  container.style.display = "block";
  placeholder.style.display = "none";

  if (tipo === "professor") {
    document.getElementById("selectProfessorRelatorio").style.display = "block";
    carregarListaProfessoresRelatorio();
  }

  if (tipo === "turma") {
    document.getElementById("selectTurmaRelatorio").style.display = "block";
    carregarListaTurmasRelatorio();
  }

  if (tipo === "disciplina") {
    document.getElementById("selectTurmaRelatorio").style.display = "block";
    document.getElementById("selectDisciplinaRelatorio").style.display = "block";
    carregarListaTurmasRelatorio();
  }
}

function carregarListaProfessoresRelatorio() {

    const select =
        document.getElementById(
            "selectProfessorRelatorio"
        );

    if (!select) return;

    select.innerHTML =
        '<option value="">Selecione o professor</option>';

    const professoresAtivos =
        Object.keys(INDEX_PROFESSOR)
            .map(nomeCurto =>
                obterNomeCompletoProfessor(
                    nomeCurto
                )
            )
            .filter(nome => nome)
            .sort((a, b) =>
                a.localeCompare(
                    b,
                    "pt-BR"
                )
            );

    professoresAtivos.forEach(nome => {

        select.innerHTML += `
            <option value="${nome}">
                ${nome}
            </option>
        `;
    });

    select.onchange = () => {

        Relatorio.professor =
            select.value;

        gerarRelatorio();
    };
}

function carregarListaTurmasRelatorio() {

  const select = document.getElementById("selectTurmaRelatorio");

  select.innerHTML = '<option value="">Selecione a turma</option>';

  Object.keys(INDEX_TURMA)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .forEach(t => {
      select.innerHTML += `<option value="${t}">${t}</option>`;
    });

  select.onchange = () => {
    Relatorio.turma = select.value;

    if (Relatorio.tipo === "disciplina") {
      carregarDisciplinasRelatorio();
    } else {
      gerarRelatorio();
    }
  };
}

function carregarDisciplinasRelatorio() {

    const select =
        document.getElementById(
            "selectDisciplinaRelatorio"
        );

    select.innerHTML =
        '<option value="">Selecione a disciplina</option>';

    const set = new Set();

    BASE_GERAL.forEach(a => {

        if (a.turma !== Relatorio.turma)
            return;

        const disciplina =
            extrairDisciplinaRelatorio(a.valor);

        if (!disciplina)
            return;

        const periodo =
            obterPeriodoRelatorio(
                a.data,
                a.modalidade
            );

        set.add(
            `${disciplina}|||${periodo}`
        );

    });

    [...set]
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .forEach(item => {

            const [disciplina, periodo] =
                item.split("|||");

            const texto =
                periodo === "ANUAL"
                    ? disciplina
                    : `${disciplina} - ${periodo}º Semestre`;

            select.innerHTML += `
                <option value="${item}">
                    ${texto}
                </option>
            `;
        });

    select.onchange = () => {

        if (!select.value)
            return;

        const [disciplina, periodo] =
            select.value.split("|||");

        Relatorio.disciplina =
            disciplina;

        Relatorio.periodo =
            periodo;

        gerarRelatorio();

    };

}

function gerarRelatorio() {

  // 🔥 sempre limpa tabelas antes de qualquer coisa
  limparTabelasRelatorio();

  if (Relatorio.tipo === "disciplina") {
    gerarRelatorioDisciplina();
    return;
  }

  if (Relatorio.tipo === "professor") {
    gerarRelatorioProfessor();
    return;
  }

  if (Relatorio.tipo === "turma") {
    gerarRelatorioTurma();
    return;
  }
}

function criarResumoMensal(dados) {

  const meses = {};
  let sabados = 0;
  let recuperacoes = 0;
  let exames = 0;
  let total = 0;

  dados.forEach(a => {

    const tipo = classificarTipoRelatorio(a.valor, null, a);

    const [d, m, y] = a.data.split("/");
    const dt = new Date(y, m - 1, d);

    const mesKey = dt.toLocaleDateString("pt-BR", {
      month: "short",
    });

    if (!meses[mesKey]) {
      meses[mesKey] = { aulas: 0, rec: 0, ex: 0 };
    }

    if (tipo === "RECUPERAÇÃO") {
      recuperacoes++;
      meses[mesKey].rec++;
      return;
    }

    if (tipo === "EXAME") {
      exames++;
      meses[mesKey].ex++;
      return;
    }

    meses[mesKey].aulas++;
    total++;

    if (dt.getDay() === 6) sabados++;
  });

  return {
    meses,
    sabados,
    recuperacoes,
    exames,
    total
  };
}

function formatarCelulaMes(info) {

  let texto =
    String(info.aulas);

  if (info.rec > 0) {

    texto +=
      ` (R${info.rec})`;

  }

  if (info.ex > 0) {

    texto +=
      ` (E${info.ex})`;

  }

  return texto;
}

function obterMesesRelatorio(dados) {

  const mapa = new Map();

  dados.forEach(a => {

    const [d,m,ano] =
      a.data.split("/");

    const data =
      new Date(
        ano,
        m - 1,
        d
      );

    const chave =
      data.toLocaleDateString(
        "pt-BR",
        {
          month: "short",
        }
      );

    mapa.set(
      chave,
      data.getTime()
    );

  });

  return [...mapa.entries()]
    .sort(
      (a,b) => a[1] - b[1]
    )
    .map(
      item => item[0]
    );
}

function esconderTodosSelects() {
  document.getElementById("selectProfessorRelatorio").style.display = "none";
  document.getElementById("selectTurmaRelatorio").style.display = "none";
  document.getElementById("selectDisciplinaRelatorio").style.display = "none";
}

function classificarTipoRelatorio(valor, data = null, ctx = null) {

  if (!valor) return "NORMAL";

  const v = valor.toUpperCase();

  // v24: as marcas de recuperação e exame podem vir da planilha REGRAS
  if (typeof regra_ehRec === "function" ? regra_ehRec(valor, ctx) : v.includes("[REC]")) return "RECUPERAÇÃO";
  if (typeof regra_ehEx === "function" ? regra_ehEx(valor, ctx) : v.includes("[EX]")) return "EXAME";
  if (v.includes("[+]")) return "EXTRA";
  if (v.includes("[R]") || v.includes("[REP]")) return "REPOSIÇÃO";

  // 🔥 verifica sábado
  if (data) {

    const [d, m, y] = data.split("/");

    const dt = new Date(y, m - 1, d);

    if (dt.getDay() === 6) {
      return "SÁBADO";
    }
  }

  return "NORMAL";
}

function calcularCHOutrosProfessoresRelatorio(turma, disciplina, periodo, professorAtual) {

    const profAtualUpper = professorAtual.toUpperCase().trim();

    let total = 0;

    BASE_GERAL.forEach(a => {

        if (a.turma !== turma) return;
        if (!a.valor) return;

        const disc = obterDisciplinaRelatorio(a.valor);
        if (disc !== disciplina) return;

        const periodoAula = obterPeriodoRelatorio(a.data, a.modalidade);
        if (periodoAula !== periodo) return;

        const prof = obterProfessorRelatorio(a.valor);
        if (!prof) return;
        if (prof.toUpperCase().trim() === profAtualUpper) return;

        const tipo = classificarTipoRelatorio(a.valor, null, a);

        if (tipo === "RECUPERAÇÃO" || tipo === "EXAME") return;

        total++;
    });

    return total;
}

function exibirLegendaCHOutrosProfessores(mostrar) {

    let legenda = document.getElementById("legendaCHOutrosProfessores");

    if (!legenda) {
        legenda = document.createElement("p");
        legenda.id = "legendaCHOutrosProfessores";
        legenda.style.fontSize = "0.6875rem";
        legenda.style.marginTop = "6px";
        legenda.style.fontStyle = "italic";

        const tabela = document.getElementById("tabelaResumoRelatorio");
        tabela.insertAdjacentElement("afterend", legenda);
    }

    legenda.textContent = mostrar
        ? "* VALOR ABSOLUTO DA SOMA DE AULAS DE OUTROS PROFESSORES QUE MINISTRARAM AULAS DA MESMA DISCIPLINA"
        : "";

    legenda.style.display = mostrar ? "block" : "none";
}

function obterProfessorRelatorio(valor) {

  if (!valor || !valor.includes(" - ")) return "";

  const partes = valor.split(" - ");

  const prof = partes[1] || "";

  return obterNomeCompletoProfessor(prof.trim());
}

function obterDisciplinaRelatorio(valor) {

  if (!valor || !valor.includes(" - ")) return "";

  const disciplina = valor.split(" - ")[0].trim();

  const bloqueados = [
    "INTERVALO",
    "REUNIÃO",
    "REUNIAO",
    "ALMOÇO",
    "ALMOCO",
    "EVENTO",
    "ATIVIDADE"
  ];

  if (bloqueados.includes(disciplina.toUpperCase())) return "";

  return disciplina;
}

function renderTabelaResumoDisciplina(resumoObj) {

  const tabela = document.getElementById("tabelaRelatorioResumo");
  if (!tabela) return;

  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  if (!thead || !tbody) return;

  const { meses, resumo } = resumoObj;
  const mesesKeys = Object.keys(meses);

  thead.innerHTML = `
    <tr style="font-size:0.875rem; font-weight:bold;">
      ${mesesKeys.map(m => `<th style="border:1px solid #999;padding:6px;">${m}</th>`).join("")}
      <th>SÁB</th>
      <th>REC</th>
      <th>EX</th>
      <th>NORMAIS</th>
      <th>TOTAL GERAL</th>
    </tr>
  `;

  tbody.innerHTML = `
    <tr style="font-size:0.875rem;">
      ${mesesKeys.map(m => `<td style="border:1px solid #999;padding:6px;">${meses[m].aulas}</td>`).join("")}
      <td style="border:1px solid #999;padding:6px;">${resumo.SAB}</td>
      <td style="border:1px solid #999;padding:6px;">${resumo.REC}</td>
      <td style="border:1px solid #999;padding:6px;">${resumo.EX}</td>
      <td style="border:1px solid #999;padding:6px;">${resumo.TOTAL}</td>
      <td style="border:1px solid #999;padding:6px;">${resumo.TOTAL + resumo.REC + resumo.EX}</td>
    </tr>
  `;
}

function renderTabelaDetalhadaDisciplina(dados) {

  const tabela = document.getElementById("tabelaRelatorioDetalhado");
  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  thead.innerHTML = `
    <tr>
      <th>Data</th>
      <th>Horário</th>
      <th>Professor</th>
      <th>Tipo</th>
    </tr>
  `;

  tbody.innerHTML = "";

  dados.forEach((a, idx) => {

    const tipo = classificarTipoRelatorio(a.valor, a.data, a);

    let classeTipo = "";

    switch (tipo) {
      case "SÁBADO":
        classeTipo = "tipo-sabado";
        break;

      case "RECUPERAÇÃO":
        classeTipo = "tipo-rec";
        break;

      case "EXAME":
        classeTipo = "tipo-ex";
        break;

      case "REPOSIÇÃO":
        classeTipo = "tipo-rep";
        break;

      case "EXTRA":
        classeTipo = "tipo-extra";
        break;

      default:
        classeTipo = "tipo-normal";
    }

    const tr = document.createElement("tr");

    tr.className = idx % 2 === 0 ? "linha-clara" : "linha-escura";

    tr.innerHTML = `
      <td>${a.data}</td>
      <td>${a.horario}</td>
      <td>${obterProfessorRelatorio(a.valor)}</td>
      <td class="${classeTipo}">${typeof evt_tipoComEvento === "function" ? evt_tipoComEvento(tipo, a) : tipo}</td>
    `;

    tbody.appendChild(tr);
  });
}

function gerarRelatorioDisciplina() {

  const dados = BASE_GERAL.filter(a =>

    a.turma === Relatorio.turma &&

    obterDisciplinaRelatorio(a.valor) === Relatorio.disciplina &&

    obterPeriodoRelatorio(
      a.data,
      a.modalidade
    ) === Relatorio.periodo &&

    a.valor &&
    a.valor.trim() !== ""

  );

  const resumo = criarResumoMensal(dados);

  renderTabelaResumoRelatorio(resumo);
  renderTabelaDetalhadaRelatorio(dados);

}

function gerarRelatorioProfessor() {

    if (!Relatorio.professor) return;

    const profSelecionado =
        Relatorio.professor.toUpperCase().trim();

    const dados = BASE_GERAL.filter(a => {

        if (!a.valor) return false;

        const prof =
            obterProfessorRelatorio(a.valor);

        if (!prof) return false;

        return (
            prof.toUpperCase().trim() ===
            profSelecionado
        );

    });

    if (!dados.length)
        return;

    const meses =
        obterMesesRelatorio(dados);

    const mapa = {};

    dados.forEach(a => {

        const disc =
            obterDisciplinaRelatorio(a.valor);

        const turma =
            a.turma;

        if (!disc || !turma)
            return;

        const periodo =
            obterPeriodoRelatorio(
                a.data,
                a.modalidade
            );

        const tipo =
            classificarTipoRelatorio(a.valor, null, a);

        const [d,m,y] =
            a.data.split("/");

        const dt =
            new Date(y,m-1,d);

        const mes =
            dt.toLocaleDateString(
                "pt-BR",
                {
                    month:"short"
                }
            );

        const key =
            `${disc}|${turma}|${periodo}`;

        if(!mapa[key]){

            mapa[key]={

                disciplina:disc,

                turma:turma,

                periodo:periodo,

                meses:{},

                sab:0,

                rec:0,

                ex:0,

                total:0

            };

        }

        if(tipo==="RECUPERAÇÃO"){

            mapa[key].rec++;

            return;

        }

        if(tipo==="EXAME"){

            mapa[key].ex++;

            return;

        }

        mapa[key].meses[mes] =
            (mapa[key].meses[mes]||0)+1;

        mapa[key].total++;

        if(dt.getDay()===6)
            mapa[key].sab++;

    });

    const linhas =
        Object.values(mapa)
        .sort((a,b)=>{

            let cmp =
                a.disciplina.localeCompare(
                    b.disciplina,
                    "pt-BR"
                );

            if(cmp!==0)
                return cmp;

            cmp =
                a.turma.localeCompare(
                    b.turma,
                    "pt-BR"
                );

            if(cmp!==0)
                return cmp;

            return a.periodo.localeCompare(
                b.periodo,
                "pt-BR"
            );

        });

    const tabela =
        document.getElementById(
            "tabelaResumoRelatorio"
        );

    const thead =
        tabela.querySelector("thead");

    const tbody =
        tabela.querySelector("tbody");

    thead.innerHTML=`
<tr>
<th class="col-texto">Disciplina</th>
<th class="col-texto">Turma</th>
<th class="col-texto">Período</th>
${meses.map(m=>`<th class="col-mes">${m}</th>`).join("")}
<th class="col-mes">SÁB</th>
<th class="col-mes">REC</th>
<th class="col-mes">EX</th>
<th class="col-mes">NORMAIS</th>
<th class="col-mes">TOTAL GERAL</th>
<th class="col-mes">CH Outros Prof.</th>
<th class="col-mes">CH Total</th>
</tr>`;

    tbody.innerHTML="";

    let contador = 0;
    let algumOutro = false;

    linhas.forEach(l=>{

        const periodoTexto =
            l.periodo==="ANUAL"
            ? "Anual"
            : `${l.periodo}º Semestre`;

        const chOutros = calcularCHOutrosProfessoresRelatorio(
            l.turma, l.disciplina, l.periodo, Relatorio.professor
        );

        if (chOutros > 0) algumOutro = true;

        const chOutrosTexto =
            chOutros > 0 ? `${chOutros}*` : `${chOutros}`;

        const chTotal = l.total + chOutros;

        const tr =
            document.createElement("tr");

        tr.className = contador % 2 === 0 ? "linha-clara" : "linha-escura";
        contador++;

        tr.innerHTML=`
<td class="col-texto">${l.disciplina}</td>
<td class="col-texto">${l.turma}</td>
<td class="col-texto">${periodoTexto}</td>
${meses.map(m=>`<td class="col-mes">${l.meses[m]||0}</td>`).join("")}
<td class="col-mes">${l.sab}</td>
<td class="col-mes">${l.rec}</td>
<td class="col-mes">${l.ex}</td>
<td class="col-mes">${l.total}</td>
<td class="col-mes">${l.total + l.rec + l.ex}</td>
<td class="col-mes">${chOutrosTexto}</td>
<td class="col-mes">${chTotal}</td>`;

        tbody.appendChild(tr);

    });

    exibirLegendaCHOutrosProfessores(algumOutro);

}

function extrairCorpoTabelaComRowspan(tabela) {

    const linhasDOM = [...tabela.querySelectorAll("tbody tr")];

    const body = [];

    linhasDOM.forEach(tr => {

        const celulas = [...tr.querySelectorAll("td")];

        const linha = celulas.map(td => {

            const rowspan = parseInt(td.getAttribute("rowspan") || "1", 10);

            const texto = td.innerText
                .replace(/\s+/g, " ")
                .trim();

            if (rowspan > 1) {
                return { content: texto, rowSpan: rowspan };
            }

            return texto;
        });

        body.push(linha);
    });

    return body;
}

function gerarRelatorioTurma() {

  const dados = BASE_GERAL.filter(a =>
    a.turma === Relatorio.turma &&
    a.valor &&
    a.valor.includes(" - ")
  );

  const meses = obterMesesRelatorio(dados);

  const mapa = {};

  dados.forEach(a => {

    const disc = obterDisciplinaRelatorio(a.valor);
    const prof = obterProfessorRelatorio(a.valor);

    // 🔥 FILTRO ANTI-LINHA VAZIA
    if (!disc || !prof) return;

    // 🔥 identifica o período
    const periodo = obterPeriodoRelatorio(
      a.data,
      a.modalidade
    );

    const tipo = classificarTipoRelatorio(a.valor, null, a);

    const [d, m, y] = a.data.split("/");
    const dt = new Date(y, m - 1, d);

    const mes = dt.toLocaleDateString("pt-BR", {
      month: "short",
    });

    // 🔥 CHAVE CONSIDERA O PERÍODO
    const key = `${disc}|${prof}|${periodo}`;

    if (!mapa[key]) {
      mapa[key] = {
        disciplina: disc,
        professor: prof,
        periodo: periodo,
        meses: {},
        sab: 0,
        rec: 0,
        ex: 0,
        total: 0
      };
    }

    if (tipo === "RECUPERAÇÃO") {
      mapa[key].rec++;
      return;
    }

    if (tipo === "EXAME") {
      mapa[key].ex++;
      return;
    }

    mapa[key].meses[mes] =
      (mapa[key].meses[mes] || 0) + 1;

    mapa[key].total++;

    if (dt.getDay() === 6)
      mapa[key].sab++;

  });

  const linhas =
    Object.values(mapa)
      .sort((a, b) => {

        const disc =
          a.disciplina.localeCompare(b.disciplina, "pt-BR");

        if (disc !== 0)
          return disc;

        const periodo =
          a.periodo.localeCompare(b.periodo, "pt-BR");

        if (periodo !== 0)
          return periodo;

        return a.professor.localeCompare(b.professor, "pt-BR");

      });

  // 🔥 soma absoluta por grupo disciplina+período (todos os professores)
  const totaisGrupo = {};
  const totaisGrupoGeral = {};

  linhas.forEach(l => {
    const key = `${l.disciplina}|||${l.periodo}`;
    totaisGrupo[key] = (totaisGrupo[key] || 0) + l.total;
    // v24 (nº 108): total geral = normais + recuperação + exame
    totaisGrupoGeral[key] = (totaisGrupoGeral[key] || 0) + l.total + (l.rec || 0) + (l.ex || 0);
  });

  const tabela =
    document.getElementById("tabelaResumoRelatorio");

  const thead =
    tabela.querySelector("thead");

  const tbody =
    tabela.querySelector("tbody");

  thead.innerHTML = `
    <tr>
      <th class="col-texto">Disciplina</th>
      <th class="col-texto">Professor</th>
      <th class="col-texto">Período</th>
      ${meses.map(m => `<th class="col-mes">${m}</th>`).join("")}
      <th class="col-mes">SÁB</th>
      <th class="col-mes">REC</th>
      <th class="col-mes">EX</th>
      <th class="col-mes">NORMAIS</th>
      <th class="col-mes">TOTAL GERAL</th>
    </tr>
  `;

  tbody.innerHTML = "";

  let contador = 0;

  linhas.forEach((l, idx) => {

    const periodoTexto =
      l.periodo === "ANUAL"
        ? "Anual"
        : `${l.periodo}º Semestre`;

    const tr =
      document.createElement("tr");

    tr.className = contador % 2 === 0 ? "linha-clara" : "linha-escura";
    contador++;

    const mesmoGrupoAnterior =
      idx > 0 &&
      linhas[idx - 1].disciplina === l.disciplina &&
      linhas[idx - 1].periodo === l.periodo;

    let colunaTotal = "";

    if (!mesmoGrupoAnterior) {

      const tamanhoGrupo = linhas.filter(
        x => x.disciplina === l.disciplina && x.periodo === l.periodo
      ).length;

      const key = `${l.disciplina}|||${l.periodo}`;

      colunaTotal = `<td class="col-mes" rowspan="${tamanhoGrupo}">${totaisGrupo[key]}</td><td class="col-mes" rowspan="${tamanhoGrupo}">${totaisGrupoGeral[key]}</td>`;
    }

    tr.innerHTML = `
      <td class="col-texto">${l.disciplina}</td>
      <td class="col-texto">${l.professor}</td>
      <td class="col-texto">${periodoTexto}</td>
      ${meses.map(m => `<td class="col-mes">${l.meses[m] || 0}</td>`).join("")}
      <td class="col-mes">${l.sab}</td>
      <td class="col-mes">${l.rec}</td>
      <td class="col-mes">${l.ex}</td>
      ${colunaTotal}
    `;

    tbody.appendChild(tr);

  });

}

function renderTabelaResumoRelatorio(resumoObj) {

  const tabela = document.getElementById("tabelaResumoRelatorio");

  if (!tabela) return; // 🔥 proteção contra null

  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  const mesesKeys = Object.keys(resumoObj.meses);

  thead.innerHTML = `
    <tr>
      ${mesesKeys.map(m => `<th>${m}</th>`).join("")}
      <th>SÁB</th>
      <th>REC</th>
      <th>EX</th>
      <th>NORMAIS</th>
      <th>TOTAL GERAL</th>
    </tr>
  `;

  tbody.innerHTML = `
    <tr>
      ${mesesKeys.map(m => `<td>${resumoObj.meses[m].aulas}</td>`).join("")}
      <td>${resumoObj.sabados}</td>
      <td>${resumoObj.recuperacoes}</td>
      <td>${resumoObj.exames}</td>
      <td>${resumoObj.total}</td>
      <td>${resumoObj.total + resumoObj.recuperacoes + resumoObj.exames}</td>
    </tr>
  `;
}

function renderTabelaDetalhadaRelatorio(dados) {

  const tabela = document.getElementById("tabelaDetalhadaRelatorio");
  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  thead.innerHTML = `
    <tr>
      <th>Data</th>
      <th>Horário</th>
      <th>Professor</th>
      <th>Tipo</th>
    </tr>
  `;

  tbody.innerHTML = "";

  dados.forEach((a, idx) => {

    const tipo = classificarTipoRelatorio(a.valor, a.data, a);

    let classeTipo = "";

    switch (tipo) {
      case "SÁBADO":
        classeTipo = "tipo-sabado";
        break;

      case "RECUPERAÇÃO":
        classeTipo = "tipo-rec";
        break;

      case "EXAME":
        classeTipo = "tipo-ex";
        break;

      case "REPOSIÇÃO":
        classeTipo = "tipo-rep";
        break;

      case "EXTRA":
        classeTipo = "tipo-extra";
        break;

      default:
        classeTipo = "tipo-normal";
    }

    const tr = document.createElement("tr");

    tr.className = idx % 2 === 0 ? "linha-clara" : "linha-escura";

    tr.innerHTML = `
      <td>${a.data}</td>
      <td>${a.horario}</td>
      <td>${obterProfessorRelatorio(a.valor)}</td>
      <td class="${classeTipo}">${typeof evt_tipoComEvento === "function" ? evt_tipoComEvento(tipo, a) : tipo}</td>
    `;

    tbody.appendChild(tr);
  });
}

function renderTabelaResumoTurma(linhas) {

  const tabela = document.getElementById("tabelaResumoRelatorio");

  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  const todosMeses = new Set();

  linhas.forEach(l => {
    Object.keys(l.resumo.meses).forEach(m => todosMeses.add(m));
  });

  const meses = [...todosMeses];

  thead.innerHTML = `
    <tr>
      <th>Disciplina</th>
      <th>Professor</th>
      ${meses.map(m => `<th>${m}</th>`).join("")}
      <th>SÁB</th>
      <th>REC</th>
      <th>EX</th>
      <th>NORMAIS</th>
      <th>TOTAL GERAL</th>
    </tr>
  `;

  tbody.innerHTML = "";

  linhas.forEach(l => {

    const tr = document.createElement("tr");

    const mesesCells = meses.map(m =>
      `<td>${l.resumo.meses[m]?.aulas || 0}</td>`
    ).join("");

    tr.innerHTML = `
      <td>${l.disciplina}</td>
      <td>${l.professor}</td>
      ${mesesCells}
      <td>${l.resumo.sabados}</td>
      <td>${l.resumo.recuperacoes}</td>
      <td>${l.resumo.exames}</td>
      <td>${l.resumo.total}</td>
      <td>${l.resumo.total + l.resumo.recuperacoes + l.resumo.exames}</td>
    `;

    tbody.appendChild(tr);
  });
}

function renderTabelaProfessor(linhas) {

  const tabela = document.getElementById("tabelaResumoRelatorio");

  const thead = tabela.querySelector("thead");
  const tbody = tabela.querySelector("tbody");

  const mesesSet = new Set();

  linhas.forEach(l => {
    Object.keys(l.resumo.meses).forEach(m => mesesSet.add(m));
  });

  const meses = [...mesesSet];

  thead.innerHTML = `
    <tr>
      <th>Disciplina</th>
      <th>Turma</th>
      ${meses.map(m => `<th>${m}</th>`).join("")}
      <th>SÁB</th>
      <th>REC</th>
      <th>EX</th>
      <th>NORMAIS</th>
      <th>TOTAL GERAL</th>
    </tr>
  `;

  tbody.innerHTML = "";

  linhas.forEach(l => {

    const tr = document.createElement("tr");

    const mesesCells = meses.map(m =>
      `<td>${l.resumo.meses[m]?.aulas || 0}</td>`
    ).join("");

    tr.innerHTML = `
      <td>${l.disciplina}</td>
      <td>${l.turma}</td>
      ${mesesCells}
      <td>${l.resumo.sabados}</td>
      <td>${l.resumo.recuperacoes}</td>
      <td>${l.resumo.exames}</td>
      <td>${l.resumo.total}</td>
      <td>${l.resumo.total + l.resumo.recuperacoes + l.resumo.exames}</td>
    `;

    tbody.appendChild(tr);
  });
}

function limparTabelasRelatorio() {

  const ids = [
    "tabelaResumoRelatorio",
    "tabelaDetalhadaRelatorio"
  ];

  ids.forEach(id => {

    const tabela = document.getElementById(id);

    if (!tabela) return;

    const thead = tabela.querySelector("thead");
    const tbody = tabela.querySelector("tbody");

    if (thead) thead.innerHTML = "";
    if (tbody) tbody.innerHTML = "";
  });

  // 🔥 esconde a legenda de CH de outros professores sempre que as tabelas são limpas
  // (ela só deve reaparecer se o relatório por professor for gerado novamente)
  exibirLegendaCHOutrosProfessores(false);
}

function exportarRelatorioAcademicoPDF() {

    if (Relatorio.tipo === "disciplina") {
        exportarRelatorioDisciplinaPDF();
        return;
    }

    exportarRelatorioResumoPDF();
}

function exportarRelatorioResumoPDF() {

    const { jsPDF } = window.jspdf;

    const pdf = new jsPDF("l", "mm", "a4");

    const tabela =
        document.getElementById("tabelaResumoRelatorio");

    if (!tabela) return;

    const headers =
        [...tabela.querySelectorAll("thead th")]
        .map(th => th.innerText.trim());

    const body = extrairCorpoTabelaComRowspan(tabela);

    const pageWidth =
        pdf.internal.pageSize.getWidth();

    const pageHeight =
        pdf.internal.pageSize.getHeight();

    // =====================================
    // CABEÇALHO PADRÃO (pdf-padrao.js)
    // =====================================
    const linhasCabecalho = [];

    if (Relatorio.professor) {
        linhasCabecalho.push(`Professor: ${Relatorio.professor}`);
    }

    if (Relatorio.turma) {
        linhasCabecalho.push(`Turma: ${Relatorio.turma}`);
    }

    const topoConteudo =
        pdfAlturaCabecalho(linhasCabecalho.length);

    function desenharCabecalho() {
        pdfCabecalho(
            pdf,
            `RELATÓRIO POR ${Relatorio.tipo.toUpperCase()}`,
            linhasCabecalho
        );
    }

    pdf.autoTable({

        head: [headers],

        body,

        tableWidth: 'auto',

        startY: topoConteudo,

        theme: "grid",

        margin: {
            top: topoConteudo,
            bottom: PDF_PADRAO.margemInferior,
            left: 12,
            right: 12
        },

        styles: {
            fontSize: 8,
            cellPadding: 1.8,
            overflow: "linebreak",
            valign: "middle",
            halign: "center"
        },

        headStyles: {
            fillColor: [46,125,50],
            textColor: 255,
            fontStyle: "bold"
        },

        columnStyles: {

            0: {
                cellWidth: 55,
                halign: "left"
            },

            1: {
                cellWidth: 50,
                halign: "left"
            },

            2: {
                cellWidth: 30,
                halign: "left"
            }

        },

        didDrawPage: function() {

            desenharCabecalho();

        }
    });

    // rodapé padrão em todas as páginas
    pdfRodape(pdf);

    pdf.save(
        `RELATORIO_${Relatorio.tipo.toUpperCase()}.pdf`
    );
}

function exportarRelatorioDisciplinaPDF() {

    const { jsPDF } = window.jspdf;

    const pdf = new jsPDF("p", "mm", "a4");

    const pageWidth =
        pdf.internal.pageSize.getWidth();

    const pageHeight =
        pdf.internal.pageSize.getHeight();

    // =====================================
    // CABEÇALHO PADRÃO (pdf-padrao.js)
    // =====================================
    const descricaoPeriodo =
        Relatorio.periodo === "ANUAL"
            ? "Anual"
            : `${Relatorio.periodo}º Semestre`;

    const linhasCabecalho = [
        `Turma: ${Relatorio.turma}`,
        `Disciplina: ${Relatorio.disciplina}`,
        `Período Letivo: ${descricaoPeriodo}`
    ];

    const topoConteudo =
        pdfAlturaCabecalho(linhasCabecalho.length);

    function desenharCabecalho() {
        pdfCabecalho(pdf, "RELATÓRIO POR DISCIPLINA", linhasCabecalho);
    }

    const tabelaResumo =
        document.getElementById(
            "tabelaResumoRelatorio"
        );

    const tabelaDetalhada =
        document.getElementById(
            "tabelaDetalhadaRelatorio"
        );

    const headResumo =
        [
            [...tabelaResumo.querySelectorAll("thead th")]
            .map(th => th.innerText.trim())
        ];

    const bodyResumo = [];

    tabelaResumo
        .querySelectorAll("tbody tr")
        .forEach(tr => {

            bodyResumo.push(
                [...tr.querySelectorAll("td")]
                .map(td => td.innerText.trim())
            );
        });

    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");

    pdf.text(
    "RESUMO MENSAL",
    pageWidth / 2,
    topoConteudo + 2,
    { align: "center" }
);
  
    pdf.autoTable({

    head: headResumo,

    body: bodyResumo,

    tableWidth: 'auto',

        startY: topoConteudo + 6,

        theme: "grid",

        styles: {
            fontSize: 8,
            halign: "center"
        },

        headStyles: {
            fillColor: [46,125,50],
            textColor: 255
        },

        didDrawPage: function() {

            desenharCabecalho();

        }
    });

    const y =
        pdf.lastAutoTable.finalY + 10;

    pdf.setFontSize(10);
    pdf.setFont("helvetica", "bold");

    pdf.text(
    "AULAS MINISTRADAS",
    pageWidth / 2,
    y,
    { align: "center" }
);

    const headDetalhado =
        [
            [...tabelaDetalhada.querySelectorAll("thead th")]
            .map(th => th.innerText.trim())
        ];

    const bodyDetalhado = [];

    tabelaDetalhada
        .querySelectorAll("tbody tr")
        .forEach(tr => {

            bodyDetalhado.push(
                [...tr.querySelectorAll("td")]
                .map(td => td.innerText.trim())
            );
        });

    pdf.autoTable({

    head: headDetalhado,

    body: bodyDetalhado,

    tableWidth: 'auto',

        startY: y + 4,

        theme: "grid",

        margin: {
    top: topoConteudo,
    bottom: PDF_PADRAO.margemInferior,
    left: 12,
    right: 12
},

        styles: {
            fontSize: 8,
            cellPadding: 1.5
        },

        headStyles: {
            fillColor: [46,125,50],
            textColor: 255
        },

        columnStyles: {

            0: { cellWidth: 30 },
            1: { cellWidth: 30 },
            2: { cellWidth: 90 },
            3: { cellWidth: 36 }

        },

        didDrawPage: function() {

            desenharCabecalho();

        }
    });

    // rodapé padrão em todas as páginas
    pdfRodape(pdf);

    pdf.save(
        `RELATORIO_DISCIPLINA_${Relatorio.disciplina}.pdf`
    );
}
