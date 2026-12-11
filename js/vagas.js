/* =====================================================
   vagas.js — o que é AULA VAGA (regra única do SAGA)

   Mesma regra do pedido de aula vaga da área restrita:
   • "Estudos individuais"  → vaga
   • "Reserva ensino"       → vaga
   • célula vazia           → vaga só se a turma tem aula
                              naquele turno, naquele dia
   • sábado não tem aula vaga (complementa a carga horária)
===================================================== */

const VAGA_HORA = /^\s*(\d{1,2}):(\d{2})/;

function turnoDoHorario(h) {
    const m = VAGA_HORA.exec(h || "");
    if (!m) return null;
    const min = Number(m[1]) * 60 + Number(m[2]);
    return min < 12 * 60 + 30 ? "manha" : (min < 18 * 60 + 40 ? "tarde" : "noite");
}

// "Estudos individuais" | "Reserva ensino" | "vazio" | null (aula/outra atividade)
function classificarCelulaVaga(valor, turma) {
    const v = normalizarTexto(valor);
    if (!v || v === normalizarTexto(turma)) return "vazio";
    if (v.includes("ESTUDOS INDIVIDUAIS")) return "Estudos individuais";
    if (v.includes("RESERVA ENSINO")) return "Reserva ensino";
    return null;
}

/* Vagas de um dia: [{turma, horario, linha, tipo}]
   linhas = linhas do dia (formato da planilha), turmas = colunas a considerar */
function vagasDoDia(dia, linhas, turmas) {
    const [d, m, a] = String(dia).split('/').map(Number);
    const dt = new Date(a, m - 1, d);
    if (dt.getDay() === 0 || dt.getDay() === 6) return [];
    if (typeof isFeriado === "function" && isFeriado(dia)) return [];

    const cab = dadosGlobais[0];
    const ativos = new Set();
    linhas.forEach(r => {
        const t = turnoDoHorario(r[1]);
        if (!t) return;
        turmas.forEach(turma => {
            const v = r[cab.indexOf(turma)] || "";
            const tipo = classificarCelulaVaga(v, turma);
            if (tipo === "vazio" || /INTERVALO/i.test(v)) return;
            ativos.add(`${t}|${turma}`);
        });
    });

    const lista = [];
    linhas.forEach((r, i) => {
        const t = turnoDoHorario(r[1]);
        if (!t) return;
        turmas.forEach(turma => {
            let tipo = classificarCelulaVaga(r[cab.indexOf(turma)] || "", turma);
            if (tipo === null) return;
            // horário tomado por evento (v22) não é aula vaga
            if (typeof eventoDaCelula === "function" && eventoDaCelula(dia, r[1], turma)) return;
            if (tipo === "vazio") {
                if (!ativos.has(`${t}|${turma}`)) return;
                tipo = "Horário vago";
            }
            lista.push({ turma, horario: r[1], linha: i, tipo });
        });
    });
    return lista;
}

// chave rápida "linha|turma" → tipo, para pintar a grade
function mapaVagasDoDia(dia, linhas, turmas) {
    const mapa = {};
    vagasDoDia(dia, linhas, turmas).forEach(v => { mapa[`${v.linha}|${v.turma}`] = v.tipo; });
    return mapa;
}
