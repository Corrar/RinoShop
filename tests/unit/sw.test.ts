/**
 * Service worker (public/sw.js) rodando num ambiente de mentira: a página offline tem de
 * continuar com CSS/JS depois de muitos arquivos novos entrarem no cache (vários deploys).
 */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const ORIGIN = "https://vitraa.test";
const SOURCE = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

class FakeCache {
  entries = new Map<string, Response>();
  constructor(private net: (url: string) => Promise<Response>) {}
  private url(r: string | Request) {
    return new URL(typeof r === "string" ? r : r.url, ORIGIN).href;
  }
  async match(r: string | Request) {
    return this.entries.get(this.url(r))?.clone();
  }
  async put(r: string | Request, res: Response) {
    const u = this.url(r);
    this.entries.delete(u); // regravar vai para o fim, como no navegador
    this.entries.set(u, res.clone());
  }
  async add(r: string) {
    const res = await this.net(this.url(r));
    if (!res.ok) throw new TypeError("bad response");
    await this.put(r, res);
  }
  async delete(r: string | Request) {
    return this.entries.delete(this.url(r));
  }
  async keys() {
    return [...this.entries.keys()].map((u) => new Request(u));
  }
}

function setup(offlineHtml: { ok: boolean; body: string }) {
  let online = true;
  const net = async (url: string) => {
    if (!online) throw new TypeError("Failed to fetch");
    const path = new URL(url, ORIGIN).pathname;
    if (path === "/offline") return new Response(offlineHtml.body, { status: offlineHtml.ok ? 200 : 500, headers: { "Content-Type": "text/html" } });
    // resposta da mesma origem, como o navegador entrega ao service worker
    return Object.defineProperty(new Response(`conteúdo de ${path}`, { status: 200 }), "type", { value: "basic" });
  };
  const store = new Map<string, FakeCache>();
  const caches = {
    async open(name: string) {
      if (!store.has(name)) store.set(name, new FakeCache(net));
      return store.get(name)!;
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name: string) {
      return store.delete(name);
    },
    async match(r: string | Request, opts?: { cacheName?: string }) {
      const names = opts?.cacheName ? [opts.cacheName] : [...store.keys()];
      for (const n of names) {
        const hit = await store.get(n)?.match(r);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = {
    location: new URL(ORIGIN),
    registration: { navigationPreload: null, showNotification: async () => {} },
    clients: { claim: async () => {}, matchAll: async () => [] },
    skipWaiting: async () => {},
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
  };
  // o sw.js usa fetch(url) com caminho relativo, como no navegador
  const fetchFn = (r: string | Request) => net(typeof r === "string" ? new URL(r, ORIGIN).href : r.url);
  runInNewContext(SOURCE, { self, caches, fetch: fetchFn, Response, Request, URL, Promise, Set, console });

  async function lifecycle(type: "install" | "activate") {
    const waits: Promise<unknown>[] = [];
    handlers[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
  }
  async function request(path: string, mode: "navigate" | "no-cors" = "no-cors") {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    const req = new Request(`${ORIGIN}${path}`);
    handlers.fetch({
      request: { url: req.url, method: "GET", mode },
      preloadResponse: Promise.resolve(undefined),
      respondWith: (p: Promise<Response>) => (answer = p),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    });
    const res = answer ? await answer.catch(() => null) : null;
    // espera gravar no cache e o trim de cada pedido, um por vez
    await Promise.all(waits);
    return res;
  }
  return { lifecycle, request, goOffline: () => (online = false) };
}

const HTML = `<html><head><link rel="stylesheet" href="/_next/static/css/offline.css"><script src="/_next/static/chunks/offline.js"></script></head></html>`;

describe("service worker: página offline", () => {
  it("continua com CSS e JS depois de centenas de arquivos novos no cache", async () => {
    const sw = setup({ ok: true, body: HTML });
    await sw.lifecycle("install");
    await sw.lifecycle("activate");
    // vários deploys: cada um traz arquivos com hash novos
    for (let i = 0; i < 400; i++) await sw.request(`/_next/static/chunks/deploy-${i}.js`);
    sw.goOffline();
    const page = await sw.request("/qualquer", "navigate");
    expect(await page?.text()).toBe(HTML);
    expect((await sw.request("/_next/static/css/offline.css"))?.ok).toBe(true);
    expect((await sw.request("/_next/static/chunks/offline.js"))?.ok).toBe(true);
  });

  it("se a página offline falhar no install, a instalação falha (e é tentada de novo)", async () => {
    const sw = setup({ ok: false, body: "erro" });
    await expect(sw.lifecycle("install")).rejects.toThrow();
  });
});
