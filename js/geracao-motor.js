/* =====================================================
   geracao-motor.js — MOTOR DA GERAÇÃO DE HORÁRIO (v27, item AQ – Fase 2)

   "IA clássica" (busca com regras), sem IA de linguagem e sem enviar
   nada para fora: monta o horário como um quebra-cabeça.
   • Regras de ouro (nunca quebra): professor, turma, ambiente exclusivo
     e grupo SEPARAR em um lugar só por vez; "Não posso" e 1ª/última
     aula do professor; turnos da turma e bloqueios (particularidades);
     horários especiais da REGRAS fora; no máximo N turnos seguidos por
     dia (nunca manhã + noite), jornada máxima, interjornada, máximo de
     aulas por dia do professor e da turma, máximo da mesma disciplina
     por dia; blocos da mesma disciplina em dias diferentes.
   • Desejos (pontos): PRD/PGD, Prefiro/Evitar, sugestões dos
     professores (preferência forte), GERAR_EVITAR (ex.: sexta à noite),
     GERAR_ANP, turno preferido do ambiente, poucas noites e poucos dias
     por professor, turma sem janela, acordos MESMO_DIA, máximo de aulas
     por dia pedido pelo professor, horário "só pedido" (17:30) só se
     precisar.
   • Ordem: sugestões → ambiente exclusivo → junções → mais difíceis;
     várias tentativas com sorteio + reparo (tira uma aula do caminho e
     recoloca); fica a melhor (menos "não coube", depois menos pontos).
   • v27.6 (nº 267/268, item AW): PRD e PGD da 1ª escolha (as duas
     primeiras opções de cada) são regra de ouro — só cedem se não houver
     outro jeito, e a tela avisa; nunca divide para caber (2 aulas nunca
     viram 1+1, 3 nunca 1+1+1, 4 só 2+2): o que não couber vai para
     "não coube"; professor concentrado em poucos dias; professor nunca
     com 1 aula só no dia (passo de arrumação no fim); horário a evitar
     (sexta à noite do Superior): sem bloco de 3 da mesma disciplina e no
     máximo 2 aulas do mesmo professor (ANP primeiro).
   O motor não lê planilha nem tela: recebe tudo pronto (testável).
===================================================== */

