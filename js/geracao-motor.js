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
        if (n === 4) return /JUNTAS|^4$/.test(norm(regras.agrupar4)) ? [3, 1] : [2, 2];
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
            dividir(comum - anp, dem.agrup3, dem.agrup5, E.regras).forEach((k, n) => blocos.push({ ...base, id: id++, k, amb, anp: false, parte: n }));
            for (let a = 0; a < anp; a++) blocos.push({ ...base, id: id++, k: 1, amb: "", anp: true, parte: 90 + a });
            // junção com aulas diferentes: o que sobra de cada turma vira bloco próprio
            if (ehJ) ls.forEach(l => { const resto = l.aulas - comum; dividir(resto, dem.agrup3, dem.agrup5, E.regras).forEach((k, n) => blocos.push({ prof, juncao: "", turmas: [l.turma], discs: [l.disciplina], linhas: [l], separar, id: id++, k, amb: l.ambiente || "", anp: false, parte: 50 + n })); });
        });
        // chave de disciplina por turma (para "dias diferentes" e máximo por dia)
        blocos.forEach(b => { b.dkeys = b.turmas.map((t, i) => `${norm(t)}|${norm(b.discs[i])}`); });
        return blocos;
    }

    /* ---------- estado ---------- */
    function novoEstado(E) {
        return { prof: {}, turma: {}, amb: {}, sep: {}, disc: {}, colocado: {}, divididos: [] };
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
        if (dem) {
            const dv = (dem.disp || {})[`${dia}-${p.turno}`];
            if (dv && dv.v === "Não posso") return "professor marcou \"Não posso\"";
            const pt = dem.pontas || [];
            if (p.primeiro && pt.includes(`${dia}-${p.turno}-INI`)) return "professor não pode a 1ª aula";
            if (p.ultimo && pt.includes(`${dia}-${p.turno}-FIM`)) return "professor não pode a última aula";
        }
        const turnos = new Set(oc.map(x => x.turno)); turnos.add(p.turno);
        if (turnos.has("M") && turnos.has("N")) return "manhã e noite no mesmo dia";
        if (R.maxTurnos && turnos.size > R.maxTurnos) return "acima do máximo de turnos";
        const todos = oc.concat([{ ini, fim }]);
        const j0 = Math.min(...todos.map(x => x.ini)), j1 = Math.max(...todos.map(x => x.fim));
        if (R.jornadaMin && j1 - j0 > R.jornadaMin) return "jornada acima do máximo";
        if (R.maxAulasDia && oc.length + b.k > R.maxAulasDia) return "professor no máximo de aulas do dia";
        if (R.interMin) {
            const ant = dIdx > 0 ? (S.prof[pr] || {})[DIAS[dIdx - 1]] || [] : [];
            if (ant.length && j0 + 1440 - Math.max(...ant.map(x => x.fim)) < R.interMin) return "interjornada (descanso) insuficiente";
            const prox = dIdx < 4 ? (S.prof[pr] || {})[DIAS[dIdx + 1]] || [] : [];
            if (prox.length && Math.min(...prox.map(x => x.ini)) + 1440 - j1 < R.interMin) return "interjornada (descanso) insuficiente";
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

    /* ---------- pontos (quanto menor, melhor) ---------- */
    function pontos(E, S, b, p) {
        const dem = E.profs[b.prof] || null, dia = p.dia, chave = `${dia}-${p.turno}`;
        let s = 0;
        const n = b.k;
        if (dem) {
            const w = [50, 30, 12];
            [dem.prd || [], dem.pgd || []].forEach(l => l.forEach((x, i) => { if (x === chave) s += (w[i] || 10) * n; }));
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
            s += i === 0 ? -30 : i > 0 ? -15 : 10;
        } else {
            if (E.evitar(b.turmas[0]).includes(chave)) s += 25 * n;
            if (b.amb && E.ambientes[b.amb]?.turno && E.ambientes[b.amb].turno !== p.turno) s += 10;
        }
        if (p.slots.some(x => x.soPedido)) s += 20 * p.slots.filter(x => x.soPedido).length;
        // poucos dias e poucas noites por professor
        const ocDia = (S.prof[b.prof] || {})[dia] || [];
        if (!ocDia.length) s += 6;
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
            const um = { bid: b.id, ini: sl.ini, fim: sl.fim, turno: p.turno, prof: b.prof };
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

    /* ---------- uma tentativa ---------- */
    function tentativa(E, blocosBase, rnd, fixas) {
        const blocos = blocosBase.slice();
        const S = novoEstado(E);
        const naoCoube = [];
        // fixas (modo ajuste): entram primeiro, se ainda forem válidas
        (fixas || []).forEach(f => {
            const b = blocos.find(x => !S.colocado[x.id] && x.k === f.k && x.anp === !!f.anp && norm(x.prof) === norm(f.prof) && x.dkeys.slice().sort().join() === f.dkeys.slice().sort().join());
            if (!b) return;
            const p = posicoes(E, b).find(q => q.dia === f.dia && norm(q.slots[0].h) === norm(f.h));
            if (p && !motivoBloqueio(E, S, b, p)) colocar(E, S, b, p);
        });
        const nivel = b => (E.sugIdx[norm(b.prof)] && b.turmas.some(t => [...E.sugIdx[norm(b.prof)]].some(k => k.endsWith("|" + norm(t))))) ? 0
            : (b.amb && !b.anp && E.ambientes[b.amb]?.exclusivo) ? 1 : b.juncao ? 2 : b.anp ? 4 : 3;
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
        const ordem = blocos.filter(b => !S.colocado[b.id]).map(b => ({ b, o: [nivel(b), Math.min(folga(b), 12) * 2 + liberdade(b) / 25 + rnd() * 3, -b.k] }))
            .sort((x, y) => x.o[0] - y.o[0] || x.o[1] - y.o[1] || x.o[2] - y.o[2]).map(x => x.b);
        const escolher = b => {
            const c = candidatos(E, S, b);
            if (!c.length) return false;
            // escolhe entre os melhores com um pouco de sorteio
            const melhor = c[0].pts, top = c.filter(x => x.pts <= melhor + 3);
            colocar(E, S, b, top[Math.floor(rnd() * top.length)].p);
            return true;
        };
        ordem.forEach(b => {
            if (escolher(b)) return;
            // não coube junto: divide (3 → 2 + 1, 2 → 1 + 1) e avisa na tela
            if (b.k > 1 && !b.filhoDe) {
                const partes = b.k === 3 ? [2, 1] : b.k === 2 ? [1, 1] : [b.k - 1, 1];
                const novos = partes.map((k, i) => ({ ...b, id: blocos.length + i, k, filhoDe: b.id, _pos: null, _lib: null }));
                novos.forEach(n => blocos.push(n));
                const ok = novos.map(escolher);
                if (ok.every(Boolean)) { S.divididos.push(b.id); return; }
                novos.forEach((n, i) => { if (ok[i]) retirar(E, S, n); });
                novos.forEach(n => { n.descartado = true; });
            }
            naoCoube.push(b);
        });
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
        for (let volta = 0; volta < 4 && naoCoube.length; volta++) {
            for (let i = naoCoube.length - 1; i >= 0; i--) {
                const b = naoCoube[i];
                let resolvido = false;
                const ps = posicoes(E, b).slice().sort(() => rnd() - 0.5);
                for (const p of ps) {
                    const ch = choquesEm(b, p);
                    if (!ch.length || ch.length > 2) continue;
                    const outros = ch.map(id => blocos[id]);
                    if (outros.some(o => !o || nivel(o) === 0 || o.fixo)) continue;
                    const antes = outros.map(o => S.colocado[o.id]);
                    outros.forEach(o => retirar(E, S, o));
                    if (motivoBloqueio(E, S, b, p)) { outros.forEach((o, k) => colocar(E, S, o, antes[k])); continue; }
                    colocar(E, S, b, p);
                    const novos = [];
                    for (const o of outros) {
                        const c2 = candidatos(E, S, o).filter(x => !(x.p.dia === S.colocado[b.id].dia && false));
                        if (!c2.length) break;
                        colocar(E, S, o, c2[0].p); novos.push(o);
                    }
                    if (novos.length === outros.length) { resolvido = true; break; }
                    novos.forEach(o => retirar(E, S, o)); retirar(E, S, b);
                    outros.forEach((o, k) => colocar(E, S, o, antes[k]));
                }
                if (resolvido) naoCoube.splice(i, 1);
            }
        }
        let total = 0;
        blocos.forEach(b => { const p = S.colocado[b.id]; if (p) { retirar(E, S, b); total += pontos(E, S, b, p); colocar(E, S, b, p); } });
        total += 15 * S.divididos.length;
        return { S, naoCoube, total, blocos: blocos.filter(b => !b.descartado) };
    }

    /* ---------- entrada pública ---------- */
    function prepararEntrada(E) {
        E.regras = E.regras || {};
        // índice das sugestões por professor: "DIA|HORARIO|TURMA"
        E.sugIdx = {};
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
        const blocos = prepararBlocos(E);
        const tentativas = opcoes.tentativas || 12;
        const rnd = sorteio(opcoes.semente || 20270217);
        let melhor = null;
        for (let i = 0; i < tentativas; i++) {
            const r = tentativa(E, blocos, sorteio(Math.floor(rnd() * 1e9) + i), opcoes.fixas);
            const nota = r.naoCoube.reduce((s, b) => s + b.k, 0) * 10000 + r.total;
            if (!melhor || nota < melhor.nota) melhor = { ...r, nota, tentativa: i + 1 };
            if (opcoes.aoProgredir) opcoes.aoProgredir(i + 1, tentativas, melhor);
            await new Promise(res => setTimeout(res, 0));
        }
        return resultado(E, blocos, melhor);
    }

    function resultado(E, blocos, m) {
        const ids = new Set(m.S.divididos);
        return {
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
            [(d.prd || [])[0], (d.prd || [])[1], (d.pgd || [])[0], (d.pgd || [])[1]].filter(Boolean).forEach(k => {
                const [dia, t] = k.split("-"); prdTot++;
                if (!((S.prof[pr] || {})[dia] || []).some(x => x.turno === t)) prdOk++;
            });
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
        return { aulas, colocadas, naoCoube: R.naoCoube.reduce((s, x) => s + x.b.k, 0), prdOk, prdTot, sugOk, sugTot, noites, pontos: R.total };
    }

    // linhas da matriz (uma por aula de cada turma)
    function linhasMatriz(R) {
        const out = [];
        R.blocos.forEach(b => {
            const p = R.S.colocado[b.id]; if (!p) return;
            p.slots.forEach(sl => b.turmas.forEach((t, i) => out.push({
                turma: t, mod: R.E.turmas[t]?.mod || "", dia: p.dia, horario: sl.h, disciplina: b.discs[i], professor: b.prof,
                ambiente: b.anp ? "" : (b.amb || ""), juncao: b.juncao || "", anp: b.anp ? "SIM" : ""
            })));
        });
        return out;
    }

    const API = { DIAS, norm, faixa, minutos, gerar, gerarAsync, resumo, linhasMatriz, candidatos, motivoBloqueio, colocar, retirar, porQue, pontos, posicoes, prepararBlocos, dividir };
    if (typeof module !== "undefined" && module.exports) module.exports = API;
    else raiz.GERM = API;
})(typeof window !== "undefined" ? window : globalThis);
