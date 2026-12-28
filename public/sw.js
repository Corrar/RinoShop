/* RinoShop — service worker
 * - Páginas do cliente que a pessoa já abriu (início, lojas, pedidos…) ficam guardadas no aparelho e
 *   abrem sem internet. Com internet a página vem sempre da rede: a guardada só entra quando a rede
 *   falha ou demora demais.
 * - As guardadas são de UMA conta: quando ela sai ou troca, todas somem. Painel, admin, equipe, login e
 *   motoboys nunca são guardados: só entra página com a marca `data-vitraa-conta` (offline-copy.tsx).
 * - Página /offline para o que não foi guardado (nada de tela do Chrome).
 * - Arquivos estáticos com hash (/_next/static), ilustrações (/emoji, /icons) e fotos das lojas
 *   em cache para abrir mais rápido.
 */
const VERSION = "rs-v7";
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;
/** o nome também é usado pela tela /offline (src/app/offline/saved-pages.ts) */
const PAGES = `${VERSION}-pages`;
const IMAGES = `${VERSION}-images`;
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
  // o CSS e o JS de uma página guardada ficam enquanto ela ficar: sem eles ela abriria quebrada
  const used = new Set();
  const pages = await caches.open(PAGES);
  for (const k of await pages.keys()) {
    const res = await pages.match(k);
    for (const u of ((res && res.headers.get(H_FILES)) || "").split(" ")) if (u) used.add(new URL(u, self.location.origin).href);
  }
  await Promise.all(keys.slice(0, keys.length - MAX_ASSETS).filter((k) => !used.has(k.url)).map((k) => cache.delete(k)));
}

/* --------------------------------------------------------------------------
   Páginas guardadas para abrir sem internet
   -------------------------------------------------------------------------- */

const H_SAVED = "x-vitraa-salvo"; // quando (ms)
const H_FILES = "x-vitraa-arquivos"; // CSS e JS que ela usa
const H_TITLE = "x-vitraa-titulo";
const H_CITY = "x-vitraa-cidade";
/** de quem são as páginas guardadas ("" = sem login) */
const ACCOUNT_AT = "/__conta";
const MAX_PAGES = 30;
const PAGE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
/** rede lenta: com uma cópia no aparelho, não deixa a pessoa olhando para a tela parada */
const SLOW_MS = 8000;
const MAX_IMAGES = 250;

const SAVED_PATH = /^\/(?:(?:buscar|cupons|favoritos|pedidos|perfil|ajuda)?|(?:categoria|loja|pedido|orcamento|matricula)\/[^/]+)$/;
const isSavedPath = (path) => SAVED_PATH.test(path);
/** pedido, orçamento e matrícula de quem não tem conta só abrem com o código do link (?t=) */
const NEEDS_TOKEN = /^\/(?:pedido|orcamento|matricula)\//;
const onlyParams = (url, ok) => [...url.searchParams.keys()].every((k) => ok.test(k));
/** O nome da cópia é o endereço limpo. Dados da conta e endereços são telas do Perfil, cada uma com a sua */
const pageKey = (url) => (url.pathname === "/perfil" && /^\?aba=(?:dados|enderecos)$/.test(url.search) ? url.pathname + url.search : url.pathname);
/** com ?from=… e afins a página pode vir diferente: quem guarda é o pedido da tela, com o endereço limpo */
const isSavedUrl = (url) => pageKey(url) !== url.pathname || (isSavedPath(url.pathname) && onlyParams(url, NEEDS_TOKEN.test(url.pathname) ? /^t$/ : /^$/));
/**
 * A cópia é do endereço limpo. Nas listas e no Perfil, filtro ou aba mostram outra coisa: só serve com o que não
 * muda a tela. Na loja, "pedir de novo" e "avaliar" precisam do servidor: a tela offline guarda o endereço e tenta de novo.
 */
const servesQuery = (url) =>
  pageKey(url) !== url.pathname ||
  (/^\/(?:loja|pedido|orcamento|matricula)\//.test(url.pathname)
    ? !["pedido", "avaliar", "mudar", "nota"].some((k) => url.searchParams.has(k))
    : onlyParams(url, /^(?:app|conta|from|origem|intro|t|utm_\w+|fbclid|gclid)$/));
/** o que muda rápido é guardado de novo antes */
const freshFor = (path) => (/^\/(?:pedidos|pedido|orcamento|matricula)/.test(path) ? 2 : 30) * 60 * 1000;

