// Link da planilha mestra. Pode colar o link copiado do navegador
// (".../edit?gid=0#gid=0"): o sistema converte sozinho para CSV.
let CONFIG_URL = "https://docs.google.com/spreadsheets/d/18NtDqpKCWRKjuc8GCZUj_q3ueZHtBwqlG_bqLbjDTtg/export?format=csv&gid=0";

// 🔒 Área restrita (login de professores e solicitações de aula vaga).
// Cole aqui o endereço do App da Web do Apps Script (termina em /exec).
// Enquanto estiver vazio, o botão "Entrar" avisa que não está configurado.
let API_AREA_RESTRITA = "https://script.google.com/macros/s/AKfycbyK1Ikpi5z97G8NH0wwU1ZUDcW37-ttgNoDo3XCWZOriN1EErcNjo2mN4YPtZV4_DXxyQ/exec";

// 🔐 Planilhas privadas (item G). Deixe "false" enquanto as planilhas
// estiverem compartilhadas como "qualquer pessoa com o link".
// Com "true", o site lê TODAS as planilhas pelo Apps Script, e elas podem
// ficar fechadas (compartilhadas só com a conta do DAPE).
// Requer API_AREA_RESTRITA preenchido. Veja o LEIA-ME da pasta apps-script.
const PLANILHAS_PRIVADAS = false;

// 🌐 Endereço público do sistema (item H). Usado nos links e nos e-mails.
// Ex.: "https://saga.seudominio.com.br/". Vazio = o endereço atual da página.
const SITE_PUBLICO = "";

let dadosGlobais = [];

let dadosIntegrado = [];
let dadosSuperior = [];

let dadosProfessores = [];
let listaProfessores = [];

let turmasDaPlanilha = [];
let semanasAgrupadas = [];

let BASE_GERAL = [];
let INDEX_PROFESSOR = {};
let INDEX_TURMA = {};
let RELATORIO_DISCIPLINAS = [];

let semanasIntegrado = {};
let semanasSuperior = {};

let turmasIntegrado = [];
let turmasSuperior = [];

let timerBuscaEstatistica = null;

// v26 (item AG): sem datas de um ano no código; vêm da planilha FERIADOS do ano
const FERIADOS = [];
