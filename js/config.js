// Link da planilha mestra. Pode colar o link copiado do navegador
// (".../edit?gid=0#gid=0"): o sistema converte sozinho para CSV.
let CONFIG_URL = "https://docs.google.com/spreadsheets/d/1u-VjbG2y2fvXTqWKzs3ML7hkj8HcBes3KxftuzwCHwA/export?format=csv&gid=0";

// 🔒 Área restrita (login de professores e solicitações de aula vaga).
// Cole aqui o endereço do App da Web do Apps Script (termina em /exec).
// Enquanto estiver vazio, o botão "Entrar" avisa que não está configurado.
let API_AREA_RESTRITA = "";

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

const FERIADOS=[
"01/01/2026","16/02/2026","17/02/2026","18/02/2026","03/04/2026","20/04/2026","21/04/2026","01/05/2026",
"04/06/2026","05/06/2026","07/09/2026","12/10/2026","02/11/2026",
"15/11/2026","25/12/2026"
];