/** Uma gravação de cada vez: sair da conta no meio de uma não pode deixar página da conta antiga para trás */
let queue = Promise.resolve();
function inOrder(job) {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function savedAccount() {
  const hit = await caches.match(ACCOUNT_AT, { cacheName: PAGES });
  return hit ? hit.text() : null;
}

/** muda a cada troca de conta: a página pedida antes dela não manda mais no aparelho */
let accountTurn = 0;

/** Trocou a conta: nada do que era da anterior fica no aparelho */
async function settleAccount(account) {
  if ((await savedAccount()) === account) return;
  accountTurn++;
  await caches.delete(PAGES);
  await (await caches.open(PAGES)).put(ACCOUNT_AT, new Response(account));
}

/**
 * Guarda a página pronta (HTML inteiro, com a CSP da mesma resposta: o nonce dos scripts tem de bater).
 * `turn`: a pessoa abriu esta página, então a conta dela é a do aparelho, a menos que ele tenha trocado de conta
 * depois do pedido (rede lenta: a resposta de antes do "Sair" pode chegar depois). null = buscada por trás: não decide.
 */
async function savePage(path, res, turn) {
  if (!res.ok || res.redirected || !(res.headers.get("content-type") || "").includes("text/html")) return false;
  const html = await res.text();
  const mark = /data-vitraa-conta="([^"]*)" data-vitraa-cidade="([^"]*)"/.exec(html);
  // sem a marca não é página do cliente; e a loja que saiu do ar ou a página que falhou chegam com 200 no meio do envio
  if (!mark || !html.includes("</html>") || /NEXT_HTTP_ERROR_FALLBACK|NEXT_REDIRECT|data-dgst=/.test(html)) return false;
  const files = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s?#)<>]+\.(?:css|js|woff2)/g)].map((m) => m[0]))];
  const art = [...new Set([...html.matchAll(/["'(](\/(?:emoji|brand|icons)\/[\w.-]+\.(?:webp|png|jpg|svg)(?:\?[\w=.-]+)?)/g)].map((m) => m[1]))];

  // de quem é o aparelho primeiro, sem esperar os arquivos: numa rede parada a página da conta que saiu ficaria aqui
  if (turn !== null) await inOrder(() => (turn === accountTurn ? settleAccount(mark[1]) : undefined));
  if ((await savedAccount()) !== mark[1]) return false;

  // CSS e JS antes da página: guardada pela metade ela abriria quebrada
  const assets = await caches.open(ASSETS);
  await Promise.all(
    files.map(async (f) => {
      if (!(await assets.match(f)) && !(await caches.match(f, { cacheName: SHELL }))) await assets.add(f);
    }),
  );
  // desenhos: sem um deles a página ainda serve
  await Promise.all(art.map(async (f) => (await assets.match(f)) || assets.add(f).catch(() => {})));
  await cacheImages(ownArt(html));

  return inOrder(async () => {
    // a conta pode ter saído enquanto os arquivos baixavam
    if ((await savedAccount()) !== mark[1]) return false;
    const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", [H_SAVED]: String(Date.now()), [H_FILES]: [...files, ...art].join(" "), [H_CITY]: mark[2] });
    for (const h of ["content-security-policy", "permissions-policy", "referrer-policy", "x-content-type-options", "x-frame-options", "cross-origin-opener-policy"]) {
      const v = res.headers.get(h);
      if (v) headers.set(h, v);
    }
    const title = /<title>([^<]*)<\/title>/.exec(html);
    if (title) headers.set(H_TITLE, encodeURIComponent(title[1]));
    const pages = await caches.open(PAGES);
    await pages.delete(path); // regravar vai para o fim da fila de descarte
    await pages.put(path, new Response(html, { headers }));
    const keys = (await pages.keys()).filter((k) => new URL(k.url).pathname !== ACCOUNT_AT);
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PAGES)).map((k) => pages.delete(k)));
    return true;
  });
}

/** A cópia guardada, marcada com a hora em que foi salva (a página avisa a pessoa: offline-pill.tsx) */
async function savedPage(url) {
  if (!isSavedPath(url.pathname) || !servesQuery(url)) return null;
  const hit = await caches.match(pageKey(url), { cacheName: PAGES });
  if (!hit) return null;
  const at = Number(hit.headers.get(H_SAVED));
  if (!(Date.now() - at < PAGE_MAX_AGE)) {
    await (await caches.open(PAGES)).delete(pageKey(url));
    return null;
  }
  const html = (await hit.text()).replace("<html ", `<html data-salvo="${at}" `);
  return new Response(html, { headers: hit.headers });
}

/**
 * Busca por trás as páginas pedidas pela tela aberta, se a cópia já ficou velha ou é de outra cidade (`again`: busca
 * mesmo assim, o pedido mudou de situação). Devolve se todas estão guardadas.
 */
async function refreshPages({ paths, account, city, again }) {
  // service worker novo: o recado da conta foi para o anterior
  await inOrder(async () => ((await savedAccount()) === null ? settleAccount(account) : undefined));
  if ((await savedAccount()) !== account) return false;
  let all = true;
  for (const p of paths) {
    const url = new URL(p, self.location.origin);
    if (url.origin !== self.location.origin || !isSavedUrl(url)) continue;
    const path = pageKey(url);
    try {
      const old = await caches.match(path, { cacheName: PAGES });
      if (!again && old && Date.now() - Number(old.headers.get(H_SAVED)) < freshFor(path) && old.headers.get(H_CITY) === city) continue;
      // "purpose: prefetch": não é visita, a loja não conta de novo
      const res = await fetch(url.pathname + url.search, { headers: { Accept: "text/html", Purpose: "prefetch" }, credentials: "same-origin", cache: "no-store" });
      if (!(await savePage(path, res, null))) all = false;
    } catch {
      all = false; // sem rede: fica a cópia que já tinha
    }
  }
  return all;
}

/** a resposta das fotos varia pelo formato que o navegador aceita, e qualquer um deles serve */
const ANY_FORMAT = { ignoreVary: true };

async function cacheImages(urls) {
  const cache = await caches.open(IMAGES);
  for (const u of urls) {
    const url = new URL(u, self.location.origin);
    if (url.origin !== self.location.origin || url.pathname !== "/_next/image" || (await cache.match(url.href, ANY_FORMAT))) continue;
    try {
      const res = await fetch(url.href, { headers: { Accept: "image/webp,*/*" } });
      if (res.ok) await cache.put(url.href, res);
    } catch {
      /* sem ela a página ainda serve */
    }
  }
  await trimImages();
}

/** Os desenhos do próprio app passam pelo otimizador em vários tamanhos: basta um de cada (o menor que ainda fica nítido) */
function ownArt(html) {
  const best = new Map();
  for (const m of html.matchAll(/\/_next\/image\?url=(%2F_next%2Fstatic%2Fmedia%2F[^&"'\\\s]+)&(?:amp;)?w=(\d+)&(?:amp;)?q=(\d+)/g)) {
    const w = Number(m[2]);
    const had = best.get(m[1]);
    if (!had || (had.w < 256 ? w > had.w : w >= 256 && w < had.w)) best.set(m[1], { w, url: `/_next/image?url=${m[1]}&w=${w}&q=${m[3]}` });
  }
  return [...best.values()].map((b) => b.url);
}

/** Sem rede e sem este tamanho guardado: serve a mesma foto em outro tamanho */
async function sameImage(cache, url) {
  const src = url.searchParams.get("url");
  const key = (await cache.keys()).find((k) => new URL(k.url).searchParams.get("url") === src);
  return key ? cache.match(key, ANY_FORMAT) : undefined;
}

async function trimImages() {
  const cache = await caches.open(IMAGES);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_IMAGES)).map((k) => cache.delete(k)));
}

self.addEventListener("message", (event) => {
  const m = event.data;
  if (!m || typeof m !== "object") return;
  if (m.type === "vitraa:conta" && typeof m.account === "string") event.waitUntil(inOrder(() => settleAccount(m.account)));
  if (m.type === "vitraa:guardar" && Array.isArray(m.paths))
    event.waitUntil(
      refreshPages({ paths: m.paths.slice(0, 10).map(String), account: String(m.account || ""), city: String(m.city || ""), again: m.again === true }).then((all) => {
        const [port] = event.ports || [];
        if (port) port.postMessage(all);
        return cacheImages((m.images || []).slice(0, 60).map(String));
      }),
    );
});

async function navigate(event, url) {
  const saves = isSavedPath(url.pathname);
  const turn = accountTurn;
  const network = (async () => {
    const res = (await event.preloadResponse) || (await fetch(event.request));
    event.waitUntil(refreshOfflineIfOld().catch(() => {}));
    if (isSavedUrl(url) && res.ok) event.waitUntil(savePage(pageKey(url), res.clone(), turn).catch(() => {}));
    return res;
  })();
  // servidor fora do ar conta como sem rede, se houver cópia
  const settled = network.then(
    (res) => (res.status >= 502 && res.status <= 504 ? { down: res } : { res }),
    () => ({ down: null }),
  );
  let slow;
  const first = saves ? await Promise.race([settled, new Promise((r) => (slow = setTimeout(() => r(null), SLOW_MS)))]) : await settled;
  clearTimeout(slow);
  if (first && first.res) return first.res;
  const saved = await savedPage(url).catch(() => null);
  if (saved) {
    // a resposta que ainda vem chega a tempo de atualizar a cópia
    event.waitUntil(settled);
    return saved;
  }
  const last = first || (await settled);
  if (last.res || last.down) return last.res || last.down;
  const offline = await caches.match(OFFLINE_URL, { cacheName: SHELL });
  return offline || new Response("Sem conexão", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function isCacheableAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/emoji/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname.startsWith("/icons/")
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // navegação: rede primeiro; sem ela, a página guardada; sem página guardada, a tela offline
  if (req.mode === "navigate") {
    event.respondWith(navigate(event, url));
    return;
  }

  // fotos das lojas: o arquivo enviado tem nome único e nunca muda
  if (url.pathname === "/_next/image") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(IMAGES);
        const hit = await cache.match(req, ANY_FORMAT);
        if (hit) return hit;
        const res = await fetch(req).catch(async (e) => {
          const other = await sameImage(cache, url);
          if (other) return other;
          throw e;
        });
        if (res.ok && res.type === "basic") event.waitUntil(cache.put(req, res.clone()).then(trimImages).catch(() => {}));
        return res;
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
          // /emoji, /brand e /icons não têm hash: devolve o do cache e atualiza por trás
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
