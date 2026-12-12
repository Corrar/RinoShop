/* RinoShop — service worker
 * - Página /offline guardada para quando a internet cai (nada de tela do Chrome).
 * - Arquivos estáticos com hash (/_next/static) e ilustrações (/emoji, /icons)
 *   em cache para abrir mais rápido.
 * - Páginas e dados NUNCA vão para o cache (podem ter dados da conta).
 */
const VERSION = "rs-v3";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const OFFLINE_URL = "/offline";

async function precacheOffline() {
  const cache = await caches.open(SHELL);
  const res = await fetch(OFFLINE_URL, { cache: "reload" });
  if (!res.ok) return;
  await cache.put(OFFLINE_URL, res.clone());
  // CSS/JS que a página offline usa, para ela abrir sem rede
  const html = await res.text();
  const urls = new Set();
  for (const m of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"?#]+)"/g)) urls.add(m[1]);
  urls.add("/icons/icon-192.png");
  urls.add("/icons/logo-mark.png");
  urls.add("/emoji/1f6f5.webp");
  const assets = await caches.open(ASSETS);
  await Promise.all([...urls].map((u) => assets.add(u).catch(() => {})));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheOffline().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

/** Cada deploy gera arquivos novos: guarda no máximo MAX_ASSETS (descarta os mais antigos) */
const MAX_ASSETS = 250;
async function trim() {
  const cache = await caches.open(ASSETS);
  const keys = await cache.keys();
  if (keys.length <= MAX_ASSETS) return;
  await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).map((k) => cache.delete(k)));
}

function isCacheableAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/emoji/") ||
    url.pathname.startsWith("/icons/")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // navegação: sempre rede; sem rede, a página offline
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preload = await event.preloadResponse;
          if (preload) return preload;
          return await fetch(req);
        } catch {
          const cached = await caches.match(OFFLINE_URL, { cacheName: SHELL });
          return cached || new Response("Sem conexão", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  // estáticos: cache primeiro (os de /_next/static têm hash, nunca mudam)
  if (isCacheableAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSETS);
        const hit = await cache.match(req);
        if (hit) {
          // /emoji e /icons não têm hash: devolve o do cache e atualiza por trás
          if (!url.pathname.startsWith("/_next/static/")) {
            event.waitUntil(
              fetch(req)
                .then((res) => (res.ok ? cache.put(req, res) : undefined))
                .catch(() => {}),
            );
          }
          return hit;
        }
        const res = await fetch(req);
        if (res.ok && res.type === "basic") event.waitUntil(cache.put(req, res.clone()).then(trim).catch(() => {}));
        return res;
      })(),
    );
  }
});

// Push do servidor: pedido novo (lojista) ou mudança de status do pedido (cliente)
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Pedido novo no PedeRino";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "Abra o painel para ver.",
      tag: data.tag || "rinoshop-order",
      renotify: true,
      // aviso do lojista fica na tela até ele ver; o do cliente some como um aviso comum
      requireInteraction: !data.quiet,
      vibrate: [200, 100, 200, 100, 400],
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/painel/pedidos" },
    }),
  );
});

// O navegador trocou a inscrição sozinho: o painel inscreve de novo na próxima abertura
self.addEventListener("pushsubscriptionchange", () => {});

// Toque na notificação: foca uma aba da mesma área (painel ou o pedido) ou abre uma
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/painel/pedidos";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const area = new URL(url, self.location.origin).pathname.startsWith("/painel") ? "/painel" : new URL(url, self.location.origin).pathname;
      for (const c of list) {
        if (new URL(c.url).pathname.startsWith(area) && "focus" in c) {
          c.navigate(url).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
