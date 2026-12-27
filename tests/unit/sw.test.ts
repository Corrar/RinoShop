/**
 * Service worker (public/sw.js) rodando num ambiente de mentira: a página offline tem de
 * continuar com CSS/JS depois de muitos arquivos novos entrarem no cache (vários deploys),
 * e o toque num aviso não pode recarregar o painel com a impressora no meio de um papel.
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

describe("service worker: toque num aviso", () => {
  const ORDER = "/painel/pedidos?pedido=abc12345";
  type Ask = { type: string; path: string };

  /** `page`: a janela aberta. `answers`: ela tem o código que abre o endereço sozinha */
  async function tap({ page = "/painel/pedidos", url = ORDER, printing = false, answers = true, locks = true }: { page?: string | null; url?: string; printing?: boolean; answers?: boolean; locks?: boolean }) {
    const did: string[] = [];
    const client = {
      url: `${ORIGIN}${page}`,
      focus: async () => (did.push("focus"), client),
      navigate: async (to: string) => void did.push(`navigate ${to}`),
      postMessage: (m: Ask, [port]: MessagePort[]) => {
        did.push(`${m.type} ${m.path}`);
        if (answers) port.postMessage(true);
      },
    };
    const handlers: Record<string, (e: unknown) => void> = {};
    const self = {
      location: new URL(ORIGIN),
      navigator: locks ? { locks: { query: async () => ({ held: printing ? [{ name: "vitraa-impressora", mode: "exclusive" }] : [{ name: "outra", mode: "exclusive" }] }) } } : {},
      clients: { matchAll: async () => (page === null ? [] : [client]), openWindow: async (to: string) => void did.push(`openWindow ${to}`) },
      addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    };
    // página calada: não precisa esperar o segundo inteiro
    runInNewContext(SOURCE, { self, URL, Promise, Set, MessageChannel, setTimeout: (f: () => void, ms: number) => setTimeout(f, answers ? ms : 0), console });
    const waits: Promise<unknown>[] = [];
    handlers.notificationclick({ notification: { close: () => {}, data: { url } }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    return did;
  }

  it("sem janela aberta, abre uma; com o painel aberto e nada imprimindo, foca e vai para o pedido", async () => {
    expect(await tap({ page: null })).toEqual([`openWindow ${ORDER}`]);
    expect((await tap({})).sort()).toEqual(["focus", `navigate ${ORDER}`]);
    expect((await tap({ locks: false })).sort()).toEqual(["focus", `navigate ${ORDER}`]);
    expect((await tap({ page: "/pedido/xyz", url: "/pedido/xyz?t=1" })).sort()).toEqual(["focus", "navigate /pedido/xyz?t=1"]);
  });

  it("app do motoboy: aproveita a janela aberta em outra aba dele, mas nunca a do cadastro público (/motoboys)", async () => {
    const url = "/motoboy/entregas";
    expect((await tap({ page: "/motoboy/ganhos", url })).sort()).toEqual(["focus", `navigate ${url}`]);
    expect(await tap({ page: "/motoboys/meu", url })).toEqual([`openWindow ${url}`]);
    expect(await tap({ page: "/", url })).toEqual([`openWindow ${url}`]);
  });

  it("papel saindo: não recarrega (cortaria a impressão); a própria página abre o pedido", async () => {
    expect((await tap({ printing: true })).sort()).toEqual(["focus", `vitraa:abrir ${ORDER}`]);
    // endereço completo também chega como caminho
    expect((await tap({ printing: true, page: "/painel/produtos", url: `${ORIGIN}${ORDER}` })).sort()).toEqual(["focus", `vitraa:abrir ${ORDER}`]);
  });

  it("papel saindo numa página que não responde (aberta antes desta versão): recarrega, como antes", async () => {
    expect((await tap({ printing: true, answers: false })).sort()).toEqual(["focus", `navigate ${ORDER}`, `vitraa:abrir ${ORDER}`]);
  });
});

describe("service worker: ícone do aviso", () => {
  const icon = async (url?: string) => {
    let shown = "";
    const handlers: Record<string, (e: unknown) => void> = {};
    const self = { location: new URL(ORIGIN), registration: { showNotification: async (_t: string, o: { icon: string }) => void (shown = o.icon) }, addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) };
    runInNewContext(SOURCE, { self, URL, Promise, Set, console });
    handlers.push({ data: { json: () => ({ title: "Entrega para você", url }) }, waitUntil: () => {} });
    return shown;
  };
  it("o do app do motoboy leva a moto; os outros, a etiqueta", async () => {
    expect(await icon("/motoboy/entregas")).toBe("/icons/motoboy/icon-192.png");
    for (const u of ["/motoboys/meu", "/painel/pedidos", undefined]) expect(await icon(u)).toBe("/icons/icon-192.png");
  });
});
