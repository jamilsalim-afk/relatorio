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
const SITE_URL = "https://jamilsalim-afk.github.io/relatorio/index.html";

// PLANILHAS PRIVADAS (item G): ID da planilha mestra (o trecho entre /d/ e /edit
// no link). O script só entrega as planilhas cadastradas nela.
const PLANILHA_MESTRA_ID = "18NtDqpKCWRKjuc8GCZUj_q3ueZHtBwqlG_bqLbjDTtg";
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
           "Motivo", "Descrição", "Situação", "Respondida em", "Resposta do colega", "Lançada", "Lançada por", "Lançada em", "Referência"],
  // v25: particularidades e matriz das turmas (item Q), demandas dos professores (item N), pareceres de diários (item L)
  Turmas: ["Período", "Turma", "Dados", "Atualizado em", "Por"],
  Demandas: ["Período", "SIAPE", "Nome", "Dados", "Enviado em", "Atualizado em"],
  PeriodosDemanda: ["Período", "Abre", "Fecha", "Observação", "Dias sem PRD"],
  Pareceres: ["Data e hora", "Enviado por", "Professor", "Diários", "Pendências", "Destinatários"],
  // v26: Caderno do DAPE (item S, só o DAPE) e Mural de avisos (item AA)
  Caderno: ["ID", "Tipo", "Assunto", "Professor", "Turma", "Início", "Fim", "Situação", "Texto", "Criado em", "Criado por", "Atualizado em"],
  Avisos: ["ID", "Título", "Texto", "Público", "Início", "Fim", "Prioridade", "Link", "Ativo", "Criado em", "Criado por"],
  AvisosCiente: ["ID do aviso", "SIAPE", "Nome", "Em"]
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
    const publicas = { login: login_, sessao: sessao_, sair: sair_, csv: csv_, versao: versao_, loginRobo: loginRobo_, turmaBloqueios: turmaBloqueios_, avisos: avisos_ };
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
      trocaLancar: trocaLancar_,
      // v25
      turmaListar: turmaListar_,
      turmaSalvar: turmaSalvar_,
      demandaPeriodos: demandaPeriodos_,
      demandaSalvar: demandaSalvar_,
      demandaListar: demandaListar_,
      demandaPeriodoSalvar: demandaPeriodoSalvar_,
      demandaLembrar: demandaLembrar_,
      // v27 (item AP): DAPE edita a demanda de um professor; importação de respostas
      demandaDapeSalvar: demandaDapeSalvar_,
      demandaImportar: demandaImportar_,
      // v27 (item AQ): grava a matriz aprovada pelo DAPE na planilha MATRIZ (com versão e data de vigência)
      matrizSalvar: matrizSalvar_,
      // nº 322 (item AR, Fase 3): leva a matriz (e a recuperação/exame) para as abas semanais
      horarioExportar: horarioExportar_,
      parecerDestinatarios: parecerDestinatarios_,
      parecerEnviar: parecerEnviar_,
      // v26
      cadernoListar: cadernoListar_,
      cadernoSalvar: cadernoSalvar_,
      cadernoExcluir: cadernoExcluir_,
      avisosLogado: avisosLogado_,
      avisoListarTodos: avisoListarTodos_,
      avisoSalvar: avisoSalvar_,
      avisoCiente: avisoCiente_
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
      <h3>Aulas em horários especiais (planilha REGRAS)</h3><ul>${li(r.regrasHorario)}</ul>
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

/* =====================================================================
   CÓPIA DE SEGURANÇA SEMANAL (v24, pedido nº 119)

   Todo domingo à noite o script faz uma cópia inteira de cada planilha
   cadastrada na planilha mestra (todos os anos), da própria mestra e
   da planilha privada da área restrita. As cópias vão para a pasta
   "SAGA - Cópias de segurança" no Drive de quem instalou.
   • Fica só UMA cópia de cada planilha: a anterior vai para a lixeira
     só depois que a nova ficou pronta.
   • As cópias não são compartilhadas com ninguém (o Google não copia
     o compartilhamento pelo link).
   • Se alguma cópia falhar, o DAPE recebe um e-mail.

   Para ligar: no editor do Apps Script, escolha a função
   instalarCopiaSeguranca e clique em Executar (uma vez só).
   Para testar na hora: execute copiaSeguranca.
   Para desligar: execute desinstalarCopiaSeguranca.
   O ID da mestra vem de PLANILHA_MESTRA_ID ou, se estiver vazio, da
   propriedade do script MESTRA_ID (Configurações do projeto).
===================================================================== */
const PASTA_COPIAS = "SAGA - Cópias de segurança";
const MARCA_COPIA = "SAGA-COPIA:";

function instalarCopiaSeguranca() {
  desinstalarCopiaSeguranca();
  ScriptApp.newTrigger("copiaSeguranca").timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(22).create();
  Logger.log("Cópia de segurança ligada: todo domingo, entre 22h e 23h.");
}

function desinstalarCopiaSeguranca() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "copiaSeguranca").forEach(t => ScriptApp.deleteTrigger(t));
}

function copiaPasta_() {
  const it = DriveApp.getFoldersByName(PASTA_COPIAS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_COPIAS);
}

// arquivos a copiar: mestra + cada planilha da mestra (sem repetir o mesmo arquivo) + planilha privada
function copiaArquivos_() {
  const ids = [];
  const mestraId = PLANILHA_MESTRA_ID || PropertiesService.getScriptProperties().getProperty("MESTRA_ID") || "";
  if (mestraId) {
    ids.push(mestraId);
    const sh = SpreadsheetApp.openById(mestraId).getSheets()[0];
    sh.getDataRange().getDisplayValues().slice(1).forEach(l => {
      const id = (String(l[2] || "").match(/\/d\/([a-zA-Z0-9-_]+)/) || [])[1];
      if (id) ids.push(id);
    });
  }
  try { ids.push(planilha_().getId()); } catch (e) {}
  return ids.filter((v, i, a) => v && a.indexOf(v) === i);
}

