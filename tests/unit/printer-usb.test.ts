/** Impressora pelo cabo USB (WebUSB) e pela impressão do Windows, com aparelhos de mentira. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";

const paper = vi.hoisted(() => ({ bytes: new Uint8Array(), sheets: { pages: [], mm: 8, top: 0 }, printed: [] as unknown[], broken: false }));
vi.mock("@/components/painel/printer/render", () => ({ orderBytes: async () => paper.bytes, orderSheets: async () => paper.sheets }));
vi.mock("@/components/painel/printer/system-print", () => ({
  printSheets: async (s: unknown) => {
    if (paper.broken) throw new Error("iframe");
    paper.printed.push(s);
  },
}));

const ticket = () => new Uint8Array(10_000).fill(7).fill(0x1b, 0, 1);
const store = { name: "Loja", service: false };
const order = (id: string) => ({ id, number: 7 }) as BoardOrder;
const isAsk = (p: Uint8Array) => p.length === 3 && p[0] === 0x10;

let disk: Map<string, string>;
let alive = { yes: false };
let events: Map<string, (e: unknown) => void>;
let allowed: ReturnType<typeof usbPrinter>[];

/** interface 0 é armazenamento; a 1 é a impressora, com a saída no endpoint `out` */
function usbPrinter(o: { name?: string; cls?: number; protocol?: number; alternate?: number; replies?: boolean; stall?: boolean; busy?: boolean; noOut?: boolean; /** bytes que cabem na memória com a tampa aberta */ room?: number; /** a janela de permissão do Android: negada, ou ninguém respondeu */ permission?: "denied" | "waiting" } = {}) {
  const got: Uint8Array[] = [];
  const log: string[] = [];
  let answer: ((v: { status: string; data?: DataView }) => void) | null = null;
  const alternates = [{ alternateSetting: o.alternate ?? 0, interfaceClass: o.cls ?? 7, interfaceProtocol: o.protocol ?? 2, endpoints: [{ endpointNumber: 1, direction: "in" as const, type: "bulk" }, ...(o.noOut ? [] : [{ endpointNumber: 3, direction: "out" as const, type: "bulk" }])] }];
  const d = {
    productName: o.name ?? "POS-80",
    opened: false,
    configuration: null as unknown,
    got,
    log,
    stall: o.stall ?? false,
    bytes: () => Uint8Array.from(got.flatMap((p) => [...p])),
    room: o.room ?? Infinity,
    allow: () => {},
    open: () => {
      log.push("abriu");
      if (o.permission === "denied") return Promise.reject(new DOMException("Access denied.", "SecurityError"));
      if (o.permission === "waiting") return new Promise<void>((ok) => (d.allow = () => ((d.opened = true), ok())));
      d.opened = true;
      return Promise.resolve();
    },
    close: async () => void ((d.opened = false), log.push("fechou"), answer?.({ status: "ok" })),
    forget: async () => void (log.push("esqueceu"), (allowed = allowed.filter((x) => x !== d))),
    selectConfiguration: async () => void (d.configuration = { interfaces: [{ interfaceNumber: 0, alternates: [{ alternateSetting: 0, interfaceClass: 8, endpoints: [{ endpointNumber: 9, direction: "out", type: "bulk" }] }] }, { interfaceNumber: 1, alternates }] }),
    claimInterface: async (n: number) => {
      if (o.busy) throw new DOMException("Unable to claim interface.", "NetworkError");
      log.push(`interface ${n}`);
    },
    selectAlternateInterface: async (n: number, a: number) => void log.push(`alternativa ${a}`),
    clearHalt: async () => void log.push("destravou"),
    transferOut: async (endpoint: number, data: Uint8Array) => {
      log.push(`saída ${endpoint}`);
      if (d.stall) return { status: "stall" };
      if (isAsk(data)) {
        if (o.replies) answer?.({ status: "ok", data: new DataView(Uint8Array.of(0x12).buffer) });
      } else {
        const fits = data.slice(0, d.room);
        if (fits.length) got.push(fits);
        d.room -= fits.length;
        if (fits.length < data.length) return new Promise<{ status: string }>(() => {});
      }
      return { status: "ok" };
    },
    transferIn: () => new Promise<{ status: string; data?: DataView }>((ok) => (answer = ok)),
  };
  return d;
}

