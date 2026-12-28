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
  /** Accept de quem gravou: com "Vary: Accept" na resposta, só serve para o mesmo (como no navegador) */
  accept = new Map<string, string | null>();
  private asks(r: string | Request) {
    return typeof r === "string" ? null : r.headers.get("accept");
  }
  async match(r: string | Request, opts?: { ignoreVary?: boolean }) {
    const res = this.entries.get(this.url(r));
    if (res?.headers.get("vary") === "Accept" && !opts?.ignoreVary && this.accept.get(this.url(r)) !== this.asks(r)) return undefined;
    return res?.clone();
  }
  async put(r: string | Request, res: Response) {
    const u = this.url(r);
    this.accept.set(u, this.asks(r));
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
  runInNewContext(SOURCE, { self, caches, fetch: fetchFn, Response, Request, Headers, URL, Promise, Set, Date, setTimeout, clearTimeout, console });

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

/* ---------- páginas guardadas para abrir sem internet ---------- */

type Page = { account?: string | null; city?: string; body?: string; status?: number };

/** Service worker com um site de mentira: `site` diz o que cada endereço responde agora */
function app() {
  const site = new Map<string, Page>();
  const state = { online: true, slow: false, now: 1_800_000_000_000 };
  const asked: string[] = [];
  let release = () => {};
  const html = (path: string, p: Page) =>
    `<html lang="pt-BR"><head><title>${path} · Vitraa</title><script src="/_next/static/chunks/${path.replace(/\W/g, "_")}.js"></script></head><body>` +
    (p.account === null ? "" : `<span hidden="" data-vitraa-conta="${p.account ?? ""}" data-vitraa-cidade="${p.city ?? "a"}"></span>`) +
    `${p.body ?? "conteúdo"}</body></html>`;
  const net = async (url: string) => {
    if (!state.online) throw new TypeError("Failed to fetch");
    if (state.slow) await new Promise<void>((ok) => (release = ok));
    const path = new URL(url, ORIGIN).pathname;
    asked.push(path + new URL(url, ORIGIN).search);
    if (path === "/offline") return new Response("tela offline", { headers: { "Content-Type": "text/html" } });
    // pedido de quem não tem conta: sem o código do link não abre
    const p = site.get(path + new URL(url, ORIGIN).search) ?? site.get(path);
    if (p) return new Response(html(path, p), { status: p.status ?? 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "script-src 'nonce-abc'" } });
    return Object.defineProperty(new Response("arquivo", { headers: path === "/_next/image" ? { Vary: "Accept" } : {} }), "type", { value: "basic" });
  };
  const store = new Map<string, FakeCache>();
  const caches = {
    open: async (n: string) => store.get(n) ?? (store.set(n, new FakeCache(net)), store.get(n)!),
    keys: async () => [...store.keys()],
    delete: async (n: string) => store.delete(n),
    match: async (r: string | Request, o: { cacheName: string }) => store.get(o.cacheName)?.match(r),
  };
  const handlers: Record<string, (e: unknown) => void> = {};
  const self = { location: new URL(ORIGIN), registration: {}, clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (t: string, fn: (e: unknown) => void) => (handlers[t] = fn) };
  class FakeDate extends Date {
    static now() {
      return state.now;
    }
  }
  runInNewContext(SOURCE, {
    self, caches, Response, Request, Headers, URL, Promise, Set, console, clearTimeout,
    Date: FakeDate,
    // a espera da rede lenta passa na hora
    setTimeout: (f: () => void) => setTimeout(f, state.slow ? 0 : 1_000),
    fetch: (r: string | Request) => net(typeof r === "string" ? new URL(r, ORIGIN).href : r.url),
  });
  const settle = async (waits: Promise<unknown>[]) => {
    for (let i = 0; i < waits.length; i++) await waits[i];
  };
  return {
    site, state, asked, store,
    async install() {
      const waits: Promise<unknown>[] = [];
      handlers.install({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
      await settle(waits);
    },
    async open(path: string, meanwhile?: () => Promise<void>) {
      const waits: Promise<unknown>[] = [];
      let answer!: Promise<Response>;
      handlers.fetch({
        request: { url: `${ORIGIN}${path}`, method: "GET", mode: "navigate" },
        preloadResponse: Promise.resolve(undefined),
        respondWith: (p: Promise<Response>) => (answer = p),
        waitUntil: (p: Promise<unknown>) => waits.push(p),
      });
      const res = await answer;
      const body = await res.text();
      await meanwhile?.();
      release();
      await settle(waits);
      return { body, status: res.status, csp: res.headers.get("content-security-policy") };
    },
    async asset(path: string, accept?: string) {
      const waits: Promise<unknown>[] = [];
      let answer!: Promise<Response>;
      handlers.fetch({ request: new Request(`${ORIGIN}${path}`, accept ? { headers: { accept } } : {}), respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) });
      const res = await answer.catch(() => null);
      await settle(waits);
      return res && res.text();
    },
    async tell(data: unknown) {
      const waits: Promise<unknown>[] = [];
      const replies: unknown[] = [];
      handlers.message({ data, ports: [{ postMessage: (m: unknown) => replies.push(m) }], waitUntil: (p: Promise<unknown>) => waits.push(p) });
      await settle(waits);
      return replies[0];
    },
  };
}

describe("service worker: abrir sem internet", () => {
  it("a página do cliente já aberta abre sem rede, com a CSP dela e a hora em que foi salva", async () => {
    const a = app();
    await a.install();
    a.site.set("/loja/x", { body: "cardápio" });
    expect((await a.open("/loja/x")).body).not.toContain("data-salvo");
    a.state.online = false;
    const got = await a.open("/loja/x?origem=qr");
    expect(got.body).toContain("cardápio");
    expect(got.body).toContain(`<html data-salvo="${a.state.now}" lang`);
    expect(got.csp).toBe("script-src 'nonce-abc'");
    expect((await a.open("/loja/nunca-aberta")).body).toBe("tela offline");
  });

  it("os desenhos da página são guardados junto, mesmo sem ela ter aparecido na tela", async () => {
    const a = app();
    a.site.set("/pedidos", { body: `<img src="/brand/rino.png"><img src="/emoji/1f355.webp"><img src="/icons/selos.webp?v=2"><img src="https://outro.test/emoji/x.png">` });
    await a.tell({ type: "vitraa:conta", account: "" });
    await a.tell({ type: "vitraa:guardar", paths: ["/pedidos"], account: "", city: "a" });
    const files = (await a.store.get("rs-v7-assets")!.keys()).map((k) => k.url);
    expect(files).toContain(`${ORIGIN}/brand/rino.png`);
    expect(files).toContain(`${ORIGIN}/emoji/1f355.webp`);
    expect(files).toContain(`${ORIGIN}/icons/selos.webp?v=2`);
    expect(files).toHaveLength(4);
  });

  it("desenho do app: guarda um tamanho de cada, que serve para os outros; foto nunca vista continua falhando", async () => {
    const a = app();
    const img = (file: string, w: number) => `/_next/image?url=${encodeURIComponent(file)}&w=${w}&q=75`;
    const art = "/_next/static/media/rino.abc.png";
    a.site.set("/pedidos", { body: `<img srcset="${[64, 128, 384, 1080].map((w) => img(art, w).replace(/&/g, "&amp;") + ` ${w}w`).join(", ")}">` });
    await a.tell({ type: "vitraa:conta", account: "" });
    await a.tell({ type: "vitraa:guardar", paths: ["/pedidos"], account: "", city: "a" });
    expect((await a.store.get("rs-v7-images")!.keys()).map((k) => new URL(k.url).searchParams.get("w"))).toEqual(["384"]);
    a.state.online = false;
    expect(await a.asset(img(art, 128))).toBe("arquivo");
    expect(await a.asset(img("https://fotos.test/x.webp", 128))).toBeNull();
  });

  it("com rede, a página vem sempre da rede", async () => {
    const a = app();
    a.site.set("/", { body: "ontem" });
    await a.open("/");
    a.site.set("/", { body: "hoje" });
    expect((await a.open("/")).body).toContain("hoje");
  });

  it("painel, admin, login e página sem a marca nunca são guardados", async () => {
    const a = app();
    await a.install();
    for (const p of ["/painel/pedidos", "/admin", "/entrar", "/equipe", "/motoboys", "/loja/x/avaliar"]) a.site.set(p, { account: "u1" });
    a.site.set("/perfil", { account: null });
    for (const p of a.site.keys()) await a.open(p);
    await a.tell({ type: "vitraa:guardar", paths: [...a.site.keys()], account: "u1", city: "a" });
    a.state.online = false;
    for (const p of a.site.keys()) expect((await a.open(p)).body, p).toBe("tela offline");
  });

  it("erro, loja fora do ar e resposta pela metade não entram no lugar da cópia boa", async () => {
    const a = app();
    a.site.set("/loja/x", { body: "boa" });
    await a.open("/loja/x");
    for (const bad of [{ status: 500 }, { body: "NEXT_HTTP_ERROR_FALLBACK;404" }, { body: '<template data-dgst="1"></template>' }]) {
      a.site.set("/loja/x", bad);
      await a.open("/loja/x");
    }
    a.state.online = false;
    expect((await a.open("/loja/x")).body).toContain("boa");
  });

  it("servidor fora do ar: mostra a cópia; sem cópia, o erro dele", async () => {
    const a = app();
    a.site.set("/cupons", { body: "boa" });
    await a.open("/cupons");
    a.site.set("/cupons", { status: 503 });
    a.site.set("/pedidos", { status: 503 });
    expect((await a.open("/cupons")).body).toContain("boa");
    expect((await a.open("/pedidos")).status).toBe(503);
  });

  it("rede lenta demais: mostra a cópia, e a resposta que chega depois atualiza a cópia", async () => {
    const a = app();
    a.site.set("/", { body: "antiga" });
    await a.open("/");
    a.site.set("/", { body: "nova" });
    a.state.slow = true;
    expect((await a.open("/")).body).toContain("antiga");
    a.state.slow = false;
    a.state.online = false;
    expect((await a.open("/")).body).toContain("nova");
  });

  it("saiu ou trocou de conta: nada da conta anterior fica no aparelho", async () => {
    const a = app();
    await a.install();
    a.site.set("/pedidos", { account: "u1", body: "pedidos da u1" });
    await a.open("/pedidos");
    await a.tell({ type: "vitraa:conta", account: "" });
    a.state.online = false;
    expect((await a.open("/pedidos")).body).toBe("tela offline");
    a.state.online = true;
    await a.open("/pedidos");
    // a página aberta agora é de outra pessoa, sem recado nenhum
    a.site.set("/", { account: "u2" });
    await a.open("/");
    a.state.online = false;
    expect((await a.open("/pedidos")).body).toBe("tela offline");
  });

  it("página buscada por trás que ainda é da conta que saiu não é guardada", async () => {
    const a = app();
    await a.install();
    a.site.set("/pedidos", { account: "u1" });
    await a.tell({ type: "vitraa:conta", account: "" });
    await a.tell({ type: "vitraa:guardar", paths: ["/pedidos"], account: "", city: "a" });
    a.state.online = false;
    expect((await a.open("/pedidos")).body).toBe("tela offline");
  });

  it("rede lenta: a resposta pedida antes do Sair chega depois e não traz a conta de volta", async () => {
    const a = app();
    await a.install();
    a.site.set("/pedidos", { account: "u1", body: "pedidos da u1" });
    await a.open("/pedidos");
    a.state.slow = true;
    await a.open("/pedidos", async () => {
      await a.tell({ type: "vitraa:conta", account: "" });
      await a.tell({ type: "vitraa:conta", account: "u2" });
    });
    a.state.slow = false;
    a.site.set("/cupons", { account: "u2" });
    expect(await a.tell({ type: "vitraa:guardar", paths: ["/cupons"], account: "u2", city: "a" })).toBe(true);
    a.state.online = false;
    expect((await a.open("/pedidos")).body).toBe("tela offline");
    expect((await a.open("/cupons")).body).toContain("data-salvo");
  });

  it("service worker novo, que não ouviu de quem é a conta: guarda do mesmo jeito; de outra conta, nem busca", async () => {
    const a = app();
    a.site.set("/cupons", { account: "u1" });
    expect(await a.tell({ type: "vitraa:guardar", paths: ["/cupons"], account: "u1", city: "a" })).toBe(true);
    const before = a.asked.length;
    expect(await a.tell({ type: "vitraa:guardar", paths: ["/cupons"], account: "u9", city: "b" })).toBe(false);
    expect(a.asked).toHaveLength(before);
  });

  it("avisa quando nem tudo foi guardado", async () => {
    const a = app();
    a.site.set("/cupons", {});
    a.site.set("/pedidos", { status: 500 });
    expect(await a.tell({ type: "vitraa:guardar", paths: ["/cupons", "/pedidos"], account: "", city: "a" })).toBe(false);
  });

  it("pedido de quem não tem conta: guardado pelo link com o código, abre com ele", async () => {
    const a = app();
    a.site.set("/pedido/p1?t=abc", { body: "pedido 12" });
    a.site.set("/pedido/p1", { body: "NEXT_HTTP_ERROR_FALLBACK;404" });
    a.site.set("/pedido/p2?t=x", { body: "pedido 13" });
    await a.open("/pedido/p1?t=abc");
    await a.tell({ type: "vitraa:guardar", paths: ["/pedido/p2?t=x"], account: "", city: "a" });
    a.state.online = false;
    expect((await a.open("/pedido/p1?t=abc")).body).toContain("pedido 12");
    expect((await a.open("/pedido/p2?t=x")).body).toContain("pedido 13");
  });

  it("aba do Perfil, filtro das listas e “pedir de novo” não abrem a cópia do endereço limpo", async () => {
    const a = app();
    await a.install();
    for (const p of ["/perfil", "/favoritos", "/cupons", "/", "/loja/x"]) {
      a.site.set(p, {});
      await a.open(p);
    }
    a.state.online = false;
    for (const p of ["/perfil?aba=seguranca", "/favoritos?filtro=abertas", "/cupons?tipo=frete", "/?cat=pizza", "/loja/x?pedido=1&from=HOME", "/loja/x?avaliar=1"])
      expect((await a.open(p)).body, p).toBe("tela offline");
    for (const p of ["/?utm_source=insta&fbclid=1", "/loja/x?from=QR", "/loja/x?produto=9"]) expect((await a.open(p)).body, p).toContain("data-salvo");
  });

  it("dados da conta e endereços abrem sem internet, cada um com a sua cópia", async () => {
    const a = app();
    await a.install();
    a.site.set("/perfil", { body: "entrada" });
    a.site.set("/perfil?aba=dados", { body: "meu nome" });
    a.site.set("/perfil?aba=enderecos", { body: "minha rua" });
    await a.open("/perfil?aba=dados");
    await a.open("/perfil");
    await a.tell({ type: "vitraa:guardar", paths: ["/perfil?aba=enderecos"], account: "", city: "a" });
    a.state.online = false;
    expect((await a.open("/perfil")).body).toContain("entrada");
    expect((await a.open("/perfil?aba=dados")).body).toContain("meu nome");
    expect((await a.open("/perfil?aba=enderecos")).body).toContain("minha rua");
    expect((await a.open("/perfil?aba=dados&x=1")).body).toBe("tela offline");
  });

  it("foto já vista não é baixada de novo por causa do formato que cada pedido aceita", async () => {
    const a = app();
    const url = "/_next/image?url=%2Fuploads%2Fa.webp&w=128&q=75";
    await a.asset(url, "image/avif,image/webp");
    await a.tell({ type: "vitraa:guardar", paths: [], account: "", city: "a", images: [url] });
    await a.asset(url, "image/webp");
    expect(a.asked.filter((u) => u === url)).toHaveLength(1);
  });

  it("busca por trás só o que ficou velho ou é de outra cidade", async () => {
    const a = app();
    a.site.set("/cupons", { city: "a" });
    await a.tell({ type: "vitraa:conta", account: "" });
    const times = () => a.asked.filter((p) => p === "/cupons").length;
    const save = (city: string) => a.tell({ type: "vitraa:guardar", paths: ["/cupons"], account: "", city });
    await save("a");
    await save("a");
    expect(times()).toBe(1);
    a.state.now += 31 * 60_000;
    await save("a");
    expect(times()).toBe(2);
    await save("b");
    expect(times()).toBe(3);
  });

  it("busca com filtro não abre a tela de busca sem filtro", async () => {
    const a = app();
    await a.install();
    a.site.set("/buscar", {});
    await a.open("/buscar");
    a.state.online = false;
    expect((await a.open("/buscar?q=pizza")).body).toBe("tela offline");
    expect((await a.open("/buscar")).body).toContain("data-salvo");
  });

  it("cópia com mais de 7 dias não abre", async () => {
    const a = app();
    await a.install();
    a.site.set("/", {});
    await a.open("/");
    a.state.online = false;
    a.state.now += 8 * 24 * 3600_000;
    expect((await a.open("/")).body).toBe("tela offline");
  });

  it("guarda no máximo 30 páginas, e o CSS e o JS delas não saem com os deploys novos", async () => {
    const a = app();
    await a.install();
    for (let i = 0; i < 40; i++) {
      a.site.set(`/loja/l${i}`, {});
      await a.open(`/loja/l${i}`);
    }
    for (let i = 0; i < 300; i++) await a.asset(`/_next/static/chunks/deploy-${i}.js`);
    const files = (await a.store.get("rs-v7-assets")!.keys()).map((k) => new URL(k.url).pathname);
    expect(files).toContain("/_next/static/chunks/_loja_l39.js");
    expect(files).toContain("/_next/static/chunks/_loja_l10.js");
    expect(files).not.toContain("/_next/static/chunks/_loja_l9.js");
    a.state.online = false;
    expect((await a.open("/loja/l9")).body).toBe("tela offline");
    expect((await a.open("/loja/l10")).body).toContain("data-salvo");
    expect((await a.store.get("rs-v7-pages")!.keys()).length).toBe(31);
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