function copiaSeguranca() {
  const pasta = copiaPasta_();
  const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "America/Porto_Velho", "dd-MM-yyyy");
  // cópias que já existem na pasta, por arquivo de origem
  const anteriores = {};
  const it = pasta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    const d = String(f.getDescription() || "");
    if (d.indexOf(MARCA_COPIA) === 0) (anteriores[d.slice(MARCA_COPIA.length)] = anteriores[d.slice(MARCA_COPIA.length)] || []).push(f);
  }
  let ids = [], falhas = [], feitas = 0;
  try { ids = copiaArquivos_(); }
  catch (err) { falhas.push("Planilha mestra: " + (err && err.message || err)); }
  if (!ids.length && !falhas.length) falhas.push("Nenhuma planilha encontrada. Preencha PLANILHA_MESTRA_ID no Codigo.gs ou a propriedade MESTRA_ID.");

  ids.forEach(id => {
    try {
      const origem = DriveApp.getFileById(id);
      const nova = origem.makeCopy("[Cópia " + hoje + "] " + origem.getName(), pasta);
      nova.setDescription(MARCA_COPIA + id);
      feitas++;
      // só depois da nova pronta, a anterior vai para a lixeira
      (anteriores[id] || []).forEach(f => { if (f.getId() !== nova.getId()) f.setTrashed(true); });
    } catch (err) {
      falhas.push(id + ": " + (err && err.message || err));
    }
  });
  registrarLog_("", "Cópia de segurança", "COPIA", feitas + " cópia(s), " + falhas.length + " falha(s)");
  if (falhas.length) {
    const para = [COPIA_PACOTES, Session.getEffectiveUser().getEmail()].filter((v, i, a) => v && /@/.test(v) && a.indexOf(v) === i).join(",");
    if (para) MailApp.sendEmail({
      to: para,
      subject: "SAGA: a cópia de segurança semanal teve problemas",
      htmlBody: "<p>A cópia de segurança de " + hoje.replace(/-/g, "/") + " fez " + feitas + " cópia(s), mas " + falhas.length +
        " planilha(s) não foram copiadas:</p><ul>" + falhas.map(f => "<li>" + esc_(f) + "</li>").join("") +
        "</ul><p>As cópias anteriores dessas planilhas foram mantidas. Confira se a planilha ainda existe e se quem instalou o script tem acesso a ela.</p>"
    });
  }
  return { feitas: feitas, falhas: falhas };
}

/* =====================================================================
   v25 — ITEM Q: PARTICULARIDADES E MATRIZ DAS TURMAS (só o DAPE edita)
   Uma linha por período e turma; "Dados" guarda o formulário em JSON.
   Os bloqueios (sem nomes de pessoas) também saem numa ação pública,
   para o site deixar de mostrar esses horários como aula vaga.
===================================================================== */
function abaGarantida_(nome) {
  const ss = planilha_();
  let aba = ss.getSheetByName(nome);
  if (!aba) {
    aba = ss.insertSheet(nome);
    aba.getRange(1, 1, 1, ABAS[nome].length).setValues([ABAS[nome]]).setFontWeight("bold");
    aba.setFrozenRows(1);
  }
  return aba;
}
const periodoValido_ = t => /^\d{4}\/[12]$/.test(String(t || "").trim());
function json_(t) { try { return JSON.parse(t || "{}"); } catch (e) { return {}; } }

function turmaListar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  abaGarantida_("Turmas");
  const per = String(p.periodo || "").trim();
  const turmas = linhas_("Turmas").filter(r => !per || r["Período"] === per)
    .map(r => ({ periodo: r["Período"], turma: String(r["Turma"] || "").replace(/\s*✓\s*$/, ""), dados: json_(r["Dados"]), atualizadoEm: r["Atualizado em"], por: r["Por"] }));
  return { ok: true, turmas };
}

function turmaSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE altera as turmas." };
  const per = String(p.periodo || "").trim(), turma = texto_(String(p.turma || "").replace(/\s*✓\s*$/, ""), 120);   // v27.3: sem a marca "✓"
  if (!periodoValido_(per) || !turma) return { ok: false, erro: "Período ou turma inválidos." };
  const dados = JSON.stringify(p.dados || {});
  if (dados.length > 45000) return { ok: false, erro: "Dados grandes demais para uma turma." };
  const aba = abaGarantida_("Turmas");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const limpo = t => String(t || "").replace(/\s*✓\s*$/, "");
    const r = linhas_("Turmas").find(x => x["Período"] === per && semAcento_(limpo(x["Turma"])) === semAcento_(turma));
    const linha = [per, turma, dados, new Date(), u.nome];
    if (r) aba.getRange(r._linha, 1, 1, 5).setValues([linha]); else aba.appendRow(linha);
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().remove("bloqueios"); } catch (e) {}
  registrarLog_(u.siape, u.nome, "TURMA", `${per} ${turma}`);
  return { ok: true };
}

// pública: só os horários bloqueados (tipo e motivo; nenhum nome de pessoa)
function turmaBloqueios_() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get("bloqueios");
  if (guardado) return JSON.parse(guardado);
  let lista = [];
  try {
    if (planilha_().getSheetByName("Turmas")) {
      linhas_("Turmas").forEach(r => {
        const d = json_(r["Dados"]);
        Object.keys(d.celulas || {}).forEach(k => {
          const c = d.celulas[k] || {};
          if (c.estado !== "bloqueado" && c.estado !== "dape") return;
          const [dia, horario] = k.split("|");
          lista.push({ periodo: r["Período"], turma: String(r["Turma"] || "").replace(/\s*✓\s*$/, ""), dia, horario, estado: c.estado,
            motivo: String(c.motivo || "").slice(0, 40), freq: c.freq || "semanal", ref: c.ref || "", inicio: c.inicio || "", fim: c.fim || "" });
        });
      });
    }
  } catch (e) { lista = []; }
  const r = { ok: true, bloqueios: lista };
  try { cache.put("bloqueios", JSON.stringify(r), 600); } catch (e) {}
  return r;
}

