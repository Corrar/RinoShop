/* RinoShop — service worker
 * - Página /offline guardada para quando a internet cai (nada de tela do Chrome).
 * - Arquivos estáticos com hash (/_next/static) e ilustrações (/emoji, /icons)
 *   em cache para abrir mais rápido.
 * - Páginas e dados NUNCA vão para o cache (podem ter dados da conta).
 */
const VERSION = "rs-v6";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
const OFFLINE_URL = "/offline";
/** a página offline é atualizada (com o CSS/JS do deploy atual) no máximo uma vez por dia */
const OFFLINE_MAX_AGE = 24 * 60 * 60 * 1000;
const OFFLINE_AT = "/__offline-at";

/**
 * Guarda a página /offline e o CSS/JS que ela usa no cache SHELL, que o trim() não toca:
 * os arquivos da página offline nunca são empurrados para fora por arquivos de deploys novos.
 */
async function precacheOffline() {
  const res = await fetch(OFFLINE_URL, { cache: "reload" });
  // sem a página offline a instalação falha e o navegador tenta de novo na próxima visita
  if (!res.ok) throw new Error(`offline ${res.status}`);
  const html = await res.clone().text();
  const urls = new Set();
  for (const m of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"?#]+)"/g)) urls.add(m[1]);
  urls.add("/icons/icon-192.png");
  urls.add("/icons/logo-mark.png");
  urls.add("/emoji/1f6f5.webp");
  const shell = await caches.open(SHELL);
  await Promise.all([...urls].map((u) => shell.add(u).catch(() => {})));
  await shell.put(OFFLINE_URL, res);
  await shell.put(OFFLINE_AT, new Response(String(Date.now())));
  // arquivos de uma página offline antiga (deploy anterior) saem do SHELL
  const keep = new Set([...urls, OFFLINE_URL, OFFLINE_AT].map((u) => new URL(u, self.location.origin).href));
  for (const k of await shell.keys()) if (!keep.has(k.url)) await shell.delete(k);
}

/** O sw.js é o mesmo entre deploys: renova a página offline de tempos em tempos, com rede */
let offlineCheckedAt = 0;
async function refreshOfflineIfOld() {
  if (Date.now() - offlineCheckedAt < 60 * 60 * 1000) return;
  offlineCheckedAt = Date.now();
  const at = await caches.match(OFFLINE_AT, { cacheName: SHELL });
  const age = at ? Date.now() - Number(await at.text()) : Infinity;
  if (age > OFFLINE_MAX_AGE) await precacheOffline();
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
          const res = preload || (await fetch(req));
          event.waitUntil(refreshOfflineIfOld().catch(() => {}));
          return res;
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
        // os arquivos da página offline ficam no SHELL
        const hit = (await cache.match(req)) || (await caches.match(req, { cacheName: SHELL }));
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
  const title = data.title || "Pedido novo no Vitraa";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "Abra o painel para ver.",
      tag: data.tag || "rinoshop-order",
      // aviso de rotina (lembrete semanal) não toca de novo ao substituir o anterior
      renotify: !data.calm,
      // aviso do lojista fica na tela até ele ver; o do cliente some como um aviso comum
      requireInteraction: !data.quiet,
      vibrate: data.calm ? [100] : [200, 100, 200, 100, 400],
      // aviso de entrega leva a moto do app do motoboy; os outros, a etiqueta
      icon: String(data.url || "").startsWith("/motoboy/") ? "/icons/motoboy/icon-192.png" : "/icons/icon-192.png",
      // no topo do Android só a transparência conta: imagem cheia vira um quadrado branco
      badge: "/icons/badge-96.png",
      data: { url: data.url || "/painel/pedidos" },
    }),
  );
});

// O navegador trocou a inscrição sozinho: o painel inscreve de novo na próxima abertura
self.addEventListener("pushsubscriptionchange", () => {});

/** Tem papel saindo neste aparelho? A trava é a da impressora (src/components/painel/printer/device.ts) */
async function printing() {
  const locks = self.navigator && self.navigator.locks;
  return Boolean(locks) && (await locks.query()).held.some((l) => l.name === "vitraa-impressora");
}

/** Pede para a própria página abrir o endereço, sem recarregar. false = não respondeu (é de antes deste service worker) */
function openInPage(client, url) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const answer = (ok) => {
      port1.close();
      resolve(ok);
    };
    port1.onmessage = () => answer(true);
    setTimeout(() => answer(false), 1000);
    const to = new URL(url, self.location.origin);
    client.postMessage({ type: "vitraa:abrir", path: to.pathname + to.search }, [port2]);
  });
}

/** Aviso destas áreas aproveita a janela aberta em qualquer tela delas. Com a barra: /motoboys é outra área */
const AREAS = ["/painel", "/motoboy/"];

// Toque na notificação: foca uma aba da mesma área (painel, app do motoboy ou o pedido) ou abre uma
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/painel/pedidos";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const path = new URL(url, self.location.origin).pathname;
      const area = AREAS.find((a) => path.startsWith(a)) || path;
      for (const c of list) {
        if (new URL(c.url).pathname.startsWith(area) && "focus" in c) {
          const focused = c.focus();
          // navigate() recarrega a página, e no meio de um papel isso corta a impressão
          const opened = await printing().then((yes) => yes && openInPage(c, url)).catch(() => false);
          if (!opened) c.navigate(url).catch(() => {});
          return focused;
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
