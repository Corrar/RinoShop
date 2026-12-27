/** Conversa do painel com o Vitraa Impressora, com um programa de mentira no lugar do de verdade. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WINDOWS_APP, browserName, onlyPrinter, readState, sortPrinters, type WindowsPrinter } from "@/lib/printer/windows-app";

vi.mock("@/components/painel/printer/system-print", () => ({ printSheets: vi.fn() }));

const p = (o: Partial<WindowsPrinter>): WindowsPrinter => ({ id: "x", name: "X", kind: "receipt", usb: true, on: true, ...o });

describe("o que o programa conta", () => {
  it("só vale resposta do nosso programa, e tipo desconhecido não vira cupom", () => {
    for (const x of [null, {}, { app: "outro", versao: 1 }, { app: "vitraa-impressora" }]) expect(readState(x)).toBeNull();
    expect(readState({ app: "vitraa-impressora", versao: 1, inicio: "a", abrir: true, impressoras: [{ id: "usb:1", nome: "POS-80", tipo: "cupom", usb: true, ligada: true }, { nome: "sem id" }, null, { id: "b", nome: "", tipo: "?" }] })).toEqual({
      version: 1, run: "a", startup: true, chosen: false, waiting: 0,
      printers: [{ id: "usb:1", name: "POS-80", kind: "receipt", usb: true, on: true }, { id: "b", name: "Impressora", kind: "unknown", usb: false, on: false }],
    });
  });
  it("escolhe sozinho só quando não há dúvida, e nunca a de escritório", () => {
    const pos = p({ id: "pos" }), hp = p({ id: "hp", kind: "office" }), what = p({ id: "?", kind: "unknown" });
    expect(onlyPrinter([hp, pos, what])).toBe(pos);
    expect(onlyPrinter([hp, what])).toBe(what);
    expect(onlyPrinter([hp])).toBeNull();
    expect(onlyPrinter([pos, p({ id: "pos2" })])).toBeNull();
    expect(onlyPrinter([p({ on: false })])).toBeNull();
    expect(sortPrinters([hp, p({ id: "off", on: false }), what, pos]).map((x) => x.id)).toEqual(["pos", "?", "hp", "off"]);
  });
});

describe("em qual navegador abrir os pedidos ao ligar", () => {
  const b = (...names: string[]) => names.map((brand) => ({ brand }));
  it("Chrome e Edge pelo nome; os outros, que também dizem Chrome, no padrão do Windows", () => {
    expect(browserName("Chrome/159.0 Safari/537.36", b("Chromium", "Google Chrome"))).toBe("chrome");
    expect(browserName("Chrome/159.0 Safari/537.36 Edg/159.0", b("Chromium", "Microsoft Edge"))).toBe("edge");
    expect(browserName("Chrome/159.0 Safari/537.36", b("Chromium", "Brave"))).toBe("");
    expect(browserName("Chrome/159.0 Safari/537.36 OPR/120", b("Chromium", "Opera"))).toBe("");
    expect(browserName("Chrome/159.0 Safari/537.36 OPR/120", undefined)).toBe("");
    expect(browserName("Chrome/159.0 Safari/537.36", undefined)).toBe("chrome");
  });
});

/* o programa */
type Call = { port: number; method: string; path: string; q: URLSearchParams; size: number };
let calls: Call[] = [];
let app: { port: number; run: string; version: number } | null;
let answer: (c: Call) => unknown;
let permission: string;
let waiting: number;
const OK = { erro: null, parcial: false, naFila: false, responde: false };
const bytes = new Uint8Array(100).fill(0x1b);