/* =====================================================================
   v25 — ITEM N: FORMULÁRIO DE DEMANDAS PARA O HORÁRIO
   Períodos abertos e fechados pelo DAPE (aba PeriodosDemanda).
   O professor envia e edita até o prazo; recebe recibo por e-mail.
===================================================================== */
function dataBr_(t) { const m = String(t || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; }
function periodosDemanda_() {
  abaGarantida_("PeriodosDemanda");
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return linhas_("PeriodosDemanda").filter(r => periodoValido_(r["Período"])).map(r => {
    const abre = dataBr_(r["Abre"]), fecha = dataBr_(r["Fecha"]);
    const aberto = !!(abre && fecha && hoje >= abre && hoje <= fecha);
    return { periodo: r["Período"], abre: r["Abre"], fecha: r["Fecha"], obs: r["Observação"] || "", semPrd: String(r["Dias sem PRD"] || ""), aberto,
      situacao: aberto ? "Aberto" : (abre && hoje < abre ? "Ainda não abriu" : "Encerrado") };
  });
}

function demandaPeriodos_(p, u) {
  abaGarantida_("Demandas");
  const minhas = linhas_("Demandas").filter(r => limparSiape_(r["SIAPE"]) === String(u.siape))
    .map(r => ({ periodo: r["Período"], dados: json_(r["Dados"]), enviadoEm: r["Enviado em"], atualizadoEm: r["Atualizado em"] }));
  return { ok: true, periodos: periodosDemanda_(), minhas };
}

function demandaSalvar_(p, u) {
  const per = String(p.periodo || "").trim();
  const info = periodosDemanda_().find(x => x.periodo === per);
  if (!info) return { ok: false, erro: "Período não cadastrado pelo DAPE." };
  if (!info.aberto && !ehDape_(u)) return { ok: false, erro: `O formulário de ${per} está ${info.situacao.toLowerCase()} (de ${info.abre} a ${info.fecha}).` };
  const dados = JSON.stringify(p.dados || {});
  if (dados.length > 45000) return { ok: false, erro: "Formulário grande demais." };
  const aba = abaGarantida_("Demandas");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let novo = false;
  try {
    const r = linhas_("Demandas").find(x => x["Período"] === per && limparSiape_(x["SIAPE"]) === String(u.siape));
    if (r) aba.getRange(r._linha, 1, 1, 6).setValues([[per, u.siape, u.nome, dados, r["Enviado em"], new Date()]]);
    else { aba.appendRow([per, u.siape, u.nome, dados, new Date(), new Date()]); novo = true; }
  } finally { lock.releaseLock(); }
  registrarLog_(u.siape, u.nome, novo ? "DEMANDA ENVIADA" : "DEMANDA ATUALIZADA", per);
  // recibo por e-mail (sem o conteúdo de saúde/pessoal)
  try {
    if (u.email && /@/.test(u.email)) MailApp.sendEmail({
      to: u.email, subject: `[SAGA] Recibo: demandas para o horário ${per}`, name: "SAGA – DAPE",
      htmlBody: `<div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px"><h2 style="color:#1f7a3a;margin:0 0 8px">Demandas para o horário ${esc_(per)}</h2>
        <p>Recebemos o seu formulário em ${Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "America/Cuiaba", "dd/MM/yyyy 'às' HH:mm")}.</p>
        <p>Você pode alterar as respostas até ${esc_(info.fecha)} pelo SAGA (área restrita).</p>
        <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o SAGA</a></p></div>` });
  } catch (e) { registrarLog_(u.siape, u.nome, "ERRO E-MAIL RECIBO", String(e)); }
  return { ok: true, novo };
}

/* v27 (item AP) — o DAPE grava a demanda de um professor (sem e-mail ao professor; fica no log) */
function gravarDemanda_(per, siape, nome, dadosObj) {
  const dados = JSON.stringify(dadosObj || {});
  if (dados.length > 45000) return { ok: false, erro: "Formulário grande demais." };
  const aba = abaGarantida_("Demandas");
  const r = linhas_("Demandas").find(x => x["Período"] === per && limparSiape_(x["SIAPE"]) === String(siape));
  if (r) aba.getRange(r._linha, 1, 1, 6).setValues([[per, siape, nome, dados, r["Enviado em"], new Date()]]);
  else aba.appendRow([per, siape, nome, dados, new Date(), new Date()]);
  return { ok: true, novo: !r };
}

function demandaDapeSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const per = String(p.periodo || "").trim();
  if (!periodosDemanda_().some(x => x.periodo === per)) return { ok: false, erro: "Período não cadastrado." };
  const siape = limparSiape_(p.siape);
  const prof = linhas_("Acesso").find(r => limparSiape_(r["SIAPE"]) === siape);
  if (!prof) return { ok: false, erro: "Professor não encontrado na lista de acesso." };
  const dados = p.dados || {};
  dados._editadoDape = { por: u.nome, em: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "America/Cuiaba", "dd/MM/yyyy HH:mm") };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let r;
  try { r = gravarDemanda_(per, siape, prof["Nome"], dados); } finally { lock.releaseLock(); }
  if (r.ok) registrarLog_(u.siape, u.nome, "DEMANDA EDITADA PELO DAPE", `${per}: ${prof["Nome"]}`);
  return r;
}

