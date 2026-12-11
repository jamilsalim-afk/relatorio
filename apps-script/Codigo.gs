/* =====================================================================
   SAGA · IFRO Campus Cacoal — ÁREA RESTRITA (Google Apps Script)

   Este código roda na conta Google do DAPE, NÃO no navegador.
   É ele que:
     • confere SIAPE + senha (a planilha de senhas é PRIVADA)
     • guarda as senhas cifradas (SHA-256 com sal)
     • registra as solicitações de aula vaga
     • envia os e-mails para o DAPE e equipe
     • registra tudo na aba "Log"

   Como instalar: veja o arquivo LEIA-ME-AREA-RESTRITA.md
   (resumo: criar uma planilha privada → Extensões → Apps Script →
    colar este código → executar "configurarPlanilha" →
    Implantar como App da Web).

   Abas criadas automaticamente na planilha:
     Acesso       → quem pode entrar (Nome, SIAPE, E-mail, Perfil, Senha inicial…)
     Solicitacoes → todos os pedidos de aula vaga e as decisões
     Notificar    → quem recebe o e-mail a cada nova solicitação
     Log          → registro de entradas, trocas de senha, pedidos e decisões
===================================================================== */

/* ------------------------- CONFIGURAÇÃO ------------------------- */

// Endereço do site (aparece no e-mail como link). Com domínio próprio (item H),
// use o endereço novo, ex.: "https://saga.seudominio.com.br/"
const SITE_URL = "https://SEU-ENDERECO-DO-SISTEMA/index.html";

// PLANILHAS PRIVADAS (item G): ID da planilha mestra (o trecho entre /d/ e /edit
// no link). O script só entrega as planilhas cadastradas nela.
const PLANILHA_MESTRA_ID = "";
// chaves que só quem está logado pode ler
const CHAVES_RESTRITAS = /^(DESIGNACAO|MATRIZ)/;
// por quanto tempo o script reaproveita a leitura de uma planilha (segundos)
const CACHE_PLANILHA_SEG = 30;

// PACOTES DE RELATÓRIOS (v21): quem recebe cópia de cada e-mail semanal
const COPIA_PACOTES = "dape.cacoal@ifro.edu.br";
// O robô do envio automático entra com um segredo guardado em
// Projeto → Configurações do projeto → Propriedades do script:
//   ROBO_SEGREDO = (uma frase longa, a mesma cadastrada no GitHub)

// Se este código NÃO estiver dentro da planilha (Extensões → Apps Script),
// cole aqui o ID da planilha privada. Dentro da planilha, deixe vazio.
const ID_PLANILHA = "";

const SESSAO_HORAS = 6;            // tempo de login (máx. 6 h no Apps Script)
const MAX_TENTATIVAS = 5;          // erros de senha antes de bloquear
const BLOQUEIO_MINUTOS = 15;
const ITERACOES_HASH = 500;
const TAM_MIN_SENHA = 8;

const NOTIFICAR_PADRAO = [
  ["DAPE", "dape.cacoal@ifro.edu.br"],
  ["Denise", "denise.lima@ifro.edu.br"],
  ["Andreia", "andreia.paro@ifro.edu.br"],
  ["Leandro", "leandro.pereira@ifro.edu.br"],
  ["Jamil", "jamil@ifro.edu.br"]
];

/* --------------------------- ESTRUTURA --------------------------- */

const ABAS = {
  Acesso: ["Nome", "SIAPE", "E-mail", "Perfil", "Senha inicial", "Senha cifrada", "Sal", "Último acesso"],
  Solicitacoes: ["ID", "Criada em", "SIAPE", "Professor", "Modalidade", "Turma", "Data", "Horário",
                 "Tipo", "Na grade", "Disciplina", "Observação", "Situação",
                 "Decidida por", "Decidida em", "Resposta do DAPE", "Professor viu", "Pedido"],
  Notificar: ["Nome", "E-mail"],
  Log: ["Data e hora", "SIAPE", "Nome", "Ação", "Detalhes"],
  Coordenadores: ["Curso", "Nome", "E-mail"],
  Cobrancas: ["Data e hora", "Enviada por", "Professor", "Disciplina", "Turma", "Débito", "Destinatários", "Mensagem"],
  // v23: trocas, substituições e devoluções entre professores
  Trocas: ["ID", "Criada em", "Tipo", "Solicitante", "SIAPE solicitante", "Colega", "SIAPE colega",
           "Data", "Horário", "Turma", "Disciplina", "Data (colega)", "Horário (colega)", "Turma (colega)", "Disciplina (colega)",
           "Motivo", "Descrição", "Situação", "Respondida em", "Resposta do colega", "Lançada", "Lançada por", "Lançada em", "Referência"]
};

const SITUACAO = { PENDENTE: "Pendente", APROVADA: "Aprovada", RECUSADA: "Recusada", CANCELADA: "Cancelada" };

/* ======================= ENTRADA DA API ======================= */

function doPost(e) {
  let pedido = {};
  try {
    pedido = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return responder({ ok: false, erro: "Pedido inválido." });
  }

  try {
    const acao = String(pedido.acao || "");
    const publicas = { login: login_, sessao: sessao_, sair: sair_, csv: csv_, versao: versao_, loginRobo: loginRobo_ };
    const autenticadas = {
      trocarSenha: trocarSenha_,
      solicitar: solicitar_,
      minhas: minhas_,
      marcarVistas: marcarVistas_,
      cancelar: cancelar_,
      ocupados: ocupados_,
      aprovadas: aprovadas_,
      cobrar: cobrar_,
      cobrancas: cobrancas_,
      coordenadores: coordenadores_,
      enviarPacote: enviarPacote_,
      resumoPacote: resumoPacote_,
      listar: listar_,
      decidir: decidir_,
      trocaColegas: trocaColegas_,
      trocaCriar: trocaCriar_,
      trocaListar: trocaListar_,
      trocaResponder: trocaResponder_,
      trocaCancelar: trocaCancelar_,
      trocaLancar: trocaLancar_
    };

    if (publicas[acao]) return responder(publicas[acao](pedido));

    if (autenticadas[acao]) {
      const usuario = usuarioDaSessao_(pedido.token);
      if (!usuario) return responder({ ok: false, erro: "Sua sessão expirou. Entre novamente.", sessaoExpirada: true });
      if (usuario.trocarSenha && acao !== "trocarSenha") {
        return responder({ ok: false, erro: "Troque a senha inicial para continuar.", trocarSenha: true });
      }
      return responder(autenticadas[acao](pedido, usuario));
    }

    return responder({ ok: false, erro: "Ação desconhecida." });

  } catch (err) {
    registrarLog_("", "", "ERRO", String(err && err.stack || err));
    return responder({ ok: false, erro: "Erro no servidor. Tente de novo em instantes." });
  }
}