(function (raiz) {
    const DIAS = ["SEG", "TER", "QUA", "QUI", "SEX"];
    const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
    const minutos = h => { const m = String(h || "").match(/(\d{1,2})[:h](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
    const faixa = h => { const hs = String(h || "").match(/\d{1,2}[:h]\d{2}/g) || []; const a = minutos(hs[0]); return [a, hs[1] ? minutos(hs[1]) : a + 50]; };

    // gerador de números com semente (repete o mesmo resultado com a mesma semente)
    function sorteio(semente) { let s = (semente >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s % 1e6) / 1e6; }; }

    /* ---------- preparação: linhas da designação → blocos ---------- */
    function dividir(n, pedido3, pedido5, regras) {
        if (n <= 0) return [];
        if (n === 1) return [1];
        if (n === 2) return /SEPARAD/.test(norm(regras.agrupar2)) ? [1, 1] : [2];
        if (n === 3) return /JUNTAS/.test(norm(pedido3)) ? [3] : [2, 1];
        if (n === 4) return [2, 2];
        if (n === 5) return [3, 2];
        const r = []; let x = n;
        while (x > 0) { const k = x === 3 ? 3 : Math.min(2, x); r.push(k); x -= k; }
        return r;
    }

    function prepararBlocos(E) {
        const blocos = [];
        const porJuncao = {};
        E.linhas.forEach((l, i) => {
            const j = l.juncao ? String(l.juncao).trim().toUpperCase() : "";
            if (j) (porJuncao[j] = porJuncao[j] || []).push(l); else porJuncao["#" + i] = [l];
        });
        let id = 0;
        // junção só no turno em comum; sem turno em comum, cada turma fica com a sua aula
        E.juncoesDesfeitas = [];
        Object.keys(porJuncao).filter(k => !k.startsWith("#")).forEach(k => {
            const ls = porJuncao[k];
            const comum = ls.map(l => new Set(E.turmas[l.turma]?.turnos || [])).reduce((a, b) => new Set([...a].filter(x => b.has(x))));
            if (!comum.size) { E.juncoesDesfeitas.push(k); delete porJuncao[k]; ls.forEach((l, i) => { porJuncao[`#${k}-${i}`] = [{ ...l, juncao: "" }]; }); }
        });
        Object.entries(porJuncao).forEach(([chave, ls]) => {
            const prof = ls[0].professor;
            const dem = E.profs[prof] || {};
            const ehJ = !chave.startsWith("#");
            const comum = ehJ ? Math.min(...ls.map(l => l.aulas)) : ls[0].aulas;
            const anp = Math.min(comum, Math.max(...ls.map(l => l.anp || 0)));
            const amb = ls.map(l => l.ambiente).find(Boolean) || "";
            const separar = [...new Set(ls.flatMap(l => String(l.separar || "").split(";").map(x => x.trim().toUpperCase()).filter(Boolean)))];
            const base = { prof, juncao: ehJ ? chave : "", turmas: ls.map(l => l.turma), discs: ls.map(l => l.disciplina), linhas: ls, separar };
            // v27.7 (nº 272): aula FIXA (sugestão com disciplina): os blocos seguem o pedido, dia e horário
            const fx = !ehJ ? (E.fixasIdx || {})[`${norm(prof)}|${norm(ls[0].turma)}|${norm(ls[0].disciplina)}`] : null;
            let resto = comum - anp;
            if (fx) Object.entries(fx).forEach(([dia, inis]) => {
                inis.sort((a, c) => a - c);
                let run = [inis[0]];
                const fecha = () => { if (run.length && run.length <= resto) { blocos.push({ ...base, id: id++, k: run.length, amb, anp: false, parte: 70 + blocos.length, fixDia: dia, fixIni: run[0] }); resto -= run.length; } };
                for (let i = 1; i < inis.length; i++) { if (inis[i] - inis[i - 1] <= 80) run.push(inis[i]); else { fecha(); run = [inis[i]]; } }
                fecha();
            });
            dividir(resto, dem.agrup3, dem.agrup5, E.regras).forEach((k, n) => blocos.push({ ...base, id: id++, k, amb, anp: false, parte: n }));
            // nº 300: as aulas ANP da disciplina vão juntas, num bloco só (a mesma disciplina
            // não pode aparecer duas vezes no dia; separadas, a 2ª ANP era jogada para outro dia)
            if (anp) blocos.push({ ...base, id: id++, k: anp, amb: "", anp: true, parte: 90 });
            // junção com aulas diferentes: o que sobra de cada turma vira bloco próprio
            if (ehJ) ls.forEach(l => { const resto = l.aulas - comum; dividir(resto, dem.agrup3, dem.agrup5, E.regras).forEach((k, n) => blocos.push({ prof, juncao: "", turmas: [l.turma], discs: [l.disciplina], linhas: [l], separar, id: id++, k, amb: l.ambiente || "", anp: false, parte: 50 + n })); });
        });
        // chave de disciplina por turma (para "dias diferentes" e máximo por dia)
        blocos.forEach(b => { b.dkeys = b.turmas.map((t, i) => `${norm(t)}|${norm(b.discs[i])}`); });
        return blocos;
    }

    /* ---------- estado ---------- */
    function novoEstado(E) {
        return { prof: {}, turma: {}, amb: {}, sep: {}, disc: {}, colocado: {}, divididos: [], cedidos: [] };
    }
    const lst = (o, k, d) => ((o[k] = o[k] || {})[d] = o[k][d] || []);

    function slotsDe(E, b) {
        const mod = E.turmas[b.turmas[0]]?.mod;
        return E.slots[mod] || [];
    }
    function turnosDe(E, b) {
        let t = null;
        b.turmas.forEach(tu => { const x = new Set(E.turmas[tu]?.turnos || []); t = t ? new Set([...t].filter(v => x.has(v))) : x; });
        return t || new Set();
    }

    // posições candidatas (dia + sequência de k horários seguidos do mesmo turno)
    function posicoes(E, b) {
        if (b._pos) return b._pos;
        const sl = slotsDe(E, b), tur = turnosDe(E, b);
        // aula ANP: vale também o turno da regra GERAR_ANP (ex.: sexta à tarde para turma da noite)
        if (b.anp) E.anpPref(b.turmas[0]).forEach(k => tur.add(String(k).split("-")[1]));
        const out = [];
        ["M", "T", "N"].forEach(t => {
            if (!tur.has(t)) return;
            const seq = sl.filter(s => s.turno === t && !s.especial);
            for (let i = 0; i + b.k <= seq.length; i++) {
                const run = seq.slice(i, i + b.k);
                DIAS.forEach(d => out.push({ dia: d, turno: t, slots: run, primeiro: i === 0, ultimo: i + b.k === seq.length, seq }));
            }
        });
        b._pos = out;
        return out;
    }
    // nº 309 (item AZ): todos os horários da modalidade, em qualquer turno (para a exceção do DAPE)
    function posicoesTodas(E, b) {
        if (b._posT) return b._posT;
        const sl = slotsDe(E, b), out = [];
        ["M", "T", "N"].forEach(t => {
            const seq = sl.filter(s => s.turno === t && !s.especial);
            for (let i = 0; i + b.k <= seq.length; i++) {
                const run = seq.slice(i, i + b.k);
                DIAS.forEach(d => out.push({ dia: d, turno: t, slots: run, primeiro: i === 0, ultimo: i + b.k === seq.length, seq }));
            }
        });
        b._posT = out;
        return out;
    }
    // choque de verdade (nunca liberado): turma, professor ou laboratório já ocupados nesse horário
    function choqueEm(E, S, b, p) {
        const ini = p.slots[0].ini, fim = p.slots[p.slots.length - 1].fim, bate = l => (l || []).some(x => x.bid !== b.id && x.ini < fim && ini < x.fim);
        for (const t of b.turmas) if (bate((S.turma[t] || {})[p.dia])) return `a turma ${t} já tem aula nesse horário`;
        if (bate((S.prof[b.prof] || {})[p.dia])) return "o professor já tem aula nesse horário";
        if (b.amb && !b.anp && E.ambientes[b.amb]?.exclusivo && bate((S.amb[b.amb] || {})[p.dia])) return `${b.amb} já está ocupado nesse horário`;
        return "";
    }
    // por que esta aula não cabe neste horário? { choque, motivo, foraTurno }
    function explicar(E, S, b, p) {
        const choque = choqueEm(E, S, b, p);
        const foraTurno = !posicoes(E, b).some(q => q.dia === p.dia && q.slots[0].ini === p.slots[0].ini);
        const motivo = choque || (foraTurno ? `fora do turno da turma (${p.turno === "M" ? "manhã" : p.turno === "T" ? "tarde" : "noite"} não está cadastrado para ela)` : motivoBloqueio(E, S, b, p));
        return { choque, motivo: motivo || "", foraTurno };
    }

    // v27.7 (nº 271): PRD e PGD são o DIA INTEIRO (sem aula em nenhum turno), como no
    // formulário dos professores (nº 273: o dia todo, noite incluída): PRD 1ª opção (regra de ouro), PRD 2ª opção (usada se a
    // 1ª ceder). nº 274: PGD — regra de prata = o dia todo livre (preferência forte);
    // regra de bronze = no mínimo 2 turnos livres no dia (no máximo 1 turno com aula).
    // Aceita o formato antigo "SEX-M" (vira "SEX").
    const diasDe = l => [...new Set((l || []).map(x => String(x || "").split("-")[0].trim().toUpperCase()).filter(Boolean))];
    // nº 289: PRD ROTATIVA e PRD FIXA. O DAPE informa na ficha o PRD do ano passado
    // (prdAnterior): esse dia sai das opções (rodízio). PRD fixa (prdPrioridade = MAXIMA,
    // por determinação da Direção Geral) não roda. Dias sem PRD do período (ex.: quarta,
    // reunião de professores) saem das opções de todos, menos da PRD fixa.
    let SEM_PRD = [];
    const ehFixa = dem => !!dem && dem.prdPrioridade === "MAXIMA";
    function prdDias(dem) {
        if (!dem) return { p1: "", p2: "", g: "", pedidos: [], fora: [], ant: "", antL: [] };
        if (!dem._dias) {
            // nº 293: o ano passado pode ter mais de um dia (ex.: "SEG;SEX")
            const p = diasDe(dem.prd), g = diasDe(dem.pgd), antL = diasDe(String(dem.prdAnterior || "").split(/[;, ]+/)), ant = antL.join(";");
            const fora = ehFixa(dem) ? [] : p.map(d => antL.includes(d) ? { dia: d, motivo: "ROTATIVA" } : SEM_PRD.includes(d) ? { dia: d, motivo: "SEM_PRD" } : null).filter(Boolean);
            const vale = p.filter(d => !fora.some(f => f.dia === d));
            dem._dias = { p1: vale[0] || "", p2: vale[1] || "", g: g.find(x => x !== vale[0]) || "", pedidos: p, fora, ant, antL };
        }
        return dem._dias;
    }
    // dia que pode ser PRD (para o 3º dia): não é PGD, nem dia sem PRD, nem o do ano passado
    const podeSerPrd = (dem, x) => { const d = prdDias(dem); return x !== d.g && !SEM_PRD.includes(x) && (ehFixa(dem) || !d.antL.includes(x)); };
    // nº 284: quem vem primeiro no PRD são os EFETIVOS (1ª e 2ª opção sempre respeitadas);
    // os SUBSTITUTOS têm o PRD "em segundo plano": o SAGA pode mudar o dia deles (3º dia)
    const ehSubstituto = (dem, nome) => /SUBSTITUT|TEMPORARI/.test(norm(dem && dem.vinculo)) || /^SUBSTITUT/.test(norm(nome));
    function prdOuro(dem) {
        if (!dem) return new Set();
        if (!dem._ouro) { const d = prdDias(dem); dem._ouro = new Set([d.p1].filter(Boolean)); }   // ouro: só o PRD
        return dem._ouro;
    }
    // situação do PRD/PGD no horário: o que cedeu (com as aulas), quem ficou com o PRD na 2ª opção
    // e quem ficou com o PGD em 2 turnos (bronze)
    function situacaoPrd(E, S, blocos) {
        const cedidos = [], segunda = [], pgdBronze = [], terceiro = [];
        const aulasNo = (pr, dia) => blocos.filter(b => b.prof === pr && S.colocado[b.id]?.dia === dia);
        Object.entries(E.profs || {}).forEach(([pr, dem]) => {
            if (!dem) return;
            const d = prdDias(dem), oc = dia => ((S.prof[pr] || {})[dia] || []).length > 0;
            if (d.g && oc(d.g)) {
                const turnos = new Set(((S.prof[pr] || {})[d.g] || []).map(x => x.turno));
                if (turnos.size <= 1) pgdBronze.push({ prof: pr, dia: d.g, turno: [...turnos][0] });
                else cedidos.push({ prof: pr, tipo: "PGD", dia: d.g, blocos: aulasNo(pr, d.g) });
            }
            if ((d.p1 && oc(d.p1)) || (!d.p1 && d.pedidos.length)) {
                if (d.p1 && d.p2 && d.p2 !== d.g && !oc(d.p2)) segunda.push({ prof: pr, dia: d.p2 });
                else {
                    // nº 283: 3º dia de PRD, escolhido pelo SAGA (dia livre que não é o do PGD)
                    const livre = DIAS.find(x => x !== d.p1 && x !== d.p2 && podeSerPrd(dem, x) && !oc(x));
                    if (livre) terceiro.push({ prof: pr, dia: livre });
                    else cedidos.push({ prof: pr, tipo: "PRD", dia: d.p1 || d.pedidos[0], blocos: aulasNo(pr, d.p1 || d.pedidos[0]) });
                }
            }
        });
        return { cedidos, segunda, pgdBronze, terceiro };
    }

    // nº 289: parecer do PRD por professor (para apresentar aos professores)
    const PARECER = {
        FIXA: "Atendimento de PRD fixa, de acordo com parâmetros de projetos e determinação da Direção Geral.",
        ROTATIVA: "PRD não atendida, conforme já acordado em reunião de professores: PRD rotativa. Para solicitar PRD fixa oficial, solicitar à Direção Geral a emissão de documento que determina PRD fixa."
    };
    function parecerPrd(E, S) {
        const out = [];
        Object.entries(E.profs || {}).forEach(([pr, dem]) => {
            const d = prdDias(dem);
            if (!d.pedidos.length) {
                const livreS = x => !((S.prof[pr] || {})[x] || []).length;
                if (!Object.values(S.prof[pr] || {}).some(l => l.length)) return;   // sem aula no período
                const nomeS = { SEG: "segunda", TER: "terça", QUA: "quarta", QUI: "quinta", SEX: "sexta" };
                const diaS = DIAS.find(x => podeSerPrd(dem, x) && livreS(x)) || "";
                out.push({ prof: pr, pedidos: [], anterior: d.antL, fixa: false, dia: diaS, situacao: dem ? "Sem pedido de PRD" : "Sem formulário",
                    texto: diaS ? `Professor não informou a PRD; dia livre definido pelo DAPE: ${nomeS[diaS]}.` : "Professor não informou a PRD e ficou sem dia livre (rever)." });
                return;
            }
            const livre = x => x && !((S.prof[pr] || {})[x] || []).length;
            const nome = { SEG: "segunda", TER: "terça", QUA: "quarta", QUI: "quinta", SEX: "sexta" };
            let dia = "", situacao = "", texto = "";
            if (ehFixa(dem)) {
                dia = d.pedidos[0];
                situacao = livre(dia) ? "PRD fixa atendida" : "PRD fixa NÃO atendida (rever)";
                texto = PARECER.FIXA;
            } else {
                dia = livre(d.p1) ? d.p1 : (d.p2 && livre(d.p2)) ? d.p2 : (DIAS.find(x => podeSerPrd(dem, x) && livre(x)) || "");
                const ordem = d.pedidos.indexOf(dia);
                // por que a(s) opção(ões) anterior(es) não valeram
                const porque = d.pedidos.slice(0, ordem < 0 ? d.pedidos.length : ordem).map(x => {
                    const f = d.fora.find(y => y.dia === x);
                    return f ? f.motivo : "OCUPADO";
                });
                if (!dia) { situacao = "Sem dia de PRD (rever)"; texto = "Não foi possível deixar um dia livre para a PRD. O DAPE vai rever."; }
                else if (ordem === 0) { situacao = "Atendida na 1ª opção"; texto = `PRD atendida conforme a 1ª opção (${nome[dia]}).`; }
                else {
                    situacao = ordem === 1 ? "Atendida na 2ª opção" : `PRD em outro dia (${nome[dia]})`;
                    const partes = [];
                    if (porque.includes("ROTATIVA")) partes.push(PARECER.ROTATIVA);
                    if (porque.includes("SEM_PRD")) partes.push("Opção pedida em dia sem PRD (reunião de professores).");
                    if (porque.includes("OCUPADO")) partes.push("A opção pedida não coube na montagem do horário.");
                    partes.push(ordem === 1 ? `PRD atendida conforme a 2ª opção (${nome[dia]}).` : `PRD definida pelo DAPE: ${nome[dia]}.`);
                    texto = partes.join(" ");
                }
            }
            out.push({ prof: pr, pedidos: d.pedidos, anterior: d.antL, fixa: ehFixa(dem), dia, situacao, texto });
        });
        return out.sort((a, b) => a.prof.localeCompare(b.prof, "pt-BR"));
    }

    /* ---------- regras de ouro ---------- */
    function motivoBloqueio(E, S, b, p) {
        const R = E.regras, dia = p.dia, dIdx = DIAS.indexOf(dia);
        const ini = p.slots[0].ini, fim = p.slots[p.slots.length - 1].fim;
        // turma(s): livre, bloqueio, máximo por dia
        for (const t of b.turmas) {
            const tinfo = E.turmas[t]; if (!tinfo) return "turma fora da planilha de horário";
            const oc = (S.turma[t] || {})[dia] || [];
            if (oc.some(x => x.ini < fim && ini < x.fim)) return "turma ocupada";
            if (p.slots.some(s => tinfo.bloqueados.has(`${dia}|${s.h}`))) return "horário bloqueado da turma";
            if (R.turmaMaxDia && oc.length + b.k > R.turmaMaxDia) return "turma no máximo de aulas do dia";
        }
        // disciplina: dias diferentes e máximo por dia
        for (const dk of b.dkeys) {
            const ds = (S.disc[dk] || {})[dia] || [];
            if (ds.length) return "disciplina já tem aula neste dia";
            if (R.discMaxDia && b.k > R.discMaxDia) return "acima do máximo da disciplina por dia";
        }
        // professor
        const pr = b.prof, dem = E.profs[pr] || null;
        const oc = (S.prof[pr] || {})[dia] || [];
        if (oc.some(x => x.ini < fim && ini < x.fim)) return "professor ocupado";
        // nº 300: ANP não é aula presencial: não segue "Não posso", 1ª/última aula, jornada,
        // manhã e noite, máximo de aulas/turnos e descanso; e também não conta nessas regras
        // para as aulas presenciais do professor. Choque de horário continua proibido.
        const ocP = oc.filter(x => !x.anp);
        // nº 282/283/303 (ouro): TODO professor fica com um dia inteiro livre para a PRD —
        // com ou sem formulário (sem pedido, o SAGA escolhe o dia), fora o PGD e os dias sem PRD
        // nº 314 (item BA): no "horário ideal" as preferências do professor viram pontos (não barram);
        // continuam valendo: choque, turno da turma, portaria, jornada/descanso, PRD fixa, ANP, máximo de aulas
        const ideal = !!E._ideal;
        if (!ideal && !E._fixando && !oc.length && !diaLivreSobra(E, S, pr, dia)) return "professor ficaria sem dia de PRD";
        if (dem && !b.anp && !ideal) {
            const dv = (dem.disp || {})[`${dia}-${p.turno}`];
            if (dv && dv.v === "Não posso") return "professor marcou \"Não posso\"";
        }
        if (dem) {
            const pt = b.anp || ideal ? [] : (dem.pontas || []);
            if (p.primeiro && pt.includes(`${dia}-${p.turno}-INI`)) return "professor não pode a 1ª aula";
            if (p.ultimo && pt.includes(`${dia}-${p.turno}-FIM`)) return "professor não pode a última aula";
            // PRD/PGD da 1ª escolha: regra de ouro (só cede no passo final, com aviso)
            // nº 299 (item AY): horário especial por portaria — regra de ouro, nunca cede
            const esp = dem.especial;
            if (esp && esp.tipo) {
                if ((esp.grade || {})[`${dia}-${p.turno}`] === false) return "horário especial (portaria): turno não permitido";
                const hm = t => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
                const de = hm(esp.de), ate = hm(esp.ateH);
                if ((de != null && p.slots[0].ini < de) || (ate != null && p.slots[p.slots.length - 1].fim > ate)) return "horário especial (portaria): fora do horário";
                const mx = +esp.maxTurnos || 0;
                if (mx && new Set([...oc.map(x => x.turno), p.turno]).size > mx) return "horário especial (portaria): máximo de turnos no dia";
            }
            const pdx = prdDias(dem), subst = ehSubstituto(dem, pr);
            if (pdx.p1 && !E._fixando) {
                // nº 285: PRD com prioridade máxima (marcado pelo DAPE): a 1ª opção nunca cede
                if (dem.prdPrioridade === "MAXIMA" && dia === pdx.p1) return "dia de PRD do professor (prioridade máxima)";
                if (ideal) { /* PRD (não fixa) vira preferência forte nos pontos */ }
                else if (!subst) {
                    // efetivo: 1ª opção livre; no último recurso, a 1ª só cede se a 2ª ficar inteira livre
                    if (dia === pdx.p1 && (!E._relax || !pdx.p2 || oc0(S, pr, pdx.p2))) return "dia de PRD do professor";
                    if (dia === pdx.p2 && oc0(S, pr, pdx.p1)) return "dia de PRD do professor (2ª opção)";
                } else if (!E._relax && dia === pdx.p1) return "dia de PRD do professor";
            }
            // nº 282/283 (ouro): o professor com PRD sempre fica com um dia inteiro livre
            // (1ª opção, 2ª opção ou um 3º dia escolhido pelo SAGA), fora o dia do PGD

            // PGD, regra de bronze: no dia do PGD, aula em 1 turno só (sobram 2 turnos livres)
            if (!E._relax && !ideal && prdDias(dem).g === dia && oc.some(x => x.turno !== p.turno)) return "PGD precisa de 2 turnos livres";
        }
        // horário a evitar (ex.: sexta à noite do Superior): sem bloco de 3 e no máximo 2 aulas do professor
        // ANP (nº 289): vai para o dia/turno da regra GERAR_ANP (ex.: sexta à noite); só sai no último recurso
        // nº 304: regra firme, nem no último recurso — ANP nunca sai do dia da regra (se não couber, vai para "não coube")
        if (b.anp) { const pf = E.anpPref(b.turmas[0]); if (pf.length && !pf.includes(`${dia}-${p.turno}`)) return "ANP fora do dia definido na regra"; }
        if (!b.anp && !E._ideal && E.evitar(b.turmas[0]).includes(`${dia}-${p.turno}`)) {
            if (b.k >= 3) return "bloco de 3 no horário a evitar";
            const ja = oc.filter(x => x.turno === p.turno && !x.anp).length;
            if (ja + b.k > (R.evitarMaxProf || 2)) return "professor já tem 2 aulas no horário a evitar";
        }
        if (!b.anp) {   // regras de presença do professor (nº 300)
            const turnos = new Set(ocP.map(x => x.turno)); turnos.add(p.turno);
            if (turnos.has("M") && turnos.has("N")) return "manhã e noite no mesmo dia";
            if (R.maxTurnos && turnos.size > R.maxTurnos) return "acima do máximo de turnos";
            const todos = ocP.concat([{ ini, fim }]);
            const j0 = Math.min(...todos.map(x => x.ini)), j1 = Math.max(...todos.map(x => x.fim));
            if (R.jornadaMin && j1 - j0 > R.jornadaMin) return "jornada acima do máximo";
            if (R.maxAulasDia && !E._fixando && ocP.length + b.k > R.maxAulasDia) return "professor no máximo de aulas do dia";   // aula fixa: o máximo não vale (nº 273)
            if (R.interMin) {
                const ant = (dIdx > 0 ? (S.prof[pr] || {})[DIAS[dIdx - 1]] || [] : []).filter(x => !x.anp);
                if (ant.length && j0 + 1440 - Math.max(...ant.map(x => x.fim)) < R.interMin) return "interjornada (descanso) insuficiente";
                const prox = (dIdx < 4 ? (S.prof[pr] || {})[DIAS[dIdx + 1]] || [] : []).filter(x => !x.anp);
                if (prox.length && Math.min(...prox.map(x => x.ini)) + 1440 - j1 < R.interMin) return "interjornada (descanso) insuficiente";
            }
        }
        // ambiente exclusivo
        if (b.amb && !b.anp && E.ambientes[b.amb]?.exclusivo) {
            const oa = (S.amb[b.amb] || {})[dia] || [];
            if (oa.some(x => x.ini < fim && ini < x.fim)) return `${b.amb} ocupado`;
        }
        // SEPARAR
        for (const c of b.separar) {
            const os = (S.sep[c] || {})[dia] || [];
            if (os.some(x => x.ini < fim && ini < x.fim && x.bid !== b.id)) return `grupo ${c} (não pode bater)`;
        }
        return "";
    }

    const oc0 = (S, pr, dia) => ((S.prof[pr] || {})[dia] || []).length;
    // depois de usar o dia "dia", sobra algum dia inteiro livre para o PRD (fora o PGD)?
    function diaLivreSobra(E, S, pr, dia) {
        const dem = E.profs[pr];
        return DIAS.some(x => x !== dia && podeSerPrd(dem, x) && !oc0(S, pr, x));
    }
    /* ---------- pontos (quanto menor, melhor) ---------- */
    function pontos(E, S, b, p) {
        const dem = E.profs[b.prof] || null, dia = p.dia, chave = `${dia}-${p.turno}`;
        let s = 0;
        const n = b.k;
        if (dem) {
            if (prdOuro(dem).has(dia)) s += (ehSubstituto(dem, b.prof) ? 40 : 400) * n;   // substituto: PRD em segundo plano
            if (E._ideal) {   // nº 314: horário ideal — quebrar um pedido custa caro, mas não barra
                const dvi = (dem.disp || {})[`${dia}-${p.turno}`];
                if (dvi && dvi.v === "Não posso") s += 300 * n;
                const pdi = prdDias(dem);
                if (pdi.p2 && dia === pdi.p2) s += 150 * n;
                if (pdi.g === dia) s += 120 * n;
            }
            const pd = prdDias(dem);
            // PGD, regra de prata: o dia todo livre (preferência forte); o 1º turno usado custa caro
            if (pd.g === dia) s += (oc0(S, b.prof, dia) ? 20 : 250) + 20 * n;
            if (pd.p2 && dia === pd.p2) s += (((S.prof[b.prof] || {})[pd.p1] || []).length ? 300 : 8) * n;   // 2ª opção do PRD
            const dv = (dem.disp || {})[chave];
            if (dv && dv.v === "Evitar") s += 15 * n;
            if (dv && dv.v === "Prefiro") s -= 4 * n;
            const oc = ((S.prof[b.prof] || {})[dia] || []).length;
            if (dem.maxDia && +dem.maxDia > 0 && oc + n > +dem.maxDia) s += 15 * (oc + n - +dem.maxDia);
        }
        // sugestão do professor (preferência forte)
        const sug = E.sugIdx[norm(b.prof)];
        if (sug) p.slots.forEach(sl => b.turmas.forEach(t => { if (sug.has(`${dia}|${norm(sl.h)}|${norm(t)}`)) s -= 60; }));
        // ANP
        if (b.anp) {
            const prefs = E.anpPref(b.turmas[0]);
            const i = prefs.indexOf(chave);
            s += i === 0 ? -80 : i > 0 ? -20 : 10;   // nº 300: 1ª preferência da regra (ex.: sexta à noite) pesa mais
        } else {
            if (E.evitar(b.turmas[0]).includes(chave)) s += 40 * n;
            if (b.amb && E.ambientes[b.amb]?.turno && E.ambientes[b.amb].turno !== p.turno) s += 10;
        }
        if (p.slots.some(x => x.soPedido)) s += 20 * p.slots.filter(x => x.soPedido).length;
        // poucos dias e poucas noites por professor
        const ocDia = (S.prof[b.prof] || {})[dia] || [];
        // professor em poucos dias; 1 aula sozinha num dia novo custa mais
        if (!ocDia.length && !b.anp) s += 30 + (n === 1 ? 40 : 0);   // ANP não conta como ida à escola (nº 289)
        if (p.turno === "N" && !ocDia.some(x => x.turno === "N")) s += 25;
        // janelas (buracos) na turma e no professor, no turno
        const buraco = (lista, ini, fim) => {
            const no = lista.filter(x => x.turno === p.turno).concat([{ ini, fim }]).sort((a, c) => a.ini - c.ini);
            let g = 0; for (let i = 1; i < no.length; i++) if (no[i].ini - no[i - 1].fim > 25) g++;
            return g;
        };
        const ini = p.slots[0].ini, fim = p.slots[p.slots.length - 1].fim;
        b.turmas.forEach(t => { s += 10 * buraco((S.turma[t] || {})[dia] || [], ini, fim); });
        s += 4 * buraco(ocDia, ini, fim);
        // acordo MESMO_DIA: o parceiro já dá aula nesta turma neste dia
        (E.acordos[norm(b.prof)] || []).forEach(a => {
            if (a.turmas.length && !b.turmas.some(t => a.turmas.includes(norm(t)))) return;
            if (b.turmas.some(t => ((S.turma[t] || {})[dia] || []).some(x => norm(x.prof) === a.parceiro))) s -= 20;
        });
        return s;
    }

    /* ---------- colocar / retirar ---------- */
    function colocar(E, S, b, p) {
        const ini = p.slots[0].ini, fim = p.slots[p.slots.length - 1].fim;
        const it = { bid: b.id, ini, fim, turno: p.turno, prof: b.prof };
        p.slots.forEach(sl => {
            const um = { bid: b.id, ini: sl.ini, fim: sl.fim, turno: p.turno, prof: b.prof, anp: !!b.anp };
            lst(S.prof, b.prof, p.dia).push(um);
            b.turmas.forEach(t => lst(S.turma, t, p.dia).push(um));
        });
        if (b.amb && !b.anp) lst(S.amb, b.amb, p.dia).push(it);
        b.separar.forEach(c => lst(S.sep, c, p.dia).push(it));
        b.dkeys.forEach(dk => lst(S.disc, dk, p.dia).push(it));
        S.colocado[b.id] = p;
    }
    function retirar(E, S, b) {
        const p = S.colocado[b.id]; if (!p) return;
        const tira = (o, k) => { const a = (o[k] || {})[p.dia]; if (a) o[k][p.dia] = a.filter(x => x.bid !== b.id); };
        tira(S.prof, b.prof); b.turmas.forEach(t => tira(S.turma, t));
        if (b.amb) tira(S.amb, b.amb); b.separar.forEach(c => tira(S.sep, c)); b.dkeys.forEach(dk => tira(S.disc, dk));
        delete S.colocado[b.id];
    }

    function candidatos(E, S, b) {
        const r = [];
        posicoes(E, b).forEach(p => { if (!motivoBloqueio(E, S, b, p)) r.push({ p, pts: pontos(E, S, b, p) }); });
        return r.sort((a, c) => a.pts - c.pts);
    }
    // por que não coube: o motivo mais frequente entre as posições
    function porQue(E, S, b) {
        const c = {};
        const ps = posicoes(E, b);
        if (!ps.length) return turnosDe(E, b).size ? "não há horários seguidos suficientes no turno da turma"
            : b.turmas.length > 1 ? "as turmas da junção não têm turno em comum" : "turno da turma não definido ou sem horários";
        ps.forEach(p => { const m = motivoBloqueio(E, S, b, p); if (m) c[m] = (c[m] || 0) + 1; });
        const top = Object.entries(c).sort((a, d) => d[1] - a[1]).slice(0, 2).map(x => x[0]);
        return top.join("; ");
    }

    // dias em que o professor iria à escola para 1 aula só
    function diasUmaAula(E, S, blocos) {
        const out = [];
        Object.entries(S.prof).forEach(([pr, ds]) => {
            const pres = l => l.filter(x => !x.anp);   // ANP não é ida à escola (nº 289)
            const tot = Object.values(ds).reduce((a, l) => a + pres(l).length, 0);
            if (tot < 2) return;   // professor com 1 aula na semana: não tem como
            Object.entries(ds).forEach(([dia, l]) => { const q = pres(l); if (q.length === 1) out.push({ prof: pr, dia, bid: q[0].bid }); });
        });
        return out;
    }
    // arrumação final: tira o professor de dias com 1 aula só (muda a aula de dia ou traz outra para junto)
    function consolidar(E, S, blocos, nivel) {
        const pode = o => o && !o.fixo && !o.anp && nivel(o) !== 0;   // ANP fica no dia da regra (nº 289)
        for (let volta = 0; volta < 3; volta++) {
            const lista = diasUmaAula(E, S, blocos);
            if (!lista.length) return;
            let mudou = false;
            lista.forEach(({ prof, dia, bid }) => {
                const ds = S.prof[prof] || {};
                if (((ds[dia]) || []).length !== 1) return;
                const b = blocos[bid];
                // 1) leva a aula sozinha para um dia em que o professor já está
                if (pode(b)) {
                    const antes = S.colocado[b.id];
                    retirar(E, S, b);
                    const c = candidatos(E, S, b).filter(x => x.p.dia !== dia && ((S.prof[prof] || {})[x.p.dia] || []).length >= 1);
                    if (c.length) { colocar(E, S, b, c[0].p); mudou = true; return; }
                    colocar(E, S, b, antes);
                }
                // 2) traz para este dia outra aula do professor de um dia que fica com 2 ou mais (ou vazio)
                for (const o of blocos) {
                    if (o.prof !== prof || o.id === bid || !pode(o)) continue;
                    const po = S.colocado[o.id]; if (!po || po.dia === dia) continue;
                    const resta = ((S.prof[prof] || {})[po.dia] || []).length - o.k;
                    if (resta === 1) continue;
                    retirar(E, S, o);
                    const c = candidatos(E, S, o).filter(x => x.p.dia === dia);
                    if (c.length) { colocar(E, S, o, c[0].p); mudou = true; return; }
                    colocar(E, S, o, po);
                }
            });
            if (!mudou) return;
        }
    }

    // nº 314 (item BA): o que o horário (ideal) pede de cada professor — pedido não atendido por aula
    function relatorioIdeal(E, S, blocos) {
        const por = {};
        const salvo = { ideal: E._ideal, relax: E._relax }; E._ideal = false; E._relax = false;
        try {
            blocos.forEach(b => {
                const p = S.colocado[b.id]; if (!p || b.fixo) return;
                retirar(E, S, b);
                const m = motivoBloqueio(E, S, b, p);
                colocar(E, S, b, p);
                if (m) (por[b.prof] = por[b.prof] || []).push({ b, dia: p.dia, h: p.slots[0].h, motivo: m });
            });
        } finally { E._ideal = salvo.ideal; E._relax = salvo.relax; }
        return Object.entries(por).map(([prof, itens]) => ({ prof, itens })).sort((a, c) => c.itens.length - a.itens.length || a.prof.localeCompare(c.prof, "pt-BR"));
    }

    // nº 301: sexta à noite sem aula vaga: se ficou horário livre na 1ª preferência da ANP
    // (ex.: sexta à noite) e há ANP da mesma turma na 2ª (sexta à tarde), traz para a noite;
    // se o buraco for de 1 aula e só houver bloco de 2, troca com uma ANP de 1 que já está à noite
    function noiteSemVaga(E, S, blocos) {
        const anps = blocos.filter(b => b.anp && !b.juncao && !b.fixo && S.colocado[b.id]);
        const turmas = [...new Set(anps.map(b => b.turmas[0]))];
        turmas.forEach(t => {
            const pf = E.anpPref(t); if (pf.length < 2) return;
            const [d1, t1] = pf[0].split("-");
            for (let volta = 0; volta < 4; volta++) {
                const fora = anps.filter(b => b.turmas[0] === t && pf.indexOf(`${S.colocado[b.id].dia}-${S.colocado[b.id].turno}`) !== 0)
                    .sort((a, c) => c.k - a.k);
                if (!fora.length) return;
                let mudou = false;
                for (const b of fora) {
                    const antes = S.colocado[b.id];
                    retirar(E, S, b);
                    const c = candidatos(E, S, b).filter(x => x.p.dia === d1 && x.p.turno === t1);
                    if (c.length) { colocar(E, S, b, c[0].p); mudou = true; break; }
                    // troca: uma ANP menor que está à noite vai para o lugar desta
                    const menores = anps.filter(o => o !== b && o.turmas[0] === t && o.k < b.k && S.colocado[o.id]?.dia === d1 && S.colocado[o.id]?.turno === t1);
                    let feito = false;
                    for (const o of menores) {
                        const po = S.colocado[o.id]; retirar(E, S, o);
                        const c2 = candidatos(E, S, b).filter(x => x.p.dia === d1 && x.p.turno === t1);
                        if (c2.length) {
                            colocar(E, S, b, c2[0].p);
                            const c3 = candidatos(E, S, o).filter(x => pf.includes(`${x.p.dia}-${x.p.turno}`));
                            if (c3.length) { colocar(E, S, o, c3[0].p); feito = true; break; }
                            retirar(E, S, b);
                        }
                        colocar(E, S, o, po);
                    }
                    if (feito) { mudou = true; break; }
                    colocar(E, S, b, antes);
                }
                if (!mudou) return;
            }
        });
    }

    /* ---------- uma tentativa ---------- */
    function tentativa(E, blocosBase, rnd, fixas) {
        const blocos = blocosBase.slice();
        const S = novoEstado(E);
        const naoCoube = [];
        // fixas (modo ajuste): entram primeiro, se ainda forem válidas
        blocos.forEach(b => { if (b.manual) { b.manual = null; b.fixo = false; } });
        S.manuais = [];
        // nº 309: primeiro as exceções do DAPE (forcar), depois as demais
        (fixas || []).slice().sort((a, c) => (c.forcar ? 1 : 0) - (a.forcar ? 1 : 0)).forEach(f => {
            const b = blocos.find(x => !S.colocado[x.id] && x.k === f.k && x.anp === !!f.anp && norm(x.prof) === norm(f.prof) && x.dkeys.slice().sort().join() === f.dkeys.slice().sort().join());
            if (!b) return;
            if (f.forcar) {
                const p = posicoesTodas(E, b).find(q => q.dia === f.dia && norm(q.slots[0].h) === norm(f.h));
                if (p && !choqueEm(E, S, b, p)) { const m = explicar(E, S, b, p).motivo; colocar(E, S, b, p); b.fixo = true; b.manual = m || "colocada pelo DAPE"; S.manuais.push(b.id); }
                return;
            }
            const p = posicoes(E, b).find(q => q.dia === f.dia && norm(q.slots[0].h) === norm(f.h));
            if (p && !motivoBloqueio(E, S, b, p)) colocar(E, S, b, p);
        });
        // aulas fixas (pedido do professor com disciplina): entram antes de tudo, no dia e horário pedidos
        S.fixasFora = [];
        blocos.filter(b => b.fixDia && !S.colocado[b.id]).forEach(b => {
            const p = posicoes(E, b).find(q => q.dia === b.fixDia && q.slots[0].ini === b.fixIni);
            E._relax = true; E._fixando = true;   // o próprio professor pediu: o PRD/PGD dele e o máximo de aulas por dia não impedem
            const m = p ? motivoBloqueio(E, S, b, p) : "horário pedido não existe no turno da turma";
            E._relax = false; E._fixando = false;
            if (p && !m) { colocar(E, S, b, p); b.fixo = true; } else { b.fixo = false; S.fixasFora.push({ b, motivo: m }); }
        });
        const nivel = b => (E.sugIdx[norm(b.prof)] && b.turmas.some(t => [...E.sugIdx[norm(b.prof)]].some(k => k.endsWith("|" + norm(t))))) ? 0
            : (b.amb && !b.anp && E.ambientes[b.amb]?.exclusivo) ? 1 : b.anp && E.anpPref(b.turmas[0]).length ? 0.5 : b.juncao ? 2 : b.anp ? 4 : 3;   // nº 304: ANP com dia definido entra antes das presenciais
        const liberdade = b => { if (b._lib == null) b._lib = posicoes(E, b).filter(p => !motivoBloqueio(E, novoEstado(E), b, p)).length; return b._lib; };
        // folga da turma: horários livres − aulas (turmas apertadas primeiro)
        if (!E._folga) {
            E._folga = {};
            const aulasT = {};
            blocosBase.forEach(b => b.turmas.forEach(t => { aulasT[t] = (aulasT[t] || 0) + b.k; }));
            Object.keys(aulasT).forEach(t => {
                const ti = E.turmas[t]; if (!ti) { E._folga[t] = 0; return; }
                const sl = (E.slots[ti.mod] || []).filter(x => !x.especial && ti.turnos.includes(x.turno));
                const livres = DIAS.length * sl.length - [...ti.bloqueados].filter(k => sl.some(x => k.endsWith("|" + x.h))).length;
                E._folga[t] = livres - aulasT[t];
            });
        }
        const folga = b => Math.min(...b.turmas.map(t => E._folga[t] ?? 99));
        // nº 301: entre as ANP, as maiores (2 aulas) entram primeiro, para ficar à noite;
        // as de 1 aula preenchem o que sobra e, se não couber, vão para a tarde
        const ordem = blocos.filter(b => !S.colocado[b.id]).map(b => ({ b, o: [nivel(b), b.anp ? -b.k * 100 + rnd() : Math.min(folga(b), 12) * 2 + liberdade(b) / 25 + rnd() * 3, -b.k] }))
            .sort((x, y) => x.o[0] - y.o[0] || x.o[1] - y.o[1] || x.o[2] - y.o[2]).map(x => x.b);
        const escolher = b => {
            const c = candidatos(E, S, b);
            if (!c.length) return false;
            // escolhe entre os melhores com um pouco de sorteio
            const melhor = c[0].pts, top = c.filter(x => x.pts <= melhor + 3);
            colocar(E, S, b, top[Math.floor(rnd() * top.length)].p);
            return true;
        };
        // v27.6: nunca divide para caber; o que não couber vai para "não coube"
        // nº 309: "abrir versão" só mostra a versão (não gera nada novo)
        if (E._soFixas) ordem.forEach(b => naoCoube.push(b));
        else ordem.forEach(b => { if (!escolher(b)) naoCoube.push(b); });
        // reparo: tira até duas aulas do caminho, coloca a que sobrou e recoloca as retiradas
        const choquesEm = (b, p) => {
            const ini = p.slots[0].ini, fim = p.slots[p.slots.length - 1].fim, ch = new Set();
            const ver = l => (l || []).filter(x => x.ini < fim && ini < x.fim).forEach(x => ch.add(x.bid));
            ver((S.prof[b.prof] || {})[p.dia]);
            b.turmas.forEach(t => ver((S.turma[t] || {})[p.dia]));
            if (b.amb && !b.anp) ver((S.amb[b.amb] || {})[p.dia]);
            b.separar.forEach(c => ver((S.sep[c] || {})[p.dia]));
            b.dkeys.forEach(dk => ((S.disc[dk] || {})[p.dia] || []).forEach(x => ch.add(x.bid)));
            return [...ch];
        };
        // reparo em cadeia: para colocar b, tira até 2 aulas do caminho; cada retirada
        // procura outro lugar e, se não achar, tenta o mesmo truque (profundidade limitada)
        let orc = 0;
        // diário de mudanças: desfaz tudo o que a cadeia mexeu quando ela não dá certo
        const diario = [];
        const pôr = (x, p) => { colocar(E, S, x, p); diario.push([x, null]); };
        const tirar = x => { const p = S.colocado[x.id]; retirar(E, S, x); diario.push([x, p]); };
        const desfazer = marca => { while (diario.length > marca) { const [x, p] = diario.pop(); if (p) colocar(E, S, x, p); else retirar(E, S, x); } };
        const encaixar = (b, prof, proib) => {
            const ps = posicoes(E, b).slice().sort(() => rnd() - 0.5);
            for (const p of ps) {
                if (orc-- <= 0) return false;
                const ch = choquesEm(b, p);
                if (!ch.length || ch.length > 2 || ch.some(id => proib.has(id))) continue;
                const outros = ch.map(id => blocos[id]);
                if (outros.some(o => !o || nivel(o) === 0 || o.fixo)) continue;
                const marca = diario.length;
                outros.forEach(tirar);
                if (motivoBloqueio(E, S, b, p)) { desfazer(marca); continue; }
                pôr(b, p);
                const p2 = new Set(proib); p2.add(b.id);
                let ok = true;
                for (const o of outros) {
                    const c2 = candidatos(E, S, o);
                    if (c2.length) { pôr(o, c2[0].p); continue; }
                    if (prof > 0 && encaixar(o, prof - 1, p2)) continue;
                    ok = false; break;
                }
                if (ok) return true;
                desfazer(marca);
            }
            return false;
        };
        const reparar = () => { for (let volta = 0; volta < 4 && naoCoube.length; volta++) {
            for (let i = naoCoube.length - 1; i >= 0; i--) {
                orc = E._orc || 2000;
                diario.length = 0;
                if (encaixar(naoCoube[i], E._prof ?? 1, new Set())) naoCoube.splice(i, 1);
            }
        } };
        if (!E._soFixas) reparar();
        // último recurso: a regra de ouro do PRD/PGD cede (fica registrado e a tela avisa)
        if (naoCoube.length && !E._soFixas) {
            E._relax = true;
            try {
                for (let i = naoCoube.length - 1; i >= 0; i--) if (escolher(naoCoube[i])) naoCoube.splice(i, 1);
                reparar();
            } finally { E._relax = false; }
            // devolve o PRD/PGD sempre que der: tenta tirar de lá as aulas que entraram cedendo
            blocos.forEach(b => {
                const p = S.colocado[b.id]; if (!p || b.fixo || nivel(b) === 0) return;
                const dm = E.profs[b.prof], pg = prdDias(dm).g;
                const quebraPgd = pg === p.dia && new Set(((S.prof[b.prof] || {})[p.dia] || []).map(x => x.turno)).size > 1;
                if (!prdOuro(dm).has(p.dia) && !quebraPgd) return;
                retirar(E, S, b);
                const c = candidatos(E, S, b);
                if (c.length) { colocar(E, S, b, c[0].p); return; }
                orc = E._orc || 2000; diario.length = 0;
                if (!encaixar(b, E._prof ?? 1, new Set())) colocar(E, S, b, p);
            });
        }
        if (!E._soFixas) { consolidar(E, S, blocos, nivel); noiteSemVaga(E, S, blocos); }
        let total = 0;
        blocos.forEach(b => { const p = S.colocado[b.id]; if (p) { retirar(E, S, b); total += pontos(E, S, b, p); colocar(E, S, b, p); } });
        S.diasUm = diasUmaAula(E, S, blocos);
        const sp = situacaoPrd(E, S, blocos);
        S.cedidos = sp.cedidos; S.prd2 = sp.segunda; S.pgdBronze = sp.pgdBronze; S.prd3 = sp.terceiro;
        total += 150 * S.diasUm.length + 500 * S.cedidos.length + 60 * S.prd2.length + 80 * S.pgdBronze.length + 200 * S.prd3.length;
        return { S, naoCoube, total, blocos: blocos.filter(b => !b.descartado) };
    }

    /* ---------- entrada pública ---------- */
    function prepararEntrada(E) {
        E.regras = E.regras || {};
        // nº 289: dias sem PRD do período (ex.: quarta, reunião) e limpeza das contas guardadas
        SEM_PRD = diasDe(E.regras.semPrd || []);
        Object.values(E.profs || {}).forEach(d => { if (d) { delete d._dias; delete d._ouro; } });
        // índice das sugestões por professor: "DIA|HORARIO|TURMA"
        E.sugIdx = {};
        // aulas fixas: sugestões que trazem a disciplina (prof|turma|disciplina → dia → inícios)
        E.fixasIdx = {};
        (E.sugestoes || []).filter(s => s.disc).forEach(s => {
            const k = `${norm(s.prof)}|${norm(s.turma)}|${norm(s.disc)}`, ini = faixa(s.h)[0];
            if (ini == null) return;
            ((E.fixasIdx[k] = E.fixasIdx[k] || {})[s.dia] = E.fixasIdx[k][s.dia] || []).push(ini);
        });
        (E.sugestoes || []).forEach(s => { (E.sugIdx[norm(s.prof)] = E.sugIdx[norm(s.prof)] || new Set()).add(`${s.dia}|${norm(s.h)}|${norm(s.turma)}`); });
        // acordos MESMO_DIA (nos dois sentidos)
        E.acordos = {};
        (E.acordosLista || []).filter(a => norm(a.tipo) === "MESMO_DIA" && a.a && a.b).forEach(a => {
            const turmas = (a.turmas || []).map(norm);
            (E.acordos[norm(a.a)] = E.acordos[norm(a.a)] || []).push({ parceiro: norm(a.b), turmas });
            (E.acordos[norm(a.b)] = E.acordos[norm(a.b)] || []).push({ parceiro: norm(a.a), turmas });
        });
        const cursoDe = t => E.turmas[t]?.curso || "";
        E.anpPref = t => { const c = norm(cursoDe(t)); const r = (E.regras.anp || []).find(x => x.curso && c.includes(norm(x.curso))) || (E.regras.anp || []).find(x => !x.curso && x.mod === E.turmas[t]?.mod); return r ? r.prefs : []; };
        E.evitar = t => (E.regras.evitar || []).filter(x => !x.mod || x.mod === "TODAS" || x.mod === E.turmas[t]?.mod).map(x => x.chave);
        return E;
    }

    function gerar(entrada, opcoes = {}) {
        const E = prepararEntrada(entrada);
        E._soFixas = !!opcoes.soFixas; E._ideal = !!opcoes.ideal;
        const blocos = prepararBlocos(E);
        const tentativas = opcoes.tentativas || 12;
        const rnd = sorteio(opcoes.semente || 20270217);
        let melhor = null;
        for (let i = 0; i < tentativas; i++) {
            const r = tentativa(E, blocos, sorteio(Math.floor(rnd() * 1e9) + i), opcoes.fixas);
            const nota = r.naoCoube.reduce((s, b) => s + b.k, 0) * 10000 + r.total;
            if (!melhor || nota < melhor.nota) melhor = { ...r, nota, tentativa: i + 1 };
            if (opcoes.aoProgredir) opcoes.aoProgredir(i + 1, tentativas, melhor);
        }
        return resultado(E, blocos, melhor);
    }

    // versão assíncrona: devolve o controle à tela entre as tentativas
    async function gerarAsync(entrada, opcoes = {}) {
        const E = prepararEntrada(entrada);
        E._soFixas = !!opcoes.soFixas; E._ideal = !!opcoes.ideal;
        const blocos = prepararBlocos(E);
        const tentativas = opcoes.tentativas || 12;
        const rnd = sorteio(opcoes.semente || 20270217);
        let melhor = null;
        for (let i = 0; i < tentativas; i++) {
            const r = tentativa(E, blocos, sorteio(Math.floor(rnd() * 1e9) + i), opcoes.fixas);
            const nota = r.naoCoube.reduce((s, b) => s + b.k, 0) * 10000 + r.total;
            if (!melhor || nota < melhor.nota) melhor = { ...r, nota, tentativa: i + 1 };
            if (opcoes.aoProgredir) opcoes.aoProgredir(i + 1, tentativas, melhor);
            if (E._soFixas) break;
            await new Promise(res => setTimeout(res, 0));
        }
        return resultado(E, blocos, melhor);
    }

    function resultado(E, blocos, m) {
        const ids = new Set(m.S.divididos);
        return {
            manuais: m.S.manuais || [], fixasFora: m.S.fixasFora || [], cedidos: m.S.cedidos || [], prd2: m.S.prd2 || [], prd3: m.S.prd3 || [], diasUm: m.S.diasUm || [],
            juncoesDesfeitas: E.juncoesDesfeitas || [],
            E, blocos: m.blocos.filter(b => !ids.has(b.id)), todos: m.blocos, divididos: m.S.divididos.map(i => m.blocos[i]), S: m.S, tentativa: m.tentativa,
            naoCoube: m.naoCoube.map(b => ({ b, motivo: porQue(E, m.S, b) })),
            total: m.total
        };
    }

    // resumo para a tela: aulas, PRD/PGD atendidos, sugestões mantidas, noites
    function resumo(R) {
        const { E, blocos, S } = R;
        const aulas = blocos.reduce((s, b) => s + b.k, 0), colocadas = blocos.filter(b => S.colocado[b.id]).reduce((s, b) => s + b.k, 0);
        let prdOk = 0, prdTot = 0;
        Object.entries(E.profs).forEach(([pr, d]) => {
            if (!d) return;
            const pd = prdDias(d), livre = dia => !((S.prof[pr] || {})[dia] || []).length;
            if (pd.p1) { prdTot++; if (livre(pd.p1) || (pd.p2 && livre(pd.p2)) || DIAS.some(x => x !== pd.g && livre(x))) prdOk++; }   // 1ª, 2ª ou 3º dia
            if (pd.g) { prdTot++; if (new Set(((S.prof[pr] || {})[pd.g] || []).map(x => x.turno)).size <= 1) prdOk++; }   // PGD: prata ou bronze
        });
        let sugTot = 0, sugOk = 0;
        (E.sugestoes || []).forEach(s => {
            sugTot++;
            const oc = (S.prof[s.prof] || {})[s.dia] || [];
            const [a] = faixa(s.h);
            if (oc.some(x => x.ini === a && (R.todos || blocos)[x.bid]?.turmas.some(t => norm(t) === norm(s.turma)))) sugOk++;
        });
        let noites = 0;
        Object.values(S.prof).forEach(ds => Object.values(ds).forEach(l => { if (l.some(x => x.turno === "N")) noites++; }));
        return { aulas, colocadas, naoCoube: R.naoCoube.reduce((s, x) => s + x.b.k, 0), prdOk, prdTot, sugOk, sugTot, noites, pontos: R.total,
            prdCedidos: (S.cedidos || []).length, diasUmaAula: (S.diasUm || []).length };
    }

    // linhas da matriz (uma por aula de cada turma)
    function linhasMatriz(R) {
        const out = [];
        R.blocos.forEach(b => {
            const p = R.S.colocado[b.id]; if (!p) return;
            p.slots.forEach(sl => b.turmas.forEach((t, i) => out.push({
                turma: t, mod: R.E.turmas[t]?.mod || "", dia: p.dia, horario: sl.h, disciplina: b.discs[i], professor: b.prof,
                ambiente: b.anp ? "" : (b.amb || ""), juncao: b.juncao || "", anp: b.anp ? "SIM" : "", origem: b.manual ? "DAPE" : "GERADOR"
            })));
        });
        return out;
    }

    const API = { DIAS, norm, faixa, minutos, gerar, gerarAsync, resumo, linhasMatriz, candidatos, motivoBloqueio, colocar, retirar, porQue, pontos, posicoes, prepararBlocos, dividir, prdOuro, prdDias, situacaoPrd, parecerPrd, diasUmaAula, posicoesTodas, choqueEm, explicar, relatorioIdeal };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    else raiz.GERM = API;
})(typeof window !== "undefined" ? window : globalThis);