/* importação de respostas de outro formulário (ex.: Google Forms): casa o nome (ou e-mail) com a aba Acesso;
   quem já tem demanda no período NÃO é sobrescrito */
function demandaImportar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const per = String(p.periodo || "").trim();
  if (!periodosDemanda_().some(x => x.periodo === per)) return { ok: false, erro: `Cadastre antes o período ${per} ("Abrir ou alterar período").` };
  const itens = (p.itens || []).slice(0, 200);
  const acesso = linhas_("Acesso");
  abaGarantida_("Demandas");
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let importados = 0; const existentes = [], naoEncontrados = [];
  try {
    const ja = new Set(linhas_("Demandas").filter(x => x["Período"] === per).map(x => limparSiape_(x["SIAPE"])));
    itens.forEach(it => {
      const nome = texto_(it.nome, 120), email = String(it.email || "").trim().toLowerCase();
      const r = acesso.find(a => semAcento_(a["Nome"]) === semAcento_(nome)) || (email && acesso.find(a => String(a["E-mail"] || "").trim().toLowerCase() === email));
      if (!r) { naoEncontrados.push(nome); return; }
      const siape = limparSiape_(r["SIAPE"]);
      if (ja.has(siape)) { existentes.push(r["Nome"]); return; }
      const g = gravarDemanda_(per, siape, r["Nome"], it.dados || {});
      if (g.ok) { importados++; ja.add(siape); }
    });
  } finally { lock.releaseLock(); }
  registrarLog_(u.siape, u.nome, "DEMANDAS IMPORTADAS", `${per}: ${importados} importada(s), ${existentes.length} mantida(s), ${naoEncontrados.length} não encontrada(s) — ${texto_(p.origem || "", 80)}`);
  return { ok: true, importados, existentes, naoEncontrados };
}

/* v27 (item AQ) — matriz aprovada → planilha MATRIZ (aba MATRIZ + VERSOES, achadas pela mestra: chave e ano).
   Nunca apaga versão anterior; a nova vale a partir de VALIDO_DESDE. Sem nomes de estudantes, sem motivos. */
function abaDaMestra_(chave, ano) {
  const e = mestra_().find(x => x.chave === chave && x.ano === String(ano));
  if (!e || !e.id) throw new Error(`A planilha mestra não tem a linha ${chave} ${ano}.`);
  const aba = SpreadsheetApp.openById(e.id).getSheets().find(sh => String(sh.getSheetId()) === String(e.gid));
  if (!aba) throw new Error(`Aba de ${chave} ${ano} não encontrada (gid ${e.gid}).`);
  return aba;
}
function matrizSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE aprova a matriz." };
  const ano = String(p.ano || "").trim();
  const valido = String(p.validoDesde || "").trim();
  if (!/^\d{4}$/.test(ano) || !dataBr_(valido)) return { ok: false, erro: "Informe o ano e a data de vigência (dd/mm/aaaa)." };
  const linhas = (p.linhas || []).slice(0, 4000);
  if (!linhas.length) return { ok: false, erro: "A matriz está vazia." };
  let abaM, abaV;
  try { abaM = abaDaMestra_("MATRIZ", ano); abaV = abaDaMestra_("VERSOES", ano); } catch (e) { return { ok: false, erro: String(e.message || e) }; }
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let versao;
  try {
    const n = Math.max(0, abaV.getLastRow() - 1);
    versao = "V" + (n + 1);
    const agora = new Date();
    // nº 309 (item AZ): RASCUNHO (só guardar) ou APROVADA (a que vale)
    const situacao = String(p.situacao || "").toUpperCase() === "RASCUNHO" ? "RASCUNHO" : "APROVADA";
    abaV.appendRow([versao, agora, valido, texto_(p.modo || "DO_ZERO", 20), texto_(p.periodo || "", 10), situacao, u.nome, texto_(p.obs || "", 300)]);
    const valores = linhas.map(l => [versao, valido, texto_(l.mod, 20), texto_(l.turma, 80), texto_(l.dia, 5), texto_(l.horario, 20),
      texto_(l.disciplina, 120), texto_(l.professor, 120), texto_(l.ambiente, 20), texto_(l.juncao, 10), texto_(l.anp, 5), l.origem === "DAPE" ? "DAPE" : "GERADOR", agora, u.nome]);
    const ini = Math.max(2, abaM.getLastRow() + 1);
    abaM.getRange(ini, 1, valores.length, valores[0].length).setValues(valores);
    abaM.getRange(ini, 2, valores.length, 1).setNumberFormat("@");
    abaV.getRange(abaV.getLastRow(), 3).setNumberFormat("@").setValue(valido);
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().remove("mestra"); } catch (e) {}
  const sit = String(p.situacao || "").toUpperCase() === "RASCUNHO" ? "RASCUNHO" : "APROVADA";
  registrarLog_(u.siape, u.nome, sit === "RASCUNHO" ? "MATRIZ SALVA (RASCUNHO)" : "MATRIZ APROVADA", `${versao} (${ano}) válida desde ${valido}: ${linhas.length} aula(s)`);
  return { ok: true, versao, aulas: linhas.length, situacao: sit };
}

function demandaListar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const per = String(p.periodo || "").trim();
  abaGarantida_("Demandas");
  const demandas = linhas_("Demandas").filter(r => r["Período"] === per)
    .map(r => ({ siape: limparSiape_(r["SIAPE"]), nome: r["Nome"], dados: json_(r["Dados"]), enviadoEm: r["Enviado em"], atualizadoEm: r["Atualizado em"] }));
  const professores = linhas_("Acesso").filter(r => r["Nome"] && String(r["Perfil"] || "PROFESSOR").toUpperCase() !== "DAPE")
    .map(r => ({ siape: limparSiape_(r["SIAPE"]), nome: r["Nome"], temEmail: /@/.test(r["E-mail"] || "") }));
  return { ok: true, periodos: periodosDemanda_(), demandas, professores };
}

function demandaPeriodoSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const per = String(p.periodo || "").trim();
  if (!periodoValido_(per) || !dataBr_(p.abre) || !dataBr_(p.fecha)) return { ok: false, erro: "Informe período (ex.: 2027/2) e as datas dd/mm/aaaa." };
  if (dataBr_(p.fecha) < dataBr_(p.abre)) return { ok: false, erro: "O prazo final é antes da abertura." };
  const aba = abaGarantida_("PeriodosDemanda");
  const r = linhas_("PeriodosDemanda").find(x => x["Período"] === per);
  // nº 289: 5ª coluna "Dias sem PRD" (ex.: QUA; reunião de professores)
  const semPrd = String(p.semPrd || "").toUpperCase().split(/[;, ]+/).filter(d => ["SEG", "TER", "QUA", "QUI", "SEX"].includes(d)).join(";");
  if (aba.getRange(1, 5).getValue() !== "Dias sem PRD") aba.getRange(1, 5).setValue("Dias sem PRD");
  const linha = [per, p.abre, p.fecha, texto_(p.obs || "", 300), semPrd];
  if (r) aba.getRange(r._linha, 1, 1, 5).setValues([linha]); else aba.appendRow(linha);
  aba.getRange(2, 1, Math.max(1, aba.getLastRow() - 1), 3).setNumberFormat("@");
  registrarLog_(u.siape, u.nome, "PERÍODO DE DEMANDAS", `${per}: ${p.abre} a ${p.fecha}${semPrd ? `; sem PRD: ${semPrd}` : ""}`);
  return { ok: true, periodos: periodosDemanda_() };
}

function demandaLembrar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const per = String(p.periodo || "").trim();
  const info = periodosDemanda_().find(x => x.periodo === per);
  if (!info) return { ok: false, erro: "Período não cadastrado." };
  const alvo = (p.siapes || []).map(limparSiape_).slice(0, 200);
  const acesso = linhas_("Acesso");
  let enviados = 0, semEmail = [];
  alvo.forEach(s => {
    const r = acesso.find(x => limparSiape_(x["SIAPE"]) === s);
    if (!r || !/@/.test(r["E-mail"] || "")) { semEmail.push(r ? r["Nome"] : s); return; }
    if (MailApp.getRemainingDailyQuota() < 2) { semEmail.push(r["Nome"] + " (limite diário)"); return; }
    MailApp.sendEmail({ to: String(r["E-mail"]).trim(), replyTo: u.email || "", name: "SAGA – DAPE",
      subject: `[SAGA] Lembrete: demandas para o horário ${per}`,
      htmlBody: `<div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px"><p>Prezado(a) professor(a) ${esc_(r["Nome"])},</p>
        <p>O formulário de demandas para o horário de ${esc_(per)} está aberto até ${esc_(info.fecha)} e ainda não recebemos o seu.</p>
        <p><a href="${SITE_URL}" style="display:inline-block;background:#1f7a3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Preencher no SAGA</a></p>
        <p style="font-size:12px;color:#555">Enviado por ${esc_(u.nome)} (DAPE) pelo SAGA.</p></div>` });
    enviados++;
  });
  registrarLog_(u.siape, u.nome, "LEMBRETE DEMANDAS", `${per}: ${enviados} enviado(s)`);
  return { ok: true, enviados, semEmail };
}

/* =====================================================================
   v25 — ITEM L: PARECER DA CONFERÊNCIA DE DIÁRIOS
   O PDF é montado no navegador do DAPE (nada de estudante).
   Destinatários: professor (Acesso), coordenação dos cursos (Coordenadores)
   e DAPE (Notificar). Envio só depois da prévia confirmada pelo DAPE.
===================================================================== */
function parecerDestinatarios_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const acesso = linhas_("Acesso");
  let coords = [];
  try { coords = linhas_("Coordenadores"); } catch (e) {}
  const dape = linhas_("Notificar").map(r => String(r["E-mail"] || "").trim()).filter(e => /@/.test(e));
  const professores = (p.professores || []).slice(0, 80).map(x => {
    const r = acesso.find(a => semAcento_(a["Nome"]) === semAcento_(x.nome) || (x.siape && limparSiape_(a["SIAPE"]) === limparSiape_(x.siape)));
    const turmas = (x.turmas || []).map(semAcento_);
    const coord = coords.filter(c => c["Curso"] && /@/.test(c["E-mail"]) && turmas.some(t => t.indexOf(semAcento_(c["Curso"])) >= 0))
      .map(c => ({ curso: c["Curso"], nome: c["Nome"], email: String(c["E-mail"]).trim() }));
    return { nome: x.nome, email: r && /@/.test(r["E-mail"]) ? String(r["E-mail"]).trim() : "", coord };
  });
  return { ok: true, professores, dape, cota: MailApp.getRemainingDailyQuota() };
}