// Abrir o endereço no navegador mostra que o serviço está no ar
function doGet() {
  return responder({ ok: true, servico: "SAGA área restrita", versao: 1 });
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ========================= AUTENTICAÇÃO ========================= */

function login_(p) {
  const siape = limparSiape_(p.siape);
  const senha = String(p.senha || "");
  if (!siape || !senha) return { ok: false, erro: "Informe SIAPE e senha." };

  const cache = CacheService.getScriptCache();
  const chaveFalhas = "falhas:" + siape;
  const falhas = Number(cache.get(chaveFalhas) || 0);
  if (falhas >= MAX_TENTATIVAS) {
    return { ok: false, erro: `Muitas tentativas. Aguarde ${BLOQUEIO_MINUTOS} minutos ou procure o DAPE.` };
  }

  const reg = buscarUsuario_(siape);
  const negar = () => {
    cache.put(chaveFalhas, String(falhas + 1), BLOQUEIO_MINUTOS * 60);
    registrarLog_(siape, reg ? reg.nome : "", "LOGIN RECUSADO", "SIAPE ou senha incorretos");
    return { ok: false, erro: "SIAPE ou senha incorretos." };
  };

  if (!reg) return negar();

  let trocar = false;
  if (reg.senhaInicial) {
    if (senha !== reg.senhaInicial) return negar();
    trocar = true;
  } else if (reg.senhaCifrada && reg.sal) {
    if (cifrar_(senha, reg.sal) !== reg.senhaCifrada) return negar();
  } else {
    registrarLog_(siape, reg.nome, "LOGIN RECUSADO", "Sem senha cadastrada");
    return { ok: false, erro: "Seu acesso ainda não foi liberado. Procure o DAPE." };
  }

  cache.remove(chaveFalhas);

  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  const usuario = { siape: reg.siape, nome: reg.nome, perfil: reg.perfil, email: reg.email, trocarSenha: trocar };
  cache.put("sessao:" + token, JSON.stringify(usuario), SESSAO_HORAS * 3600);

  reg.aba.getRange(reg.linha, colunaDe_("Acesso", "Último acesso")).setValue(new Date());
  registrarLog_(siape, reg.nome, "LOGIN", trocar ? "Primeiro acesso (senha inicial)" : "");

  return { ok: true, token, nome: reg.nome, perfil: reg.perfil, trocarSenha: trocar };
}

function sessao_(p) {
  const u = usuarioDaSessao_(p.token);
  if (!u) return { ok: false, sessaoExpirada: true };
  return { ok: true, nome: u.nome, perfil: u.perfil, trocarSenha: !!u.trocarSenha };
}

function sair_(p) {
  const u = usuarioDaSessao_(p.token);
  if (p.token) CacheService.getScriptCache().remove("sessao:" + p.token);
  if (u) registrarLog_(u.siape, u.nome, "SAIR", "");
  return { ok: true };
}

function trocarSenha_(p, u) {
  const atual = String(p.senhaAtual || "");
  const nova = String(p.novaSenha || "");

  if (nova.length < TAM_MIN_SENHA) return { ok: false, erro: `A nova senha precisa ter pelo menos ${TAM_MIN_SENHA} caracteres.` };
  if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return { ok: false, erro: "Use letras e números na nova senha." };
  if (nova === atual) return { ok: false, erro: "A nova senha precisa ser diferente da atual." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const reg = buscarUsuario_(u.siape);
    if (!reg) return { ok: false, erro: "Usuário não encontrado." };

    const confere = reg.senhaInicial
      ? atual === reg.senhaInicial
      : (reg.sal && cifrar_(atual, reg.sal) === reg.senhaCifrada);
    if (!confere) {
      registrarLog_(u.siape, u.nome, "TROCA DE SENHA RECUSADA", "Senha atual incorreta");
      return { ok: false, erro: "A senha atual está incorreta." };
    }

    const sal = Utilities.getUuid().replace(/-/g, "");
    reg.aba.getRange(reg.linha, colunaDe_("Acesso", "Senha cifrada")).setValue(cifrar_(nova, sal));
    reg.aba.getRange(reg.linha, colunaDe_("Acesso", "Sal")).setValue(sal);
    reg.aba.getRange(reg.linha, colunaDe_("Acesso", "Senha inicial")).setValue("");
  } finally {
    lock.releaseLock();
  }

  u.trocarSenha = false;
  CacheService.getScriptCache().put("sessao:" + p.token, JSON.stringify(u), SESSAO_HORAS * 3600);
  registrarLog_(u.siape, u.nome, "TROCA DE SENHA", "");
  return { ok: true };
}

function usuarioDaSessao_(token) {
  if (!token || String(token).length < 30) return null;
  const cache = CacheService.getScriptCache();
  const bruto = cache.get("sessao:" + token);
  if (!bruto) return null;
  cache.put("sessao:" + token, bruto, SESSAO_HORAS * 3600); // renova a cada uso
  return JSON.parse(bruto);
}

function cifrar_(senha, sal) {
  let valor = sal + "|" + senha;
  for (let i = 0; i < ITERACOES_HASH; i++) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, valor, Utilities.Charset.UTF_8);
    valor = bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
  }
  return valor;
}

/* ========================= SOLICITAÇÕES ========================= */

function solicitar_(p, u) {
  const itens = Array.isArray(p.itens) ? p.itens.slice(0, 20) : [];
  if (!itens.length) return { ok: false, erro: "Escolha ao menos um horário." };

  const disciplina = texto_(p.disciplina, 120);
  const observacao = texto_(p.observacao, 500);
  if (!disciplina) return { ok: false, erro: "Informe a disciplina que vai ministrar." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  const criadas = [];
  const recusadas = [];
  let pedido = "";   // aulas pedidas juntas recebem o mesmo número de pedido

  try {
    const aba = aba_("Solicitacoes");
    const existentes = linhas_("Solicitacoes");

    itens.forEach(it => {
      const item = {
        modalidade: texto_(it.modalidade, 20),
        turma: texto_(it.turma, 80),
        data: texto_(it.data, 10),
        horario: texto_(it.horario, 20),
        tipo: texto_(it.tipo, 40),
        naGrade: texto_(it.naGrade, 120)
      };

      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(item.data) || !/\d{1,2}:\d{2}/.test(item.horario) || !item.turma) {
        recusadas.push({ ...item, motivo: "Horário inválido" });
        return;
      }

      if (dataJaPassou_(item.data)) {
        recusadas.push({ ...item, motivo: "Data já passou" });
        return;
      }

      // sábado complementa a carga horária de segunda a sexta: não se pede aula vaga
      const [dd, mm, aa] = item.data.split("/").map(Number);
      const diaSemana = new Date(aa, mm - 1, dd).getDay();
      if (diaSemana === 0 || diaSemana === 6) {
        recusadas.push({ ...item, motivo: "Aula vaga só pode ser pedida de segunda a sexta" });
        return;
      }

      const ocupado = existentes.find(r =>
        r["Data"] === item.data && r["Horário"] === item.horario && r["Turma"] === item.turma &&
        (r["Situação"] === SITUACAO.APROVADA || (r["Situação"] === SITUACAO.PENDENTE && String(r["SIAPE"]) === String(u.siape)))
      );
      if (ocupado) {
        recusadas.push({ ...item, motivo: ocupado["Situação"] === SITUACAO.APROVADA ? "Horário já concedido" : "Você já pediu este horário" });
        return;
      }

      const id = Utilities.formatDate(new Date(), "America/Porto_Velho", "yyMMddHHmmss") + "-" + Math.floor(Math.random() * 900 + 100);
      if (!pedido) pedido = id;
      aba.appendRow([
        // apóstrofo: grava data, horário e SIAPE como texto (a planilha não converte)
        id, new Date(), "'" + u.siape, u.nome, item.modalidade, item.turma, "'" + item.data, "'" + item.horario,
        item.tipo, item.naGrade, disciplina, observacao, SITUACAO.PENDENTE, "", "", "", "Sim", pedido
      ]);
      criadas.push({ id, ...item });
    });
  } finally {
    lock.releaseLock();
  }

  if (criadas.length) {
    registrarLog_(u.siape, u.nome, "SOLICITAÇÃO", criadas.map(c => `${c.id}: ${c.data} ${c.horario} ${c.turma}`).join("; "));
    notificarEquipe_(u, criadas, disciplina, observacao);
  }

  return { ok: true, criadas, recusadas };
}

function minhas_(p, u) {
  const todas = linhas_("Solicitacoes");
  const partes = partesDosPedidos_(todas);
  const lista = todas
    .filter(r => String(r["SIAPE"]) === String(u.siape))
    .map(r => paraCliente_(r, partes))
    .reverse()
    .slice(0, 200);
  const novas = lista.filter(s => s.situacao !== SITUACAO.PENDENTE && s.situacao !== SITUACAO.CANCELADA && !s.vista).length;
  return { ok: true, solicitacoes: lista, respostasNovas: novas };
}

function marcarVistas_(p, u) {
  const aba = aba_("Solicitacoes");
  const col = colunaDe_("Solicitacoes", "Professor viu");
  linhas_("Solicitacoes").forEach(r => {
    if (String(r["SIAPE"]) === String(u.siape) && r["Professor viu"] !== "Sim") {
      aba.getRange(r._linha, col).setValue("Sim");
    }
  });
  return { ok: true };
}

function cancelar_(p, u) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const r = linhas_("Solicitacoes").find(x => x["ID"] === String(p.id));
    if (!r || String(r["SIAPE"]) !== String(u.siape)) return { ok: false, erro: "Solicitação não encontrada." };
    if (r["Situação"] !== SITUACAO.PENDENTE) return { ok: false, erro: "Só é possível cancelar pedidos pendentes." };
    const aba = aba_("Solicitacoes");
    aba.getRange(r._linha, colunaDe_("Solicitacoes", "Situação")).setValue(SITUACAO.CANCELADA);
    aba.getRange(r._linha, colunaDe_("Solicitacoes", "Decidida em")).setValue(new Date());
  } finally {
    lock.releaseLock();
  }
  registrarLog_(u.siape, u.nome, "CANCELAMENTO", String(p.id));
  return { ok: true };
}

