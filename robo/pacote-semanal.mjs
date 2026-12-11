// =====================================================
// Robô do envio semanal de relatórios do SAGA (v23)
//
// Roda no GitHub Actions de segunda a sexta, às 7h07 de Cacoal; o
// próprio SAGA decide se hoje é o dia (primeiro dia útil da semana,
// fora de feriado, com semana letiva para relatar).
// Abre o SAGA num navegador sem tela, entra como "robô do
// DAPE" e chama enviarPacotesDeRelatorios({ alvo: "todos" }).
// Os PDFs são gerados pelo próprio site: idênticos aos que
// qualquer pessoa baixa pelo navegador.
//
// Variáveis (Settings → Secrets and variables → Actions):
//   SAGA_URL            endereço público do SAGA
//   SAGA_ROBO_SEGREDO   o mesmo ROBO_SEGREDO do Apps Script
//   SAGA_FORCAR         "sim" para enviar mesmo fora do dia (execução manual)
// =====================================================
import { chromium } from "playwright";

export async function executarRobo(page, { url, segredo, forcar = false, log = console.log }) {
  await page.goto(url, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => typeof API_AREA_RESTRITA === "string" && API_AREA_RESTRITA.length > 0, null, { timeout: 60000 });

  // 1) entra como robô (sessão de DAPE com validade de 2 h)
  const login = await page.evaluate(async seg => {
    const r = await fetch(API_AREA_RESTRITA, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ acao: "loginRobo", segredo: seg }), redirect: "follow" });
    return r.json();
  }, segredo);
  if (!login.ok) throw new Error("Login do robô recusado: " + login.erro);
  await page.evaluate(l => {
    sessionStorage.setItem("saga-sessao", JSON.stringify({ token: l.token, nome: l.nome, perfil: "DAPE" }));
    sessionStorage.setItem("saga-etapas-aviso", "1");   // o robô não precisa do aviso de etapas na tela
  }, login);

  // 2) recarrega já logado e espera o SAGA terminar de carregar
  await page.reload({ waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => typeof BASE_GERAL !== "undefined" && BASE_GERAL.length > 0 &&
    typeof window.enviarPacotesDeRelatorios === "function" && typeof window.apiAreaRestrita === "function", null, { timeout: 180000 });

  // 3) gera e envia tudo
  page.on("console", m => { if (m.text().startsWith("[pacotes]")) log(m.text()); });
  const r = await page.evaluate(f => window.enviarPacotesDeRelatorios({ alvo: "todos", modo: "enviar", automatico: true, forcar: f }), forcar);
  if (r && r.pulado) log(`Sem envio hoje: ${r.motivo}.`);
  return r;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.SAGA_URL, segredo = process.env.SAGA_ROBO_SEGREDO;
  const forcar = String(process.env.SAGA_FORCAR || "").toLowerCase() === "sim" || process.env.SAGA_FORCAR === "true";
  if (!url || !segredo) { console.error("Faltam SAGA_URL e/ou SAGA_ROBO_SEGREDO."); process.exit(2); }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, locale: "pt-BR", timezoneId: "America/Cuiaba" });
  page.setDefaultTimeout(600000);
  try {
    const r = await executarRobo(page, { url, segredo, forcar });
    console.log(JSON.stringify(r.resumo || r, null, 2));
    process.exitCode = r.ok ? 0 : 1;
  } catch (e) {
    console.error(e); process.exitCode = 1;
  } finally { await browser.close(); }
}