beforeEach(() => {
  vi.resetModules();
  calls = [];
  app = { port: 28371, run: "r1", version: 1 };
  answer = () => OK;
  permission = "granted";
  waiting = 0;
  const data = new Map<string, string>();
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout, localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } });
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", win.localStorage);
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0", maxTouchPoints: 0, platform: "Win32", usb: undefined, bluetooth: {}, permissions: { query: async ({ name }: { name: string }) => { if (name !== "loopback-network") throw new TypeError(); return { state: permission }; } } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const c = { port: Number(u.port), method: init.method ?? "GET", path: u.pathname, q: u.searchParams, size: (init.body as Uint8Array | undefined)?.length ?? 0 };
    calls.push(c);
    if (app?.port !== c.port) throw new TypeError("Failed to fetch");
    if (c.path === "/estado") return Response.json({ app: "vitraa-impressora", versao: app.version, inicio: app.run, abrir: false, escolheu: true, esperando: waiting, impressoras: [] });
    const a = answer(c);
    if (a instanceof Error) throw a;
    return Response.json(a, { status: (a as typeof OK).erro ? 409 : 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());
const client = () => import("@/components/painel/printer/windows-client");
const prints = () => calls.filter((c) => c.path === "/imprimir");

describe("achar o programa", () => {
  it("em qualquer das portas, e depois vai direto nela", async () => {
    app!.port = 28373;
    const c = await client();
    expect(await c.findWindowsApp()).toMatchObject({ ok: true, app: { run: "r1" } });
    calls = [];
    await c.findWindowsApp();
    expect(calls.map((x) => x.port)).toEqual([28373]);
  });
  it("fechado, ou bloqueado no navegador", async () => {
    app = null;
    const c = await client();
    expect(await c.findWindowsApp()).toEqual({ ok: false, why: "off", asked: false });
    calls = [];
    permission = "denied";
    expect(await c.findWindowsApp()).toEqual({ ok: false, why: "denied", asked: false });
    expect(calls).toEqual([]);
    // fechou a pergunta do navegador sem responder: para ele continua por responder
    permission = "prompt";
    expect(await c.findWindowsApp()).toEqual({ ok: false, why: "off", asked: true });
  });
  it("manter acordado não faz o navegador perguntar nada, e conta quantos estão na fila do Windows", async () => {
    const c = await client();
    permission = "prompt";
    expect(await c.checkWindows(true)).toBeNull();
    expect(calls).toEqual([]);
    permission = "granted";
    waiting = 2;
    expect(await c.checkWindows(true)).toBe(2);
    expect(calls.at(-1)!.q.get("acordado")).toBe("1");
    await c.checkWindows(false);
    expect(calls.at(-1)!.q.get("acordado")).toBeNull();
  });
});

describe("imprimir", () => {
  it("a conexão caiu, mas o programa é o mesmo: repete com o mesmo número, que ele não imprime duas vezes", async () => {
    let first = true;
    answer = () => (first ? ((first = false), new TypeError("caiu")) : OK);
    const c = await client();
    expect(await c.printOnWindows("usb:1", bytes, false)).toEqual({ error: null, partial: false, queued: false, talks: false });
    expect(prints()).toHaveLength(2);
    expect(prints()[0].q.get("envio")).toBe(prints()[1].q.get("envio"));
  });
  it("o programa reabriu no meio: não repete, pergunta para a loja", async () => {
    answer = () => ((app!.run = "r2"), new TypeError("caiu"));
    const c = await client();
    expect(await c.printOnWindows("usb:1", bytes, false)).toMatchObject({ error: "parada", partial: true });
    expect(prints()).toHaveLength(1);
  });
  it("o programa fechou com o pedido já enviado: pode ter saído, então não repete sozinho", async () => {
    answer = () => ((app = null), new TypeError("caiu"));
    const c = await client();
    expect(await c.printOnWindows("usb:1", bytes, false)).toMatchObject({ error: "fechado", partial: true });
    expect(prints()).toHaveLength(1);
  });
  it("estava fechado desde o último pedido: confere antes de enviar, e nada fica em dúvida", async () => {
    const c = await client();
    await c.printOnWindows("usb:1", bytes, false);
    app = null;
    expect(await c.printOnWindows("usb:1", bytes, false)).toMatchObject({ error: "fechado", partial: false });
    expect(prints()).toHaveLength(1);
  });
  it("maior do que o programa aceita: nem envia", async () => {
    const c = await client();
    expect(await c.printOnWindows("usb:1", new Uint8Array(WINDOWS_APP.maxBytes + 1), false)).toMatchObject({ error: "grande", partial: false });
    expect(prints()).toHaveLength(0);
  });
  it("fechado: nada foi enviado, e volta sozinho quando ele abrir", async () => {
    app = null;
    const c = await client();
    expect(await c.printOnWindows("usb:1", bytes, false)).toMatchObject({ error: "fechado", partial: false });
    app = { port: 28372, run: "r1", version: 1 };
    expect(await c.printOnWindows("usb:1", bytes, false)).toMatchObject({ error: null });
  });
});

describe("a impressora do painel", () => {
  const open = async () => {
    const d = await import("@/components/painel/printer/device");
    const off = d.watchPrinter(() => {});
    return { ...d, off };
  };
  it("sai sozinha, lembra qual é e volta depois de recarregar", async () => {
    const d = await open();
    expect(d.printerSupport()).toMatchObject({ windows: true, system: true });
    await d.choosePrinter("windows", "oasis-oia-8371", undefined, { id: "usb:1", name: "POS-80" });
    expect(d.printerNow()).toMatchObject({ via: "windows", name: "POS-80", state: "ready", alone: true, target: "usb:1" });
    expect(await d.sendToPrinter(bytes, { probe: true })).toBe(true);
    expect([prints()[0].q.get("impressora"), prints()[0].q.get("confere"), prints()[0].size]).toEqual(["usb:1", "1", 100]);
    d.off();
    vi.resetModules();
    const again = await open();
    await again.sendToPrinter(bytes);
    expect(again.printerNow()).toMatchObject({ state: "ready", target: "usb:1", model: "oasis-oia-8371" });
    // ela nunca respondeu à pergunta: não se pergunta mais
    expect(prints().at(-1)!.q.get("confere")).toBeNull();
  });
  it("sem papel: nada saiu, e dá para mandar assim mesmo", async () => {
    const d = await open();
    await d.choosePrinter("windows", null, undefined, { id: "usb:1", name: "POS-80" });
    answer = () => ({ ...OK, responde: true });
    await d.sendToPrinter(bytes, { probe: true });
    answer = (c) => (c.q.get("confere") ? { ...OK, erro: "papel" } : OK);
    const e = await d.sendToPrinter(bytes).catch((x: unknown) => x);
    expect(e).toMatchObject({ blocked: true, partial: false, code: "papel" });
    expect(d.printerNow()).toMatchObject({ state: "error", blocked: true });
    expect(await d.sendToPrinter(bytes, { force: true })).toBe(true);
  });
  it("parou no meio é parcial; na fila do Windows conta como enviado, com aviso", async () => {
    const d = await open();
    await d.choosePrinter("windows", null, undefined, { id: "usb:1", name: "POS-80" });
    answer = () => ({ ...OK, erro: "parada", parcial: true });
    expect(await d.sendToPrinter(bytes).catch((x: unknown) => x)).toMatchObject({ partial: true });
    answer = () => ({ ...OK, naFila: true });
    expect(await d.sendToPrinter(bytes)).toBe(true);
    expect(d.printerNow()).toMatchObject({ state: "ready", queued: true });
    // a impressora voltou e a fila andou: o aviso some sozinho
    await d.refreshWindows(false);
    expect(d.printerNow().queued).toBe(false);
    waiting = 1;
    await d.refreshWindows(false);
    expect(d.printerNow()).toMatchObject({ state: "ready", queued: true });
    // trocada em outra aba por uma sem fila: o aviso é da antiga
    const win = window as unknown as { localStorage: Storage } & EventTarget;
    const key = "vitraa:impressora:aparelho", mine = win.localStorage.getItem(key)!;
    const swap = async (value: string) => {
      win.localStorage.setItem(key, value);
      win.dispatchEvent(Object.assign(new Event("storage"), { key }));
      await new Promise((ok) => setTimeout(ok, 20));
    };
    await swap(JSON.stringify({ via: "system", name: "Outra" }));
    expect(d.printerNow()).toMatchObject({ via: "system", queued: false });
    await swap(mine);
    expect(d.printerNow()).toMatchObject({ via: "windows", queued: false });
    answer = () => ({ ...OK, erro: "acesso" });
    await d.sendToPrinter(bytes).catch(() => {});
    expect(d.printerNow()).toMatchObject({ state: "error", code: "acesso" });
  });
});
