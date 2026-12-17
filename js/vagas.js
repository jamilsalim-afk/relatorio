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
    // v25: turnos vêm da planilha REGRAS ou das pausas da planilha de horário (nada fixo aqui)
    return regra_turno(h);
}

// "Estudos individuais" | "Reserva ensino" | "vazio" | null (aula/outra atividade)
function classificarCelulaVaga(valor, turma) {
    const v = normalizarTexto(valor);
    if (!v || v === normalizarTexto(turma)) return "vazio";
    // v24: textos de aula vaga vêm da planilha REGRAS (padrão: os dois abaixo)
    if (typeof regra_textoVaga === "function") {
        const t = regra_textoVaga(v, typeof evt_modalidadeDaTurma === "function" ? evt_modalidadeDaTurma(turma) : "");
        if (!t) return null;
        const m = typeof marc_daCelula === "function" ? marc_daCelula(t) : null;   // v26: rótulo da aba MARCACOES
        return m ? m.rotulo : t.charAt(0) + t.slice(1).toLowerCase();
    }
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
            // v25: horário especial, só por pedido, ou bloqueado na matriz da turma não aparece como vaga
            if (typeof regra_horarioLivrePara === "function" &&
                !regra_horarioLivrePara("publico", r[1], typeof evt_modalidadeDaTurma === "function" ? evt_modalidadeDaTurma(turma) : "", turma, dia)) return;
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