async function openPage(ua = "Mozilla/5.0 (Linux; Android 14) Chrome/143") {
  alive.yes = false;
  const mine = (alive = { yes: true });
  vi.resetModules();
  vi.stubGlobal("BroadcastChannel", undefined);
  const usb = {
    getDevices: async () => allowed,
    requestDevice: vi.fn(async (_: { filters: { classCode: number }[] }) => allowed[0]),
    addEventListener: (k: string, f: (e: unknown) => void) => void events.set(k, f),
    removeEventListener: () => {},
  };
  vi.stubGlobal("navigator", { userAgent: ua, usb, locks: { request: async (_: string, a: unknown, b?: unknown) => ((b ?? a) as () => unknown)() } });
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) },
    setTimeout: (f: () => void, ms: number) => setTimeout(() => void (mine.yes && f()), ms / 200),
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const device = await import("@/components/painel/printer/device");
  const state = await import("@/components/painel/printer/state");
  return { ...device, ...state, usb, stores: state.printerStores("loja") };
}

beforeEach(() => {
  disk = new Map();
  events = new Map();
  allowed = [];
  paper.bytes = ticket();
  paper.printed = [];
  paper.broken = false;
});
afterEach(() => {
  alive.yes = false;
  vi.unstubAllGlobals();
});