function parecerEnviar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE envia pareceres." };
  const professor = texto_(p.professor, 120);
  const para = (p.para || []).map(e => String(e).trim()).filter(e => /^[^@\s]+@[^@\s]+$/.test(e)).slice(0, 20);
  const cc = (p.cc || []).map(e => String(e).trim()).filter(e => /^[^@\s]+@[^@\s]+$/.test(e)).slice(0, 20);
  if (!professor || !para.length) return { ok: false, erro: "Sem destinatário." };
  if (MailApp.getRemainingDailyQuota() < para.length + cc.length) return { ok: false, limite: true, erro: "Limite diário de e-mails do Google atingido. Tente amanhã." };
  const assunto = texto_(p.assunto || `Parecer da conferência de diários — ${professor}`, 160);
  const mensagem = String(p.mensagem || "").slice(0, 6000);
  const pdf = String(p.pdfBase64 || "");
  if (!pdf || pdf.length > 9000000) return { ok: false, erro: "PDF ausente ou grande demais." };
  const anexo = Utilities.newBlob(Utilities.base64Decode(pdf), "application/pdf", texto_(p.nomeArquivo || "Parecer.pdf", 120));
  try {
    MailApp.sendEmail({ to: para.join(","), cc: cc.join(","), replyTo: u.email || "", name: "SAGA – DAPE",
      subject: "[SAGA] " + assunto, attachments: [anexo],
      htmlBody: `<div style="font-family:Arial,sans-serif;color:#172b22;max-width:640px"><h2 style="color:#1f7a3a;margin:0 0 8px">Conferência de diários</h2>
        <div style="white-space:pre-wrap;line-height:1.5">${esc_(mensagem)}</div>
        <p style="font-size:12px;color:#555">Enviado por ${esc_(u.nome)} (DAPE) pelo SAGA. O parecer em anexo não contém dados de estudantes.</p></div>` });
  } catch (err) {
    registrarLog_(u.siape, u.nome, "ERRO E-MAIL PARECER", `${professor}: ${err}`);
    return { ok: false, erro: "O Google não enviou o e-mail (limite diário, anexo grande ou endereço inválido)." };
  }
  abaGarantida_("Pareceres").appendRow([new Date(), u.nome, professor, texto_(p.diarios || "", 500), texto_(p.pendencias || "", 200), para.concat(cc).join(", ")]);
  registrarLog_(u.siape, u.nome, "PARECER ENVIADO", professor);
  return { ok: true, enviadoEm: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "America/Cuiaba", "dd/MM/yyyy HH:mm") };
}

/* =====================================================================
   v26 — ITEM S: CADERNO DO DAPE (só o DAPE lê e escreve)
   Anotações (faltas, saúde, viagens, ocorrências) e programações com
   período (férias, licença, capacitação) e situação Prevista,
   Confirmada, Não saiu ou Cancelada. Motivos pessoais ficam só aqui:
   não vão para PDF, e-mail nem para a coordenação.
===================================================================== */
const CAD_TIPOS = ["ANOTACAO", "PROGRAMACAO"];
const CAD_SITUACOES = ["Prevista", "Confirmada", "Não saiu", "Cancelada"];
const dataBR_ = t => /^\d{2}\/\d{2}\/\d{4}$/.test(String(t || "").trim()) ? String(t).trim() : "";

function cadernoListar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  abaGarantida_("Caderno");
  const itens = linhas_("Caderno").map(r => ({
    id: r["ID"], tipo: r["Tipo"], assunto: r["Assunto"], professor: r["Professor"], turma: r["Turma"],
    inicio: texto_(r["Início"] instanceof Date ? Utilities.formatDate(r["Início"], "America/Porto_Velho", "dd/MM/yyyy") : r["Início"], 10),
    fim: texto_(r["Fim"] instanceof Date ? Utilities.formatDate(r["Fim"], "America/Porto_Velho", "dd/MM/yyyy") : r["Fim"], 10),
    situacao: r["Situação"], texto: r["Texto"], criadoEm: String(r["Criado em"] || ""), criadoPor: r["Criado por"],
    atualizadoEm: String(r["Atualizado em"] || "")
  }));
  return { ok: true, itens };
}

function cadernoSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE escreve no caderno." };
  const tipo = String(p.tipo || "").toUpperCase();
  if (CAD_TIPOS.indexOf(tipo) < 0) return { ok: false, erro: "Tipo inválido." };
  const inicio = dataBR_(p.inicio), fim = dataBR_(p.fim) || inicio;
  if (!inicio) return { ok: false, erro: "Informe a data (dd/mm/aaaa)." };
  const situacao = tipo === "PROGRAMACAO" ? (CAD_SITUACOES.indexOf(p.situacao) >= 0 ? p.situacao : "Prevista") : "";
  const texto = texto_(p.texto, 2000);
  if (!texto) return { ok: false, erro: "Escreva a anotação." };
  const aba = abaGarantida_("Caderno");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let id = String(p.id || "");
  try {
    const agora = new Date();
    if (id) {
      const r = linhas_("Caderno").find(x => String(x["ID"]) === id);
      if (!r) return { ok: false, erro: "Registro não encontrado." };
      aba.getRange(r._linha, 1, 1, 12).setValues([[id, tipo, texto_(p.assunto, 60), texto_(p.professor, 120), texto_(p.turma, 120),
        "'" + inicio, "'" + fim, situacao, texto, r["Criado em"], r["Criado por"], agora]]);
    } else {
      id = "C" + agora.getTime().toString(36).toUpperCase();
      aba.appendRow([id, tipo, texto_(p.assunto, 60), texto_(p.professor, 120), texto_(p.turma, 120), "'" + inicio, "'" + fim, situacao, texto, agora, u.nome, agora]);
    }
  } finally { lock.releaseLock(); }
  registrarLog_(u.siape, u.nome, "CADERNO", id + " " + tipo);   // o texto não vai para o log
  return { ok: true, id };
}

function cadernoExcluir_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  const id = String(p.id || "");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const r = linhas_("Caderno").find(x => String(x["ID"]) === id);
    if (!r) return { ok: false, erro: "Registro não encontrado." };
    abaGarantida_("Caderno").deleteRow(r._linha);
  } finally { lock.releaseLock(); }
  registrarLog_(u.siape, u.nome, "CADERNO EXCLUIDO", id);
  return { ok: true };
}