// Horários já concedidos ou pedidos (para marcar na lista do professor)
function ocupados_(p, u) {
  const lista = linhas_("Solicitacoes")
    .filter(r => r["Situação"] === SITUACAO.APROVADA || r["Situação"] === SITUACAO.PENDENTE)
    .map(r => ({
      chave: `${r["Data"]}|${r["Horário"]}|${r["Turma"]}`,
      situacao: r["Situação"],
      meu: String(r["SIAPE"]) === String(u.siape)
    }));
  return { ok: true, ocupados: lista };
}

// pedidos de aula vaga APROVADOS (para PRD/PGD: aula aprovada é aula regular)
function aprovadas_(p, u) {
  const lista = linhas_("Solicitacoes")
    .filter(r => r["Situação"] === SITUACAO.APROVADA)
    .map(r => ({ data: String(r["Data"]).replace(/^'/, ""), horario: r["Horário"], turma: r["Turma"], professor: r["Professor"] }));
  return { ok: true, aprovadas: lista };
}

/* =================== PLANILHAS PRIVADAS (item G) =================== */

// cadastro da planilha mestra: [{chave, ano, id, gid}] (guardado 60 s)
function mestra_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get("mestra");
  if (c) return JSON.parse(c);
  if (!PLANILHA_MESTRA_ID) throw new Error("PLANILHA_MESTRA_ID não configurado no Codigo.gs");
  const sh = SpreadsheetApp.openById(PLANILHA_MESTRA_ID).getSheets()[0];
  const lista = sh.getDataRange().getDisplayValues().slice(1)
    .filter(l => l[0] && /docs\.google\.com\/spreadsheets/.test(l[2] || "") && !/^N/i.test(String(l[3] || "SIM")))
    .map(l => ({
      chave: String(l[0]).trim().toUpperCase(),
      ano: String(l[1]).trim(),
      id: (String(l[2]).match(/\/d\/([a-zA-Z0-9-_]+)/) || [])[1],
      gid: (String(l[2]).match(/gid=(\d+)/) || [])[1] || "0"
    }));
  cache.put("mestra", JSON.stringify(lista), 60);
  return lista;
}

function paraCSV_(valores) {
  return valores.map(l => l.map(v => {
    const t = String(v == null ? "" : v);
    return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }).join(",")).join("\n");
}

// lê uma aba em CSV, reaproveitando por CACHE_PLANILHA_SEG (em pedaços de 90 mil caracteres)
function lerCSV_(id, gid) {
  const cache = CacheService.getScriptCache();
  const k = "csv:" + id + ":" + gid;
  const meta = cache.get(k);
  if (meta) {
    const n = Number(meta);
    const partes = cache.getAll(Array.from({ length: n }, (_, i) => k + ":" + i));
    const junto = Array.from({ length: n }, (_, i) => partes[k + ":" + i]);
    if (junto.every(x => x != null)) return junto.join("");
  }
  const ss = SpreadsheetApp.openById(id);
  const aba = ss.getSheets().find(sh => String(sh.getSheetId()) === String(gid));
  if (!aba) throw new Error("Aba não encontrada (gid " + gid + ")");
  const csv = paraCSV_(aba.getDataRange().getDisplayValues());
  const pedacos = {};
  const n = Math.max(1, Math.ceil(csv.length / 90000));
  for (let i = 0; i < n; i++) pedacos[k + ":" + i] = csv.slice(i * 90000, (i + 1) * 90000);
  try { cache.putAll(pedacos, CACHE_PLANILHA_SEG); cache.put(k, String(n), CACHE_PLANILHA_SEG); } catch (e) {}
  return csv;
}

function csv_(p) {
  try {
    const id = String(p.id || ""), gid = String(p.gid || "0");
    if (!/^[a-zA-Z0-9-_]{20,}$/.test(id)) return { ok: false, erro: "Planilha inválida." };
    const ehMestra = id === PLANILHA_MESTRA_ID;
    const item = ehMestra ? null : mestra_().find(x => x.id === id && String(x.gid) === gid);
    if (!ehMestra && !item) return { ok: false, erro: "Planilha não cadastrada na planilha mestra." };
    if (item && CHAVES_RESTRITAS.test(item.chave) && !usuarioDaSessao_(p.token)) {
      return { ok: false, restrito: true, erro: "Entre na área restrita para ver estes dados." };
    }
    return { ok: true, csv: lerCSV_(id, gid) };
  } catch (err) {
    const msg = String(err && err.message || err);
    if (/too many|Limite|limit|Service invoked/i.test(msg)) return { ok: false, ocupado: true, erro: "Servidor ocupado." };
    return { ok: false, erro: "Não foi possível ler a planilha." };
  }
}

// item J: "mudou alguma coisa?" — um número que muda quando qualquer
// planilha pública do ano muda (calculado no máximo a cada 25 s)
function versao_(p) {
  try {
    const cache = CacheService.getScriptCache();
    const c = cache.get("versao");
    if (c) return { ok: true, versao: c };
    const lista = mestra_();
    const anoMax = lista.reduce((m, x) => (x.ano > m ? x.ano : m), "");
    const conteudo = lista
      .filter(x => x.ano === anoMax && !CHAVES_RESTRITAS.test(x.chave))
      .map(x => { try { return x.chave + "=" + lerCSV_(x.id, x.gid); } catch (e) { return x.chave + "=?"; } })
      .join("|");
    const v = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, conteudo)
      .map(b => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
    cache.put("versao", v, 25);
    return { ok: true, versao: v };
  } catch (err) {
    return { ok: false, ocupado: true };
  }
}

/* ============== COBRANÇA DE REGULARIZAÇÃO (item C) ============== */

function semAcento_(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
}

// destinatários: professor (aba Acesso), coordenador do curso (aba Coordenadores) e DAPE (aba Notificar)
function destinatariosCobranca_(professor, turma) {
  const prof = linhas_("Acesso").find(r => semAcento_(r["Nome"]) === semAcento_(professor));
  const emailProf = prof && /@/.test(prof["E-mail"]) ? String(prof["E-mail"]).trim() : "";
  const t = semAcento_(turma);
  let coord = [];
  try {
    coord = linhas_("Coordenadores")
      .filter(r => r["Curso"] && t.indexOf(semAcento_(r["Curso"])) >= 0 && /@/.test(r["E-mail"]))
      .map(r => ({ nome: r["Nome"], email: String(r["E-mail"]).trim() }));
  } catch (e) {}
  const dape = linhas_("Notificar").map(r => String(r["E-mail"] || "").trim()).filter(e => /@/.test(e));
  return { emailProf, coord, dape };
}

function cobrar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só membros do DAPE podem enviar cobranças." };
  const professor = texto_(p.professor, 120), disciplina = texto_(p.disciplina, 120), turma = texto_(p.turma, 80);
  const assunto = texto_(p.assunto || `Regularização de aulas: ${disciplina} – ${turma}`, 160);
  const mensagem = String(p.mensagem || "").slice(0, 6000);
  if (!professor || !disciplina || !turma || !mensagem.trim()) return { ok: false, erro: "Faltam dados da cobrança." };

  const d = destinatariosCobranca_(professor, turma);
  const para = [d.emailProf].concat(d.coord.map(c => c.email)).filter(Boolean);
  if (!para.length && !d.dape.length) return { ok: false, erro: "Nenhum e-mail cadastrado para o professor, o coordenador ou o DAPE." };

  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">Regularização de aulas</h2>
      <div style="white-space:pre-wrap;line-height:1.5">${esc_(mensagem)}</div>
      <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Ver a carga horária no SAGA</a></p>
      <p style="font-size:12px;color:#555">Enviado por ${esc_(u.nome)} (DAPE) pelo SAGA.</p>
    </div>`;
  const cc = d.dape.concat(u.email && /@/.test(u.email) ? [u.email] : []).filter((v, i, a) => a.indexOf(v) === i);

  try {
    MailApp.sendEmail({
      to: (para.length ? para : d.dape).join(","),
      cc: para.length ? cc.join(",") : (u.email || ""),
      replyTo: u.email || "",
      subject: "[SAGA] " + assunto,
      htmlBody: html,
      name: "SAGA – DAPE"
    });
  } catch (err) {
    registrarLog_(u.siape, u.nome, "ERRO E-MAIL COBRANÇA", String(err));
    return { ok: false, erro: "O Google não enviou o e-mail (limite diário ou endereço inválido)." };
  }

  const todos = para.concat(cc);
  aba_("Cobrancas").appendRow([new Date(), u.nome, professor, disciplina, turma, texto_(p.debito, 40), todos.join(", "), texto_(mensagem, 2000)]);
  registrarLog_(u.siape, u.nome, "COBRANÇA", `${professor} | ${disciplina} | ${turma} | débito ${p.debito || "-"}`);

  const faltando = [];
  if (!d.emailProf) faltando.push("professor sem e-mail na aba Acesso");
  if (!d.coord.length) faltando.push("curso sem coordenador na aba Coordenadores");
  return { ok: true, enviados: todos, faltando };
}

function cobrancas_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  let lista = [];
  try {
    lista = linhas_("Cobrancas").map(r => ({
      quando: r["Data e hora"], por: r["Enviada por"], professor: r["Professor"],
      disciplina: r["Disciplina"], turma: r["Turma"], debito: r["Débito"]
    }));
  } catch (e) {}
  return { ok: true, cobrancas: lista.slice(-500) };
}

/* =============== PACOTES DE RELATÓRIOS (v21) =============== */

// robô do envio automático: entra como DAPE com o segredo das propriedades do script
function loginRobo_(p) {
  const cache = CacheService.getScriptCache();
  const falhas = Number(cache.get("robo:falhas") || 0);
  if (falhas >= MAX_TENTATIVAS) return { ok: false, erro: "Robô bloqueado temporariamente." };
  const segredo = PropertiesService.getScriptProperties().getProperty("ROBO_SEGREDO") || "";
  if (segredo.length < 24 || String(p.segredo || "") !== segredo) {
    cache.put("robo:falhas", String(falhas + 1), BLOQUEIO_MINUTOS * 60);
    registrarLog_("ROBO", "Envio automático", "LOGIN ROBÔ RECUSADO", "");
    return { ok: false, erro: "Segredo do robô inválido." };
  }
  const token = Utilities.getUuid() + Utilities.getUuid();
  const usuario = { siape: "ROBO", nome: "Envio automático do SAGA", perfil: "DAPE", email: "", trocarSenha: false };
  cache.put("sessao:" + token, JSON.stringify(usuario), 2 * 3600);
  registrarLog_("ROBO", usuario.nome, "LOGIN ROBÔ", "");
  return { ok: true, token, nome: usuario.nome, perfil: "DAPE" };
}

function coordenadores_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  let cursos = [];
  try {
    cursos = linhas_("Coordenadores").map(r => String(r["Curso"] || "").trim()).filter(Boolean);
  } catch (e) {}
  return { ok: true, cursos: cursos.filter((c, i, a) => a.indexOf(c) === i) };
}

function enviarPacote_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE envia pacotes." };
  const tipo = p.tipo === "coordenacao" ? "coordenacao" : "professor";
  const destino = texto_(p.destino, 120);
  const arquivos = (p.arquivos || []).slice(0, 80);
  if (!destino || !arquivos.length) return { ok: false, erro: "Pacote vazio." };

  let para = [], saudacao = "";
  if (tipo === "professor") {
    const prof = linhas_("Acesso").find(r => semAcento_(r["Nome"]) === semAcento_(destino));
    if (prof && /@/.test(prof["E-mail"])) para = [String(prof["E-mail"]).trim()];
    saudacao = `Prezado(a) professor(a) ${destino},`;
  } else {
    para = linhas_("Coordenadores").filter(r => semAcento_(r["Curso"]) === semAcento_(destino) && /@/.test(r["E-mail"]))
      .map(r => String(r["E-mail"]).trim());
    saudacao = `Prezada coordenação do curso ${destino},`;
  }
  if (!para.length) {
    registrarLog_(u.siape, u.nome, "PACOTE SEM E-MAIL", `${tipo}: ${destino}`);
    return { ok: false, semEmail: true, erro: "Sem e-mail cadastrado." };
  }

  const anexos = arquivos.map(a => Utilities.newBlob(Utilities.base64Decode(String(a.base64 || "")), "application/pdf", texto_(a.nome, 120)));
  const lista = (tipo === "professor" ? (p.disciplinas || []) : (p.turmas || [])).slice(0, 80).map(x => `<li>${esc_(x)}</li>`).join("");
  // v22: envio semanal e cumulativo (aulas até o domingo anterior)
  const ate = /^\d{2}\/\d{2}\/\d{4}$/.test(String(p.ate || "")) ? String(p.ate) :
    Utilities.formatDate(new Date(), (typeof Session !== "undefined" && Session.getScriptTimeZone) ? Session.getScriptTimeZone() : "America/Cuiaba", "dd/MM/yyyy");
  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">Relatórios da semana — aulas até ${esc_(ate)}</h2>
      <p>${esc_(saudacao)}</p>
      <p>Seguem em anexo os relatórios cumulativos do SAGA, do início do período letivo até ${esc_(ate)} (${anexos.length} arquivo${anexos.length > 1 ? "s" : ""}),
        ${tipo === "professor" ? "com cada disciplina sua e a sua carga horária oficial" : "com as turmas vigentes do curso e os débitos de carga horária"}:</p>
      <ul>${lista}</ul>
      <p>${tipo === "professor" ? "O horário do SAGA é o oficial: confira se as datas e quantidades lançadas no diário (SUAP) estão iguais às do relatório e, se houver débito, combine a reposição com a coordenação e o DAPE." : "Use os relatórios para acompanhar e cobrar a regularização das aulas."}</p>
      <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o SAGA</a></p>
      <p style="font-size:12px;color:#555">Envio semanal automático do SAGA (toda segunda-feira). Dúvidas: responda a este e-mail.</p>
    </div>`;
  try {
    MailApp.sendEmail({
      to: para.join(","), cc: COPIA_PACOTES, replyTo: COPIA_PACOTES,
      subject: `[SAGA] Relatórios da semana (até ${ate}) — ${destino}`,
      htmlBody: html, attachments: anexos, name: "SAGA – DAPE"
    });
  } catch (err) {
    registrarLog_(u.siape, u.nome, "ERRO E-MAIL PACOTE", `${destino}: ${err}`);
    return { ok: false, erro: "O Google não enviou o e-mail (limite diário, anexo grande ou endereço inválido)." };
  }
  registrarLog_(u.siape, u.nome, "PACOTE ENVIADO", `${tipo}: ${destino} | ${anexos.length} PDF | para ${para.join(", ")}`);
  return { ok: true, para };
}

function resumoPacote_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const r = p.resumo || {};
  const li = a => (a || []).slice(0, 300).map(x => `<li>${esc_(x)}</li>`).join("") || "<li>—</li>";
  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">Resumo do envio semanal dos relatórios</h2>
      <p>Aulas até: ${esc_(r.ate || "—")}<br>Início: ${esc_(r.inicio)}<br>Fim: ${esc_(r.fim)}</p>
      <p><strong>${(r.professores || []).length}</strong> professores e <strong>${(r.coordenacoes || []).length}</strong> coordenações receberam o pacote.</p>
      <h3>Etapas atingidas na semana</h3><ul>${li(r.etapasSemana)}</ul>
      <h3>Disciplinas atrasadas na etapa</h3><ul>${li(r.etapasAtrasadas)}</ul>
      <h3>Balanço do calendário (dias da semana)</h3><ul>${li(r.calendario)}</ul>
      <h3>Aulas em conflito com eventos que não contam</h3><ul>${li(r.conflitosEventos)}</ul>
      <h3>Sem e-mail cadastrado</h3><ul>${li(r.semEmail)}</ul>
      <h3>Erros</h3><ul>${li(r.erros)}</ul>
    </div>`;
  try {
    MailApp.sendEmail({ to: COPIA_PACOTES, subject: `[SAGA] Resumo do envio semanal de relatórios (até ${r.ate || "—"})`, htmlBody: html, name: "SAGA" });
  } catch (e) {}
  registrarLog_(u.siape, u.nome, "PACOTES — RESUMO",
    `${(r.professores || []).length} professores, ${(r.coordenacoes || []).length} coordenações, ${(r.semEmail || []).length} sem e-mail, ${(r.erros || []).length} erros`);
  return { ok: true };
}

/* ======================== PAINEL DO DAPE ======================== */

function listar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Acesso permitido apenas ao DAPE." };
  const filtro = String(p.filtro || "pendentes");
  const todas = linhas_("Solicitacoes");
  const partes = partesDosPedidos_(todas);
  let lista = todas.map(r => paraCliente_(r, partes));
  if (filtro === "pendentes") lista = lista.filter(s => s.situacao === SITUACAO.PENDENTE);
  lista.reverse();
  return { ok: true, solicitacoes: lista.slice(0, 500) };
}

function decidir_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Acesso permitido apenas ao DAPE." };
  const decisao = p.decisao === "Aprovada" ? SITUACAO.APROVADA : (p.decisao === "Recusada" ? SITUACAO.RECUSADA : "");
  if (!decisao) return { ok: false, erro: "Decisão inválida." };
  const resposta = texto_(p.resposta, 500);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  let alvo, afetadas = [];
  try {
    const aba = aba_("Solicitacoes");
    const todas = linhas_("Solicitacoes");
    alvo = todas.find(x => x["ID"] === String(p.id));
    if (!alvo) return { ok: false, erro: "Solicitação não encontrada." };
    if (alvo["Situação"] !== SITUACAO.PENDENTE) {
      return { ok: false, erro: `Esta solicitação já está "${alvo["Situação"]}" (${alvo["Decidida por"] || "sem responsável"}).` };
    }

    const marcar = (r, situacao, texto) => {
      aba.getRange(r._linha, colunaDe_("Solicitacoes", "Situação")).setValue(situacao);
      aba.getRange(r._linha, colunaDe_("Solicitacoes", "Decidida por")).setValue(u.nome);
      aba.getRange(r._linha, colunaDe_("Solicitacoes", "Decidida em")).setValue(new Date());
      aba.getRange(r._linha, colunaDe_("Solicitacoes", "Resposta do DAPE")).setValue(texto);
      aba.getRange(r._linha, colunaDe_("Solicitacoes", "Professor viu")).setValue("Não");
    };

    marcar(alvo, decisao, resposta);

    // aprovado: outros pedidos pendentes do mesmo horário/turma são recusados
    if (decisao === SITUACAO.APROVADA) {
      todas.filter(r =>
        r["ID"] !== alvo["ID"] && r["Situação"] === SITUACAO.PENDENTE &&
        r["Data"] === alvo["Data"] && r["Horário"] === alvo["Horário"] && r["Turma"] === alvo["Turma"]
      ).forEach(r => {
        marcar(r, SITUACAO.RECUSADA, "Horário concedido a outro professor.");
        afetadas.push(r);
      });
    }
  } finally {
    lock.releaseLock();
  }

  registrarLog_(u.siape, u.nome, "DECISÃO " + decisao.toUpperCase(),
    `${alvo["ID"]} (${alvo["Professor"]}: ${alvo["Data"]} ${alvo["Horário"]} ${alvo["Turma"]})` +
    (afetadas.length ? ` | recusadas automaticamente: ${afetadas.map(a => a["ID"]).join(", ")}` : ""));

  avisarProfessor_(alvo, decisao, resposta, u.nome);
  afetadas.forEach(r => avisarProfessor_(r, SITUACAO.RECUSADA, "Horário concedido a outro professor.", u.nome));

  return { ok: true, recusadasAutomaticamente: afetadas.length };
}

function ehDape_(u) {
  return String(u.perfil || "").toUpperCase() === "DAPE";
}

/* ============================ E-MAILS ============================ */

function notificarEquipe_(u, criadas, disciplina, observacao) {
  const destinos = linhas_("Notificar").map(r => String(r["E-mail"] || "").trim()).filter(e => /@/.test(e));
  if (!destinos.length) return;

  const linhasTabela = criadas.map(c => `
      <tr>
        <td style="padding:6px 10px;border:1px solid #ccc">${esc_(c.data)}</td>
        <td style="padding:6px 10px;border:1px solid #ccc">${esc_(c.horario)}</td>
        <td style="padding:6px 10px;border:1px solid #ccc">${esc_(c.turma)} (${esc_(c.modalidade)})</td>
        <td style="padding:6px 10px;border:1px solid #ccc">${esc_(c.tipo)}${c.naGrade ? " — " + esc_(c.naGrade) : ""}</td>
      </tr>`).join("");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">Nova solicitação de aula vaga</h2>
      <p><strong>${esc_(u.nome)}</strong> (SIAPE ${esc_(u.siape)}) pediu ${criadas.length === 1 ? "o horário abaixo" : criadas.length + " horários"} para ministrar <strong>${esc_(disciplina)}</strong>.</p>
      <table style="border-collapse:collapse;font-size:14px">
        <tr style="background:#1f7a3a;color:#fff">
          <th style="padding:6px 10px;text-align:left">Data</th><th style="padding:6px 10px;text-align:left">Horário</th>
          <th style="padding:6px 10px;text-align:left">Turma</th><th style="padding:6px 10px;text-align:left">Na grade</th>
        </tr>${linhasTabela}
      </table>
      ${observacao ? `<p><strong>Observação:</strong> ${esc_(observacao)}</p>` : ""}
      <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o sistema para aprovar ou recusar</a></p>
      <p style="font-size:12px;color:#555">Entre na área restrita com seu SIAPE e abra "Solicitações". Mensagem automática do SAGA · IFRO Campus Cacoal.</p>
    </div>`;

  try {
    MailApp.sendEmail({
      to: destinos.join(","),
      subject: `[SAGA] Solicitação de aula vaga: ${u.nome} (${criadas.map(c => c.data).filter((v, i, a) => a.indexOf(v) === i).join(", ")})`,
      htmlBody: html,
      name: "SAGA IFRO Cacoal"
    });
  } catch (err) {
    registrarLog_(u.siape, u.nome, "ERRO E-MAIL", String(err));
  }
}

function avisarProfessor_(r, decisao, resposta, quem) {
  const reg = buscarUsuario_(String(r["SIAPE"]));
  if (!reg || !/@/.test(reg.email || "")) return;   // sem e-mail cadastrado: vê só no sistema

  const cor = decisao === SITUACAO.APROVADA ? "#1f7a3a" : "#b42318";
  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:${cor};margin:0 0 8px">Solicitação ${decisao.toLowerCase()}</h2>
      <p>Olá, ${esc_(reg.nome)}. Seu pedido de aula vaga foi <strong>${decisao.toLowerCase()}</strong> por ${esc_(quem)}.</p>
      <p><strong>${esc_(r["Data"])}</strong> · ${esc_(r["Horário"])} · ${esc_(r["Turma"])}<br>Disciplina: ${esc_(r["Disciplina"])}</p>
      ${resposta ? `<p><strong>Resposta do DAPE:</strong> ${esc_(resposta)}</p>` : ""}
      <p><a href="${SITE_URL}">Ver no sistema</a></p>
    </div>`;
  try {
    MailApp.sendEmail({
      to: reg.email,
      subject: `[SAGA] Sua solicitação de ${r["Data"]} foi ${decisao.toLowerCase()}`,
      htmlBody: html,
      name: "SAGA IFRO Cacoal"
    });
  } catch (err) {
    registrarLog_(reg.siape, reg.nome, "ERRO E-MAIL", String(err));
  }
}

/* ================= TROCAS DE AULA ENTRE PROFESSORES (v23) =================
   TROCA        na MESMA TURMA, as duas aulas trocam de horário: cada professor
                dá a própria disciplina no horário do outro
   SUBSTITUICAO o colega dá a aula no horário do solicitante (a disciplina que
                ele vai ministrar é escolhida no pedido) → o solicitante fica
                devendo 1 aula ao colega
   DEVOLUCAO    quem tem aula a receber pede: o colega (que deve) dá a aula no
                horário do solicitante; quita uma substituição anterior
   O aceite do colega basta. Depois do aceite, o DAPE é comunicado e altera a
   planilha de horário; no painel, marca a troca como "lançada".
   Motivos de saúde e pessoais: a descrição só aparece ao DAPE (LGPD). */

const TROCA_SIT = { AGUARDANDO: "Aguardando aceite", ACEITA: "Aceita", RECUSADA: "Recusada", CANCELADA: "Cancelada", VENCIDA: "Vencida" };
const TROCA_TIPOS = { TROCA: "Troca", SUBSTITUICAO: "Substituição", DEVOLUCAO: "Devolução" };
const TROCA_MOTIVOS = ["Saúde", "Capacitação", "Viagem institucional", "Compromisso institucional", "Compromisso pessoal", "Outro"];
const TROCA_RESERVADOS = ["Saúde", "Compromisso pessoal"];

function trocaColegas_(p, u) {
  const nomes = linhas_("Acesso")
    .filter(r => r["Nome"] && limparSiape_(r["SIAPE"]) !== String(u.siape))
    .map(r => String(r["Nome"]).trim());
  return { ok: true, colegas: nomes.filter((n, i, a) => a.indexOf(n) === i).sort((a, b) => a.localeCompare(b, "pt-BR")),
           motivos: TROCA_MOTIVOS, reservados: TROCA_RESERVADOS };
}

function trocaAula_(a) {
  a = a || {};
  return { data: texto_(a.data, 10), horario: texto_(a.horario, 20), turma: texto_(a.turma, 80), disciplina: texto_(a.disciplina, 120) };
}
function trocaAulaValida_(a) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(a.data) && /\d{1,2}:\d{2}/.test(a.horario) && !!a.turma;
}

// quantas aulas "devedor" ainda deve a "credor" (substituições aceitas − devoluções aceitas ou pendentes)
function trocaSaldo_(todas, devedorSiape, credorSiape) {
  let n = 0;
  todas.forEach(r => {
    const sol = limparSiape_(r["SIAPE solicitante"]), col = limparSiape_(r["SIAPE colega"]);
    if (r["Tipo"] === TROCA_TIPOS.SUBSTITUICAO && r["Situação"] === TROCA_SIT.ACEITA && sol === devedorSiape && col === credorSiape) n++;
    if (r["Tipo"] === TROCA_TIPOS.DEVOLUCAO && (r["Situação"] === TROCA_SIT.ACEITA || r["Situação"] === TROCA_SIT.AGUARDANDO) &&
        sol === credorSiape && col === devedorSiape) n--;
  });
  return n;
}

function trocaCriar_(p, u) {
  const tipo = TROCA_TIPOS[String(p.tipo || "").toUpperCase()];
  if (!tipo) return { ok: false, erro: "Escolha o tipo: troca, substituição ou devolução." };
  const colegaNome = texto_(p.colega, 120);
  const colega = linhas_("Acesso").find(r => semAcento_(r["Nome"]) === semAcento_(colegaNome));
  if (!colega) return { ok: false, erro: "Este colega ainda não tem acesso à área restrita. Peça ao DAPE para cadastrá-lo." };
  const colegaSiape = limparSiape_(colega["SIAPE"]);
  if (colegaSiape === String(u.siape)) return { ok: false, erro: "Escolha outro professor." };

  const minha = trocaAula_(p.aula);
  if (!trocaAulaValida_(minha)) return { ok: false, erro: "Escolha a sua aula." };
  if (dataJaPassou_(minha.data)) return { ok: false, erro: "A data da aula já passou." };
  let dele = trocaAula_({});
  if (tipo === TROCA_TIPOS.TROCA) {
    dele = trocaAula_(p.aulaColega);
    if (!trocaAulaValida_(dele)) return { ok: false, erro: "Escolha a aula do colega." };
    if (dataJaPassou_(dele.data)) return { ok: false, erro: "A data da aula do colega já passou." };
    if (semAcento_(dele.turma) !== semAcento_(minha.turma)) return { ok: false, erro: "A troca é entre aulas da mesma turma." };
    if (dele.data === minha.data && dele.horario === minha.horario) return { ok: false, erro: "Escolha aulas em horários diferentes." };
  } else {
    // substituição e devolução: disciplina que o colega vai ministrar no horário
    dele.disciplina = texto_(p.disciplinaColega, 120) || minha.disciplina;
  }
  const motivo = TROCA_MOTIVOS.indexOf(String(p.motivo)) >= 0 ? String(p.motivo) : "";
  if (!motivo) return { ok: false, erro: "Escolha o motivo." };
  const descricao = texto_(p.descricao, 500);
  if (motivo === "Outro" && !descricao) return { ok: false, erro: "Descreva o motivo." };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let id;
  try {
    const todas = linhas_("Trocas");
    const ativa = r => r["Situação"] === TROCA_SIT.AGUARDANDO || r["Situação"] === TROCA_SIT.ACEITA;
    const mesmaAula = (r, a) => a.data && ((r["Data"] === a.data && r["Horário"] === a.horario && r["Turma"] === a.turma) ||
      (r["Data (colega)"] === a.data && r["Horário (colega)"] === a.horario && r["Turma (colega)"] === a.turma));
    if (todas.some(r => ativa(r) && (mesmaAula(r, minha) || mesmaAula(r, dele)))) {
      return { ok: false, erro: "Esta aula já está em outro pedido de troca em andamento." };
    }
    let referencia = "";
    if (tipo === TROCA_TIPOS.DEVOLUCAO) {
      if (trocaSaldo_(todas, colegaSiape, String(u.siape)) <= 0) {
        return { ok: false, erro: `${colega["Nome"]} não tem aula a devolver para você.` };
      }
      const sub = todas.filter(r => r["Tipo"] === TROCA_TIPOS.SUBSTITUICAO && r["Situação"] === TROCA_SIT.ACEITA &&
        limparSiape_(r["SIAPE solicitante"]) === colegaSiape && limparSiape_(r["SIAPE colega"]) === String(u.siape));
      referencia = sub.length ? sub[0]["ID"] : "";
    }
    id = "T" + Utilities.formatDate(new Date(), "America/Porto_Velho", "yyMMddHHmmss") + "-" + Math.floor(Math.random() * 900 + 100);
    aba_("Trocas").appendRow([
      id, new Date(), tipo, u.nome, "'" + u.siape, colega["Nome"], "'" + colegaSiape,
      "'" + minha.data, "'" + minha.horario, minha.turma, minha.disciplina,
      dele.data ? "'" + dele.data : "", dele.horario ? "'" + dele.horario : "", dele.turma, dele.disciplina,
      motivo, descricao, TROCA_SIT.AGUARDANDO, "", "", "Não", "", "", referencia
    ]);
  } finally {
    lock.releaseLock();
  }
  registrarLog_(u.siape, u.nome, "TROCA PEDIDA", `${id}: ${tipo} com ${colega["Nome"]} | ${minha.data} ${minha.horario} ${minha.turma}`);
  trocaEmailColega_(id);
  return { ok: true, id };
}

function trocaParaCliente_(r, u) {
  const souColega = limparSiape_(r["SIAPE colega"]) === String(u.siape);
  const reservado = TROCA_RESERVADOS.indexOf(r["Motivo"]) >= 0;
  return {
    id: r["ID"], criadaEm: r["Criada em"], tipo: r["Tipo"],
    solicitante: r["Solicitante"], colega: r["Colega"],
    souSolicitante: limparSiape_(r["SIAPE solicitante"]) === String(u.siape), souColega,
    aula: { data: r["Data"], horario: r["Horário"], turma: r["Turma"], disciplina: r["Disciplina"] },
    aulaColega: r["Data (colega)"] ? { data: r["Data (colega)"], horario: r["Horário (colega)"], turma: r["Turma (colega)"], disciplina: r["Disciplina (colega)"] } : null,
    disciplinaColega: r["Disciplina (colega)"],
    mudancas: trocaMudancas_(r),
    motivo: r["Motivo"],
    descricao: (souColega && reservado && !ehDape_(u)) ? "" : r["Descrição"],
    reservado: reservado && souColega && !ehDape_(u),
    situacao: r["Situação"], respondidaEm: r["Respondida em"], resposta: r["Resposta do colega"],
    lancada: r["Lançada"] === "Sim", lancadaPor: r["Lançada por"], lancadaEm: r["Lançada em"], referencia: r["Referência"]
  };
}

// pedidos que ficaram sem aceite até a data da aula vencem sozinhos
function trocaVencer_() {
  const aba = aba_("Trocas");
  const col = colunaDe_("Trocas", "Situação");
  linhas_("Trocas").forEach(r => {
    if (r["Situação"] !== TROCA_SIT.AGUARDANDO) return;
    const datas = [r["Data"], r["Data (colega)"]].filter(Boolean);
    if (datas.some(d => dataJaPassou_(d))) aba.getRange(r._linha, col).setValue(TROCA_SIT.VENCIDA);
  });
}

function trocaListar_(p, u) {
  try { trocaVencer_(); } catch (e) {}
  const todas = linhas_("Trocas");
  const eu = String(u.siape);
  const minhas = todas.filter(r => limparSiape_(r["SIAPE solicitante"]) === eu || limparSiape_(r["SIAPE colega"]) === eu)
    .map(r => trocaParaCliente_(r, u)).reverse();
  // saldo de substituições com cada colega
  const pares = {};
  todas.forEach(r => {
    if (r["Tipo"] !== TROCA_TIPOS.SUBSTITUICAO || r["Situação"] !== TROCA_SIT.ACEITA) return;
    const a = limparSiape_(r["SIAPE solicitante"]), b = limparSiape_(r["SIAPE colega"]);
    if (a === eu) pares[b] = { nome: r["Colega"], siape: b };
    if (b === eu) pares[a] = { nome: r["Solicitante"], siape: a };
  });
  const saldos = Object.keys(pares).map(k => ({
    colega: pares[k].nome,
    devo: Math.max(0, trocaSaldo_(todas, eu, k)),
    aReceber: Math.max(0, trocaSaldo_(todas, k, eu))
  })).filter(x => x.devo || x.aReceber);
  const resp = { ok: true, minhas, saldos };
  if (ehDape_(u)) resp.todas = todas.map(r => trocaParaCliente_(r, u)).reverse().slice(0, 500);
  return resp;
}

function trocaResponder_(p, u) {
  const aceitar = p.aceitar === true;
  const resposta = texto_(p.resposta, 300);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let r;
  try {
    r = linhas_("Trocas").find(x => x["ID"] === String(p.id));
    if (!r) return { ok: false, erro: "Pedido não encontrado." };
    if (limparSiape_(r["SIAPE colega"]) !== String(u.siape)) return { ok: false, erro: "Só o colega convidado responde a este pedido." };
    if (r["Situação"] !== TROCA_SIT.AGUARDANDO) return { ok: false, erro: `Este pedido está "${r["Situação"]}".` };
    if ([r["Data"], r["Data (colega)"]].filter(Boolean).some(d => dataJaPassou_(d))) return { ok: false, erro: "A data da aula já passou." };
    const aba = aba_("Trocas");
    aba.getRange(r._linha, colunaDe_("Trocas", "Situação")).setValue(aceitar ? TROCA_SIT.ACEITA : TROCA_SIT.RECUSADA);
    aba.getRange(r._linha, colunaDe_("Trocas", "Respondida em")).setValue(new Date());
    aba.getRange(r._linha, colunaDe_("Trocas", "Resposta do colega")).setValue(resposta);
  } finally {
    lock.releaseLock();
  }
  registrarLog_(u.siape, u.nome, aceitar ? "TROCA ACEITA" : "TROCA RECUSADA", `${r["ID"]}: ${r["Tipo"]} de ${r["Solicitante"]}`);
  trocaEmailResposta_(r["ID"], aceitar, resposta);
  return { ok: true };
}

function trocaCancelar_(p, u) {
  const r = linhas_("Trocas").find(x => x["ID"] === String(p.id));
  if (!r) return { ok: false, erro: "Pedido não encontrado." };
  if (limparSiape_(r["SIAPE solicitante"]) !== String(u.siape)) return { ok: false, erro: "Só quem pediu pode cancelar." };
  if (r["Situação"] !== TROCA_SIT.AGUARDANDO) return { ok: false, erro: "Só dá para cancelar enquanto o colega não respondeu." };
  aba_("Trocas").getRange(r._linha, colunaDe_("Trocas", "Situação")).setValue(TROCA_SIT.CANCELADA);
  registrarLog_(u.siape, u.nome, "TROCA CANCELADA", r["ID"]);
  return { ok: true };
}

function trocaLancar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE marca a troca como lançada." };
  const r = linhas_("Trocas").find(x => x["ID"] === String(p.id));
  if (!r) return { ok: false, erro: "Pedido não encontrado." };
  if (r["Situação"] !== TROCA_SIT.ACEITA) return { ok: false, erro: "Só trocas aceitas são lançadas no horário." };
  const aba = aba_("Trocas");
  const desfazer = p.desfazer === true;
  aba.getRange(r._linha, colunaDe_("Trocas", "Lançada")).setValue(desfazer ? "Não" : "Sim");
  aba.getRange(r._linha, colunaDe_("Trocas", "Lançada por")).setValue(desfazer ? "" : u.nome);
  aba.getRange(r._linha, colunaDe_("Trocas", "Lançada em")).setValue(desfazer ? "" : new Date());
  registrarLog_(u.siape, u.nome, desfazer ? "TROCA NÃO LANÇADA" : "TROCA LANÇADA NO HORÁRIO", r["ID"]);
  return { ok: true };
}

/* ---- e-mails das trocas ---- */
// o que muda no horário: [{data, horario, turma, antes, depois}]
function trocaMudancas_(r) {
  const sol = r["Solicitante"], col = r["Colega"];
  const discCol = r["Disciplina (colega)"] || r["Disciplina"];
  const lista = [{ data: r["Data"], horario: r["Horário"], turma: r["Turma"],
    antes: `${r["Disciplina"]} - ${sol}`, depois: `${discCol} - ${col}` }];
  if (r["Data (colega)"]) {
    lista.push({ data: r["Data (colega)"], horario: r["Horário (colega)"], turma: r["Turma (colega)"],
      antes: `${r["Disciplina (colega)"]} - ${col}`, depois: `${r["Disciplina"]} - ${sol}` });
  }
  return lista;
}

function trocaLinhasHTML_(r) {
  const cel = "padding:6px 10px;border:1px solid #ccc";
  const corpo = trocaMudancas_(r).map(m => `<tr><td style="${cel}">${esc_(m.data)}</td><td style="${cel}">${esc_(m.horario)}</td><td style="${cel}">${esc_(m.turma)}</td>
      <td style="${cel}">${esc_(m.antes)}</td><td style="${cel}"><strong>${esc_(m.depois)}</strong></td></tr>`).join("");
  return `<table style="border-collapse:collapse;font-size:14px"><tr style="background:#1f7a3a;color:#fff">
      <th style="padding:6px 10px;text-align:left">Data</th><th style="padding:6px 10px;text-align:left">Horário</th><th style="padding:6px 10px;text-align:left">Turma</th>
      <th style="padding:6px 10px;text-align:left">Hoje no horário</th><th style="padding:6px 10px;text-align:left">Passa a ser</th></tr>${corpo}</table>`;
}

function trocaEmailUsuario_(siape) {
  const reg = buscarUsuario_(siape);
  return reg && /@/.test(reg.email || "") ? reg.email : "";
}

function trocaEnviar_(para, assunto, html, r) {
  if (!para) return;
  try { MailApp.sendEmail({ to: para, subject: assunto, htmlBody: html, name: "SAGA IFRO Cacoal" }); }
  catch (err) { registrarLog_("", "", "ERRO E-MAIL TROCA", `${r["ID"]}: ${err}`); }
}

function trocaEmailColega_(id) {
  const r = linhas_("Trocas").find(x => x["ID"] === id);
  if (!r) return;
  const reservado = TROCA_RESERVADOS.indexOf(r["Motivo"]) >= 0;
  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">Pedido de ${esc_(r["Tipo"]).toLowerCase()} de aula</h2>
      <p><strong>${esc_(r["Solicitante"])}</strong> pediu uma ${esc_(r["Tipo"]).toLowerCase()} de aula com você:</p>
      ${trocaLinhasHTML_(r)}
      <p><strong>Motivo:</strong> ${esc_(r["Motivo"])}${!reservado && r["Descrição"] ? " — " + esc_(r["Descrição"]) : ""}</p>
      <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o SAGA para aceitar ou recusar</a></p>
      <p style="font-size:12px;color:#555">Entre na área restrita e abra "Solicitações" → "Trocas de aula".</p>
    </div>`;
  trocaEnviar_(trocaEmailUsuario_(r["SIAPE colega"]), `[SAGA] ${r["Solicitante"]} pediu uma ${String(r["Tipo"]).toLowerCase()} de aula (${r["Data"]})`, html, r);
}

function trocaEmailResposta_(id, aceitar, resposta) {
  const r = linhas_("Trocas").find(x => x["ID"] === id);
  if (!r) return;
  const cor = aceitar ? "#1f7a3a" : "#b42318";
  const html = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px">
      <h2 style="color:${cor};margin:0 0 8px">${esc_(r["Tipo"])} ${aceitar ? "aceita" : "recusada"}</h2>
      <p>${esc_(r["Colega"])} ${aceitar ? "aceitou" : "recusou"} o seu pedido.</p>
      ${trocaLinhasHTML_(r)}
      ${resposta ? `<p><strong>Mensagem:</strong> ${esc_(resposta)}</p>` : ""}
      ${aceitar ? "<p>O DAPE foi comunicado e vai alterar o horário.</p>" : ""}
      <p><a href="${SITE_URL}">Ver no sistema</a></p>
    </div>`;
  trocaEnviar_(trocaEmailUsuario_(r["SIAPE solicitante"]), `[SAGA] ${r["Tipo"]} de aula ${aceitar ? "aceita" : "recusada"} por ${r["Colega"]}`, html, r);
  if (!aceitar) return;

  // comunicação ao DAPE: o que mudar na planilha
  const destinos = linhas_("Notificar").map(x => String(x["E-mail"] || "").trim()).filter(e => /@/.test(e));
  const htmlDape = `
    <div style="font-family:Arial,sans-serif;color:#172b22;max-width:680px">
      <h2 style="color:#1f7a3a;margin:0 0 8px">${esc_(r["Tipo"])} de aula combinada — alterar o horário</h2>
      <p><strong>${esc_(r["Solicitante"])}</strong> e <strong>${esc_(r["Colega"])}</strong> combinaram a ${esc_(r["Tipo"]).toLowerCase()} abaixo (pedido ${esc_(r["ID"])}).</p>
      ${trocaLinhasHTML_(r)}
      <p><strong>Motivo:</strong> ${esc_(r["Motivo"])}${r["Descrição"] ? " — " + esc_(r["Descrição"]) : ""}</p>
      ${r["Tipo"] === TROCA_TIPOS.SUBSTITUICAO ? `<p>${esc_(r["Solicitante"])} fica devendo 1 aula a ${esc_(r["Colega"])}.</p>` : ""}
      ${r["Tipo"] === TROCA_TIPOS.DEVOLUCAO ? `<p>Devolução de aula: quita uma substituição anterior entre os dois.</p>` : ""}
      <p>Depois de alterar a planilha de horário, marque a troca como <strong>lançada</strong> no painel do DAPE.</p>
      <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o painel do DAPE</a></p>
    </div>`;
  if (destinos.length) trocaEnviar_(destinos.join(","), `[SAGA] ${r["Tipo"]} de aula para lançar: ${r["Solicitante"]} ↔ ${r["Colega"]} (${r["Data"]})`, htmlDape, r);
}

/* ========================= PLANILHA ========================= */

// Execute UMA VEZ pelo editor (botão "Executar") para criar as abas.
function configurarPlanilha() {
  const ss = planilha_();
  Object.keys(ABAS).forEach(nome => {
    let aba = ss.getSheetByName(nome);
    if (!aba) aba = ss.insertSheet(nome);
    if (aba.getLastRow() === 0) {
      aba.getRange(1, 1, 1, ABAS[nome].length).setValues([ABAS[nome]]).setFontWeight("bold");
      aba.setFrozenRows(1);
    }
  });

  const notificar = ss.getSheetByName("Notificar");
  if (notificar.getLastRow() === 1) {
    notificar.getRange(2, 1, NOTIFICAR_PADRAO.length, 2).setValues(NOTIFICAR_PADRAO);
  }

  // colunas cifradas: só o sistema escreve
  const acesso = ss.getSheetByName("Acesso");
  acesso.getRange(1, colunaDe_("Acesso", "Senha cifrada"), 1, 2).setNote("Preenchido pelo sistema. Não editar.");
  acesso.getRange(1, colunaDe_("Acesso", "Senha inicial")).setNote(
    "DAPE: escreva aqui a senha inicial do professor. No primeiro acesso ele será obrigado a trocar e este campo será apagado. " +
    "Para redefinir uma senha esquecida, basta escrever uma nova senha inicial.");
  acesso.getRange(1, colunaDe_("Acesso", "Perfil")).setNote("PROFESSOR ou DAPE (DAPE aprova/recusa solicitações).");
  acesso.getRange(2, 2, acesso.getMaxRows() - 1, 1).setNumberFormat("@"); // SIAPE como texto

  const sem = ss.getSheetByName("Sheet1") || ss.getSheetByName("Página1");
  if (sem && sem.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sem);
}

// Teste do envio de e-mail (executar pelo editor; autoriza o Gmail)
function testarEmail() {
  const destinos = linhas_("Notificar").map(r => r["E-mail"]).filter(Boolean);
  MailApp.sendEmail(destinos[0], "[SAGA] Teste de e-mail", "Se você recebeu esta mensagem, o envio do SAGA está funcionando.");
}

function planilha_() {
  return ID_PLANILHA ? SpreadsheetApp.openById(ID_PLANILHA) : SpreadsheetApp.getActiveSpreadsheet();
}

function aba_(nome) {
  const aba = planilha_().getSheetByName(nome);
  if (!aba) throw new Error(`Aba "${nome}" não encontrada. Execute configurarPlanilha().`);
  return aba;
}

function colunaDe_(nomeAba, titulo) {
  const cab = aba_(nomeAba).getRange(1, 1, 1, aba_(nomeAba).getLastColumn()).getValues()[0].map(String);
  const i = cab.indexOf(titulo);
  if (i < 0) throw new Error(`Coluna "${titulo}" não encontrada na aba ${nomeAba}.`);
  return i + 1;
}

// Lê a aba como lista de objetos { Título: valor, _linha: n }
function linhas_(nomeAba) {
  const aba = aba_(nomeAba);
  const valores = aba.getDataRange().getDisplayValues();
  if (valores.length < 2) return [];
  const cab = valores[0];
  return valores.slice(1).map((linha, i) => {
    const o = { _linha: i + 2 };
    cab.forEach((t, c) => { o[t] = String(linha[c] == null ? "" : linha[c]).trim(); });
    return o;
  }).filter(o => Object.keys(o).some(k => k !== "_linha" && o[k] !== ""));
}

function buscarUsuario_(siape) {
  const alvo = limparSiape_(siape);
  const aba = aba_("Acesso");
  const r = linhas_("Acesso").find(x => limparSiape_(x["SIAPE"]) === alvo);
  if (!r) return null;
  return {
    aba,
    linha: r._linha,
    nome: r["Nome"],
    siape: limparSiape_(r["SIAPE"]),
    email: r["E-mail"],
    perfil: (r["Perfil"] || "PROFESSOR").toUpperCase() === "DAPE" ? "DAPE" : "PROFESSOR",
    senhaInicial: r["Senha inicial"],
    senhaCifrada: r["Senha cifrada"],
    sal: r["Sal"]
  };
}

// posição de cada aula dentro do seu pedido ("aula 2 de 3")
function partesDosPedidos_(linhas) {
  const grupos = {};
  linhas.forEach(r => {
    const g = r["Pedido"] || r["ID"];
    (grupos[g] = grupos[g] || []).push(r);
  });
  const partes = {};
  Object.keys(grupos).forEach(g => {
    const lista = grupos[g].sort((a, b) => String(a["Horário"]).localeCompare(String(b["Horário"])));
    lista.forEach((r, i) => { partes[r["ID"]] = { pedido: g, parte: i + 1, total: lista.length }; });
  });
  return partes;
}

function paraCliente_(r, partes) {
  const pt = (partes && partes[r["ID"]]) || { pedido: r["Pedido"] || r["ID"], parte: 1, total: 1 };
  return {
    pedido: pt.pedido,
    parte: pt.parte,
    totalPedido: pt.total,
    id: r["ID"],
    criadaEm: r["Criada em"],
    siape: r["SIAPE"],
    professor: r["Professor"],
    modalidade: r["Modalidade"],
    turma: r["Turma"],
    data: r["Data"],
    horario: r["Horário"],
    tipo: r["Tipo"],
    naGrade: r["Na grade"],
    disciplina: r["Disciplina"],
    observacao: r["Observação"],
    situacao: r["Situação"],
    decididaPor: r["Decidida por"],
    decididaEm: r["Decidida em"],
    resposta: r["Resposta do DAPE"],
    vista: r["Professor viu"] === "Sim"
  };
}

function registrarLog_(siape, nome, acao, detalhes) {
  try {
    aba_("Log").appendRow([new Date(), String(siape || ""), nome || "", acao, String(detalhes || "").slice(0, 2000)]);
  } catch (err) {}
}

/* ========================== UTILIDADES ========================== */

function limparSiape_(v) {
  return String(v == null ? "" : v).replace(/\D/g, "").replace(/^0+/, "");
}

// texto seguro para a planilha (evita fórmulas injetadas) e com tamanho máximo
function texto_(v, max) {
  let t = String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max || 200);
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}

function esc_(t) {
  return String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function dataJaPassou_(dataBR) {
  const [d, m, a] = dataBR.split("/").map(Number);
  const dt = new Date(a, m - 1, d);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return dt < hoje;
}
