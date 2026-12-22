/* =====================================================
   sw.js — SAGA funciona sem internet (item D)

   Estratégia "rede primeiro, cópia guardada depois":
   • com internet: busca tudo normalmente e guarda uma cópia
   • sem internet: entrega a última cópia guardada
     (página, estilos, scripts e as planilhas em CSV)
   Pedidos ao Apps Script (login, solicitações) nunca são
   guardados: precisam de internet.
===================================================== */
const CACHE = "saga-v27-14";

self.addEventListener("install", e => { self.skipWaiting(); });

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("saga-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function guardavel(req) {
  if (req.method !== "GET") return false;
  const u = new URL(req.url);
  if (u.hostname === "script.google.com" || u.hostname.endsWith("script.googleusercontent.com")) return false;
  return u.origin === self.location.origin ||
    (u.hostname === "docs.google.com" && /\/export|\/pub/.test(u.pathname)) ||
    u.hostname === "cdnjs.cloudflare.com" || u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (!guardavel(req)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const resp = await fetch(req);
      if (resp && (resp.ok || resp.type === "opaque")) cache.put(req, resp.clone());
      return resp;
    } catch (err) {
      const guardada = await cache.match(req, { ignoreSearch: false }) ||
                       (req.mode === "navigate" ? await cache.match("./") || await cache.match("./index.html") : null);
      if (guardada) return guardada;
      throw err;
    }
  })());
});