/* =====================================================================
   v26 — ITEM AA: MURAL DE AVISOS DO DAPE
   Público: TODOS, ESTUDANTES, PROFESSORES, MOD:<modalidade>,
   CURSO:<curso> ou TURMA:<turma>. Avisos de professores só saem
   para quem está com sessão válida. Nenhum dado de estudante.
===================================================================== */
const AVISO_PUBLICOS = /^(TODOS|ESTUDANTES|PROFESSORES|MOD:.+|CURSO:.+|TURMA:.+)$/;

function avisosDaPlanilha_() {
  if (!planilha_().getSheetByName("Avisos")) return [];
  const hoje = Utilities.formatDate(new Date(), "America/Porto_Velho", "yyyyMMdd");
  const chave = t => { const m = String(t || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? m[3] + m[2] + m[1] : ""; };
  return linhas_("Avisos").filter(r => String(r["Ativo"]).toUpperCase() !== "NAO")
    .map(r => ({ id: String(r["ID"]), titulo: r["Título"], texto: r["Texto"], publico: r["Público"],
      inicio: String(r["Início"] || ""), fim: String(r["Fim"] || ""), prioridade: r["Prioridade"] || "Normal", link: r["Link"] || "" }))
    .filter(a => (!chave(a.inicio) || chave(a.inicio) <= hoje) && (!chave(a.fim) || chave(a.fim) >= hoje));
}

// pública: avisos para todos e para estudantes (com cache de 2 minutos)
function avisos_() {
  const cache = CacheService.getScriptCache();
  const g = cache.get("avisos");
  if (g) return JSON.parse(g);
  let lista = [];
  try { lista = avisosDaPlanilha_().filter(a => a.publico !== "PROFESSORES"); } catch (e) { lista = []; }
  const r = { ok: true, avisos: lista };
  try { cache.put("avisos", JSON.stringify(r), 120); } catch (e) {}
  return r;
}

// com sessão: também os avisos para professores (e o que a pessoa já marcou como ciente)
function avisosLogado_(p, u) {
  const lista = avisosDaPlanilha_();
  let cientes = [];
  if (planilha_().getSheetByName("AvisosCiente")) cientes = linhas_("AvisosCiente").filter(r => String(r["SIAPE"]) === String(u.siape)).map(r => String(r["ID do aviso"]));
  return { ok: true, avisos: lista, cientes };
}

function avisoListarTodos_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE." };
  abaGarantida_("Avisos");
  const ciente = {};
  if (planilha_().getSheetByName("AvisosCiente")) linhas_("AvisosCiente").forEach(r => { const k = String(r["ID do aviso"]); ciente[k] = (ciente[k] || 0) + 1; });
  const avisos = linhas_("Avisos").map(r => ({ id: String(r["ID"]), titulo: r["Título"], texto: r["Texto"], publico: r["Público"],
    inicio: String(r["Início"] || ""), fim: String(r["Fim"] || ""), prioridade: r["Prioridade"], link: r["Link"], ativo: String(r["Ativo"]).toUpperCase() !== "NAO",
    criadoEm: String(r["Criado em"] || ""), ciente: ciente[String(r["ID"])] || 0 }));
  return { ok: true, avisos };
}

function avisoSalvar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE publica avisos." };
  const titulo = texto_(p.titulo, 120), texto = texto_(p.texto, 1500);
  const publico = String(p.publico || "TODOS").trim().toUpperCase();
  if (!titulo) return { ok: false, erro: "Informe o título." };
  if (!AVISO_PUBLICOS.test(publico)) return { ok: false, erro: "Público inválido." };
  const inicio = dataBR_(p.inicio), fim = dataBR_(p.fim);
  const link = /^https:\/\/\S+$/i.test(String(p.link || "").trim()) ? String(p.link).trim().slice(0, 300) : "";
  const prioridade = p.prioridade === "Importante" ? "Importante" : "Normal";
  const ativo = p.ativo === false ? "NAO" : "SIM";
  const aba = abaGarantida_("Avisos");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let id = String(p.id || "");
  try {
    if (id) {
      const r = linhas_("Avisos").find(x => String(x["ID"]) === id);
      if (!r) return { ok: false, erro: "Aviso não encontrado." };
      aba.getRange(r._linha, 1, 1, 11).setValues([[id, titulo, texto, publico, "'" + inicio, "'" + fim, prioridade, link, ativo, r["Criado em"], r["Criado por"]]]);
    } else {
      id = "A" + new Date().getTime().toString(36).toUpperCase();
      aba.appendRow([id, titulo, texto, publico, "'" + inicio, "'" + fim, prioridade, link, ativo, new Date(), u.nome]);
    }
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().remove("avisos"); } catch (e) {}
  registrarLog_(u.siape, u.nome, "AVISO", id + " " + titulo);
  return { ok: true, id };
}