describe("cabo USB", () => {
  it("conecta, acha a saída da impressora e o pedido sai inteiro, em partes", async () => {
    const d = usbPrinter();
    allowed = [d];
    const p = await openPage();
    expect(await p.choosePrinter("usb", "oasis-oia-8371")).toBe(true);
    expect(p.printerNow()).toMatchObject({ via: "usb", name: "POS-80", state: "ready", cable: false, alone: true });
    expect(await p.printOrder("loja", order("p1"), store, true)).toBe(true);
    expect(d.bytes()).toEqual(ticket());
    expect(d.got.length).toBeGreaterThan(1);
    expect(d.log).toContain("interface 1");
    expect(d.log.filter((l) => l.startsWith("saída")).every((l) => l === "saída 3")).toBe(true);
    expect(p.stores.printed.get()).toEqual(["p1"]);
  });

  it("no Android a lista mostra também as que se apresentam com a classe do fabricante; no computador, só impressora", async () => {
    allowed = [usbPrinter()];
    const phone = await openPage();
    await phone.choosePrinter("usb");
    expect(phone.usb.requestDevice.mock.calls[0][0].filters).toEqual([{ classCode: 7 }, { classCode: 255 }]);
    const mac = await openPage("Mozilla/5.0 (Macintosh) Chrome/143");
    await mac.choosePrinter("usb");
    expect(mac.usb.requestDevice.mock.calls[0][0].filters).toEqual([{ classCode: 7 }]);
  });

  it("impressora em outra configuração do aparelho: escolhe a certa antes de enviar", async () => {
    const d = usbPrinter({ alternate: 2 });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await p.sendToPrinter(ticket());
    expect(d.log.indexOf("alternativa 2")).toBeGreaterThan(d.log.indexOf("interface 1"));
    expect(d.log.indexOf("alternativa 2")).toBeLessThan(d.log.indexOf("saída 3"));
  });

  it("página recarregada: volta a imprimir sem escolher de novo", async () => {
    const d = usbPrinter();
    allowed = [d];
    await (await openPage()).choosePrinter("usb", "x");
    const again = await openPage();
    expect(await again.printOrder("loja", order("p1"), store, true)).toBe(true);
    expect(d.bytes()).toEqual(ticket());
  });

  it("tirou o cabo e o navegador esqueceu: pede para reconectar; voltou, imprime sozinho", async () => {
    const d = usbPrinter();
    allowed = [d];
    const p = await openPage();
    p.watchPrinter(() => {});
    await p.choosePrinter("usb");
    allowed = [];
    events.get("disconnect")?.({ device: d });
    await vi.waitFor(() => expect(p.printerNow().state).toBe("lost"));
    await expect(p.sendToPrinter(ticket())).rejects.toThrow("Reconectar");
    const back = usbPrinter();
    allowed = [back];
    events.get("connect")?.({ device: back });
    await vi.waitFor(() => expect(p.printerNow().state).toBe("ready"));
    await p.sendToPrinter(ticket());
    expect(back.bytes()).toEqual(ticket());
  });

  it("outro programa segurando a impressora: diz o que fazer, e nada fica pela metade", async () => {
    allowed = [usbPrinter({ busy: true })];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toMatchObject({ partial: false, message: expect.stringContaining("Outro programa") });
    expect(p.stores.half.get()).toEqual([]);
  });

  it("aparelho USB que não recebe impressão: explica em vez de tentar para sempre", async () => {
    allowed = [usbPrinter({ noOut: true })];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.sendToPrinter(ticket())).rejects.toThrow("não aceita impressão pelo cabo");
  });

  it("a impressora recusou os dados: destrava a saída e fala do cabo, não do Bluetooth", async () => {
    const d = usbPrinter({ stall: true });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    const e = await p.sendToPrinter(ticket()).catch((x: Error) => x);
    expect((e as Error).message).toContain("cabo USB");
    expect((e as Error).message).not.toContain("Bluetooth");
    expect(d.log).toContain("destravou");
  });

  it("tampa aberta e a memória dela encheu no meio de uma parte: completa a imagem antes de repetir", async () => {
    const d = usbPrinter({ room: 700 });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toThrow();
    const stuck = d.bytes().length;
    d.room = Infinity;
    expect(await p.printOrder("loja", order("p1"), store, true)).toBe(true);
    const later = d.bytes().slice(stuck);
    // papel em branco para fechar a imagem cortada, e só então o pedido inteiro
    expect(later.slice(0, 1000).every((b) => b === 0)).toBe(true);
    expect(later.slice(-10_000)).toEqual(ticket());
  });

  it("com mais de uma parte já dentro dela, pergunta para a loja em vez de repetir", async () => {
    const d = usbPrinter({ room: 3800 });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toMatchObject({ partial: true });
    expect(p.stores.half.get()).toEqual(["p1"]);
  });

  it("Android sem permissão: diz para permitir, e não pergunta duas vezes seguidas", async () => {
    const d = usbPrinter({ permission: "denied" });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.sendToPrinter(ticket())).rejects.toThrow("Permitir");
    expect(d.log.filter((l) => l === "abriu")).toHaveLength(1);
  });

  it("ninguém respondeu à janela do Android: avisa, e a próxima vez espera a mesma janela", async () => {
    const d = usbPrinter({ permission: "waiting" });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await expect(p.sendToPrinter(ticket())).rejects.toThrow("Permitir");
    const next = p.sendToPrinter(ticket());
    await new Promise((ok) => setTimeout(ok, 20));
    d.allow();
    expect(await next).toBe(true);
    expect(d.log.filter((l) => l === "abriu")).toHaveLength(1);
    expect(d.bytes()).toEqual(ticket());
  });

  it("responde às perguntas pelo próprio cabo: no teste, passa a avisar sem papel e tampa aberta", async () => {
    const d = usbPrinter({ replies: true });
    allowed = [d];
    const p = await openPage();
    await p.choosePrinter("usb");
    await p.sendToPrinter(ticket(), { probe: true });
    expect(JSON.parse(disk.get("vitraa:impressora:conferida")!)).toMatchObject({ talks: true });
    expect(d.bytes()).toEqual(ticket());
  });

  it("trocar de impressora esquece a permissão da antiga", async () => {
    const [a, b] = [usbPrinter({ name: "A" }), usbPrinter({ name: "B" })];
    allowed = [a];
    const p = await openPage();
    await p.choosePrinter("usb");
    allowed = [b, a];
    await p.choosePrinter("usb");
    expect(a.log).toContain("esqueceu");
    expect(b.log).not.toContain("esqueceu");
    await p.sendToPrinter(ticket());
    expect([a.got.length, b.bytes().length]).toEqual([0, 10_000]);
  });
});