function avisoCiente_(p, u) {
  const id = String(p.id || "");
  if (!id) return { ok: false, erro: "Aviso inválido." };
  const aba = abaGarantida_("AvisosCiente");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const ja = linhas_("AvisosCiente").some(r => String(r["ID do aviso"]) === id && String(r["SIAPE"]) === String(u.siape));
    if (!ja) aba.appendRow([id, "'" + u.siape, u.nome, new Date()]);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/* =====================================================
   nº 322 (item AR, Fase 3): EXPORTAR PARA AS SEMANAS
   Recebe UMA semana já montada pelo SAGA (js/geracao-exportar.js):
     { ano, mod (INTEGRADO|SUPERIOR), versao, aba ("SEM 01.02.27"), titulo,
       valores [[...]] (linhas da semana, a partir da linha 3), escrever [[bool]] }
   • nunca escreve em data que já passou;
   • célula diferente do _ESPELHO (o que o SAGA escreveu da última vez)
     e não vazia = editada à mão: fica como está e volta na lista "mantidas";
   • aba que faltar é criada a partir da MODELO e entra na fórmula da GERAL.
   ===================================================== */
function horarioExportar_(p, u) {
  if (!ehDape_(u)) return { ok: false, erro: "Só o DAPE exporta a matriz." };
  const ano = String(p.ano || "").trim(), mod = String(p.mod || "").toUpperCase();
  const aba = String(p.aba || "").trim();
  if (!/^\d{4}$/.test(ano) || !/^(INTEGRADO|SUPERIOR)$/.test(mod) || !/^SEM \d{2}\.\d{2}\.\d{2}$/.test(aba)) return { ok: false, erro: "Dados da exportação incompletos." };
  const V = p.valores || [], W = p.escrever || [];
  if (!V.length || V.length > 400 || !V[0] || V[0].length > 80 || W.length !== V.length) return { ok: false, erro: "Semana em formato inesperado." };
  const R = V.length, C = V[0].length;
  const e = mestra_().find(x => x.chave === mod && x.ano === ano);
  if (!e || !e.id) return { ok: false, erro: `A planilha mestra não tem a linha ${mod} ${ano}.` };
  const ss = SpreadsheetApp.openById(e.id);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let escritas = 0; const mantidas = [];
  try {
    let sh = ss.getSheetByName(aba), criada = false;
    if (!sh) {
      const modelo = ss.getSheetByName("MODELO");
      if (!modelo) return { ok: false, erro: "A planilha de horário não tem a aba MODELO." };
      sh = modelo.copyTo(ss).setName(aba); criada = true;
      sh.getRange(1, 1).setValue(texto_(p.titulo || aba, 120));
      sh.getRange(3, 1, R, 2).setValues(V.map(l => [l[0], l[1]]));
      // posição: em ordem de data, antes da MODELO
      const data = n => { const m = n.match(/(\d{2})\.(\d{2})\.(\d{2})/); return m ? +("20" + m[3] + m[2] + m[1]) : 0; };
      const semanas = ss.getSheets().filter(x => /^SEM \d{2}\.\d{2}\.\d{2}$/.test(x.getName())).sort((a, b) => data(a.getName()) - data(b.getName()));
      const antes = semanas.filter(x => data(x.getName()) < data(aba));
      ss.setActiveSheet(sh); ss.moveActiveSheet(antes.length ? antes[antes.length - 1].getIndex() + 1 : 3);
      // GERAL junta todas as semanas
      const ult = colunaLetra_(C - 1);
      const geral = ss.getSheetByName("GERAL");
      if (geral) {
        const precisa = 1 + semanas.length * R;
        if (geral.getMaxRows() < precisa + 10) geral.insertRowsAfter(geral.getMaxRows(), precisa + 10 - geral.getMaxRows());
        geral.getRange(2, 1).setFormula("={" + semanas.map(x => `'${x.getName()}'!A3:${ult}${2 + R}`).join(";") + "}");
      }
    }
    const atual = sh.getRange(3, 1, R, C).getDisplayValues();
    // espelho: bloco que começa na linha com o nome da aba
    const es = ss.getSheetByName("_ESPELHO") || ss.insertSheet("_ESPELHO").hideSheet();
    let ini = 0;
    const achou = es.getLastRow() ? es.getRange(1, 1, es.getLastRow(), 1).createTextFinder(aba).matchEntireCell(true).findNext() : null;
    if (achou) ini = achou.getRow() + 1;
    else { const r0 = es.getLastRow() + 1; es.getRange(r0, 1).setValue(aba); ini = r0 + 1; }
    if (es.getMaxRows() < ini + R) es.insertRowsAfter(es.getMaxRows(), ini + R - es.getMaxRows());
    if (es.getMaxColumns() < C) es.insertColumnsAfter(es.getMaxColumns(), C - es.getMaxColumns());
    const esp = es.getRange(ini, 1, R, C).getDisplayValues();
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const novo = atual.map(l => l.slice()), espNovo = esp.map(l => l.slice());
    let dia = "", dataDia = null;
    for (let r = 0; r < R; r++) {
      if (V[r][0]) { dia = String(V[r][0]); dataDia = dataBr_(dia); }
      espNovo[r][0] = V[r][0]; espNovo[r][1] = V[r][1];
      for (let c = 2; c < C; c++) {
        if (!W[r] || !W[r][c]) continue;
        if (!dataDia || dataDia < hoje) continue;                  // nunca data passada
        const n = String(V[r][c] == null ? "" : V[r][c]).slice(0, 200);
        const a = String(atual[r][c] || "").trim(), ev = String(esp[r][c] || "").trim();
        if (a === n) { espNovo[r][c] = n; continue; }
        if (a !== "" && a !== ev) { mantidas.push({ dia, horario: V[r][1], coluna: c, atual: a, novo: n }); continue; }
        novo[r][c] = n; espNovo[r][c] = n; escritas++;
      }
    }
    if (escritas) sh.getRange(3, 3, R, C - 2).setValues(novo.map(l => l.slice(2)));
    es.getRange(ini, 1, R, C).setValues(espNovo);
    try {
      const log = abaDaMestra_("EXPORTACOES", ano);
      log.appendRow([new Date(), texto_(p.versao || "", 20), mod, aba, "", "", `${escritas} escrita(s); ${mantidas.length} mantida(s)${criada ? "; aba criada" : ""}`, u.nome]);
    } catch (err) {}
  } finally { lock.releaseLock(); }
  if (escritas) registrarLog_(u.siape, u.nome, "HORARIO EXPORTADO", `${mod} ${aba}: ${escritas} célula(s)${mantidas.length ? `, ${mantidas.length} mantida(s)` : ""}`);
  return { ok: true, escritas, mantidas };
}
function colunaLetra_(n) { let s = ""; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; }