describe("impressora do Windows", () => {
  const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143";

  it("oferece o driver só no Windows", async () => {
    expect((await openPage(WINDOWS)).printerSupport()).toMatchObject({ system: true, host: "pc" });
    expect((await openPage()).printerSupport()).toMatchObject({ system: false, usb: true, host: "android" });
  });

  it("não abre lista: o pedido vai em folhas para o sistema", async () => {
    const p = await openPage(WINDOWS);
    expect(await p.choosePrinter("system", "oasis-oia-8371")).toBe(true);
    expect(p.usb.requestDevice).not.toHaveBeenCalled();
    p.printerSilent(true);
    expect(await p.printOrder("loja", order("p1"), store, true)).toBe(true);
    expect(paper.printed).toEqual([paper.sheets]);
    expect(p.stores.printed.get()).toEqual(["p1"]);
  });

  it("só imprime sozinha depois de a loja dizer que não abre janela, e vale depois de recarregar", async () => {
    const p = await openPage(WINDOWS);
    await p.choosePrinter("system");
    expect(p.printerNow().alone).toBe(false);
    p.printerChecked(true);
    expect(p.printerNow()).toMatchObject({ ok: true, alone: false });
    p.printerSilent(true);
    expect(p.printerNow()).toMatchObject({ ok: true, alone: true });
    const again = await openPage(WINDOWS);
    await again.restorePrinter();
    expect(again.printerNow()).toMatchObject({ via: "system", state: "ready", ok: true, alone: true });
    again.printerSilent(false);
    expect(again.printerNow()).toMatchObject({ ok: true, alone: false });
  });

  it("com janela, não dá por impresso: pode ter sido cancelada, e quem sabe é a loja", async () => {
    const p = await openPage(WINDOWS);
    await p.choosePrinter("system");
    p.stores.auto.set((a) => ({ ...a, on: true }));
    expect(await p.printOrder("loja", order("p1"), store, true, true)).toBe(true);
    expect(paper.printed).toHaveLength(1);
    expect(p.stores.printed.get()).toEqual([]);
    expect(p.stores.half.get()).toEqual(["p1"]);
    p.markPrinted("loja", ["p1"]);
    expect([p.stores.printed.get(), p.stores.half.get()]).toEqual([["p1"], []]);
  });

  it("com a automática desligada ninguém vai perguntar: conta como impresso", async () => {
    const p = await openPage(WINDOWS);
    await p.choosePrinter("system");
    await p.printOrder("loja", order("p1"), store);
    expect([p.stores.printed.get(), p.stores.half.get()]).toEqual([["p1"], []]);
  });

  it("a automática nunca abre a janela sozinha, nem para o pedido que esperava a impressora antiga", async () => {
    allowed = [usbPrinter({ permission: "waiting" })];
    const p = await openPage(WINDOWS);
    await p.choosePrinter("usb");
    const waiting = p.printOrder("loja", order("p1"), store, true).catch((e: Error) => e);
    await new Promise((ok) => setTimeout(ok, 10));
    await p.choosePrinter("system");
    expect(await waiting).toBeInstanceOf(Error);
    await expect(p.printOrder("loja", order("p2"), store, true)).rejects.toThrow("atalho");
    expect(paper.printed).toEqual([]);
    expect([p.stores.printed.get(), p.stores.half.get()]).toEqual([[], []]);
  });

  it("falhou: fala do Windows, não do Bluetooth", async () => {
    const p = await openPage(WINDOWS);
    await p.choosePrinter("system");
    paper.broken = true;
    const e = (await p.sendToPrinter(paper.sheets as never).catch((x: Error) => x)) as Error;
    expect(e.message).toContain("Windows");
    expect(e.message).not.toContain("celular");
    expect(p.noList("system")).not.toContain("Bluetooth");
  });
});
