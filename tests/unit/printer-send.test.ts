/** Envio do pedido para a impressora, com uma porta serial de mentira: página recarregada no meio não imprime em dobro. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";

const paper = vi.hoisted(() => ({ bytes: new Uint8Array() }));
vi.mock("@/components/painel/printer/render", () => ({ orderBytes: async () => paper.bytes }));

const FILL = 128 * 156;
/** comanda de 5 partes; a primeira letra diz se é ESC/POS (cupom) ou TSPL (etiqueta) */
const ticket = (first = 0x1b) => new Uint8Array(5000).fill(7).fill(first, 0, 1);
const store = { name: "Loja", service: false };
const order = (id: string) => ({ id, number: 7 }) as BoardOrder;

/** travas do navegador (Web Locks): valem entre abas e caem quando a página fecha */
function lockManager() {
  type Req = { page: number; name: string; shared: boolean; run: () => void };
  let held: Req[] = [];
  let queue: Req[] = [];
  const pump = () => {
    for (const r of [...queue]) {
      const others = held.filter((h) => h.name === r.name);
      const behind = queue.slice(0, queue.indexOf(r)).some((x) => x.name === r.name);
      if (behind || (others.length > 0 && !(r.shared && others.every((h) => h.shared)))) continue;
      queue = queue.filter((x) => x !== r);
      held.push(r);
      r.run();
    }
  };
  return {
    of: (page: number) => ({
      request: (name: string, a: object | (() => unknown), b?: () => unknown) =>
        new Promise((ok, fail) => {
          const [opts, f] = b ? [a as { mode?: string }, b] : [{} as { mode?: string }, a as () => unknown];
          const r: Req = {
            page,
            name,
            shared: opts.mode === "shared",
            run: () =>
              void (async () => f())().then(ok, fail).finally(() => {
                held = held.filter((h) => h !== r);
                pump();
              }),
          };
          queue.push(r);
          pump();
        }),
    }),
    drop: (page: number) => {
      held = held.filter((h) => h.page !== page);
      queue = queue.filter((h) => h.page !== page);
      pump();
    },
  };
}

let disk: Map<string, string>;
let locks: ReturnType<typeof lockManager>;
let page = 0;
let alive = { yes: false };
let log: string[];
let got: Uint8Array[];
/** off: desligada, não abre · room: quantas partes ela ainda aceita antes de parar de responder */
let printer: { off: boolean; room: number };

const port = {
  writable: null as unknown,
  open: async () => {
    if (printer.off) throw new Error("fora do ar");
    log.push("abriu");
    port.writable = {
      getWriter: () => ({
        write: (part: Uint8Array) => {
          if (printer.room <= 0) return new Promise(() => {});
          printer.room--;
          got.push(part);
          log.push("parte");
          return Promise.resolve();
        },
        close: async () => {},
        abort: async () => {},
        releaseLock: () => {},
      }),
    };
  },
  close: async () => void (port.writable = null),
};

/** Abre (ou recarrega) o painel: a página anterior morre com o que estava fazendo; o que está no aparelho fica */
async function openPage() {
  alive.yes = false;
  locks.drop(page);
  port.writable = null;
  page++;
  const mine = (alive = { yes: true });
  vi.resetModules();
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("navigator", { serial: { getPorts: async () => [port] }, locks: locks.of(page) });
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) },
    // 200 vezes mais rápido: os 15 s sem resposta viram 75 ms
    setTimeout: (f: () => void, ms: number) => setTimeout(() => void (mine.yes && f()), ms / 200),
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const device = await import("@/components/painel/printer/device");
  const state = await import("@/components/painel/printer/state");
  return { ...device, ...state, stores: state.printerStores("loja") };
}
const bytesSince = (n: number) => Uint8Array.from(got.slice(n).flatMap((p) => [...p]));

beforeEach(() => {
  disk = new Map([["vitraa:impressora:aparelho", JSON.stringify({ via: "serial", name: "Impressora" })]]);
  locks = lockManager();
  log = [];
  got = [];
  printer = { off: false, room: Infinity };
  paper.bytes = ticket();
});
afterEach(() => {
  alive.yes = false;
  vi.unstubAllGlobals();
});

describe("enviar para a impressora", () => {
  it("avisa que vai começar com a impressora já aberta e antes do primeiro byte", async () => {
    const p = await openPage();
    await p.sendToPrinter(ticket(), { begin: () => log.push("começa"), done: () => log.push("fim") });
    expect(log).toEqual(["abriu", "começa", "parte", "parte", "parte", "parte", "parte", "fim"]);
  });

  it("impressora desligada: nada começa, e o próximo pedido sai limpo", async () => {
    const p = await openPage();
    printer.off = true;
    const begin = vi.fn();
    await expect(p.sendToPrinter(ticket(), { begin })).rejects.toMatchObject({ partial: false });
    expect(begin).not.toHaveBeenCalled();
    printer.off = false;
    await p.sendToPrinter(ticket());
    expect(bytesSince(0)).toEqual(ticket());
  });

  it("a página recarregou no meio de uma imagem: o próximo completa a imagem antes de começar", async () => {
    const a = await openPage();
    printer.room = 2;
    void a.sendToPrinter(ticket()).catch(() => {});
    await vi.waitFor(() => expect(got).toHaveLength(2));
    const b = await openPage();
    printer.room = Infinity;
    await b.sendToPrinter(ticket());
    const sent = bytesSince(2);
    expect(sent.slice(0, FILL).every((x) => x === 0)).toBe(true);
    expect(sent.slice(FILL)).toEqual(ticket());
    // e uma vez só
    const next = got.length;
    await b.sendToPrinter(ticket());
    expect(bytesSince(next)).toEqual(ticket());
  });

  it("parou de novo enquanto completava a imagem: nada do pedido saiu, e o próximo completa outra vez", async () => {
    disk.set("vitraa:impressora:cortou", "true");
    const p = await openPage();
    printer.room = 3;
    const begin = vi.fn();
    await expect(p.sendToPrinter(ticket(), { begin })).rejects.toMatchObject({ partial: false });
    expect(begin).not.toHaveBeenCalled();
    printer.room = Infinity;
    await p.sendToPrinter(ticket());
    expect(bytesSince(3)).toHaveLength(FILL + ticket().length);
  });

  it("etiqueta (TSPL) não tem o que completar", async () => {
    const a = await openPage();
    printer.room = 2;
    await expect(a.sendToPrinter(ticket(0x53))).rejects.toMatchObject({ partial: true });
    const b = await openPage();
    printer.room = Infinity;
    await b.sendToPrinter(ticket(0x53));
    expect(bytesSince(2)).toEqual(ticket(0x53));
  });

  it("espera a impressora ficar livre: o que ainda está saindo não conta como parado", async () => {
    const p = await openPage();
    printer.room = 2;
    const sending = p.sendToPrinter(ticket()).catch(() => {});
    // olha a cada 1 ms: no padrão (50 ms) sobrava pouco dos 75 ms sem resposta, e num computador cheio a trava já tinha caído
    await vi.waitFor(() => expect(got).toHaveLength(2), { interval: 1 });
    const free = p.whenFree(() => void log.push("livre"));
    await new Promise((r) => setTimeout(r, 20));
    expect(log).not.toContain("livre");
    await Promise.all([sending, free]);
    expect(log).toContain("livre");
    // a aba que imprimia fechou no meio: a trava cai junto, e as outras ficam sabendo
    printer.room = 1;
    void p.sendToPrinter(ticket(0x53)).catch(() => {});
    await vi.waitFor(() => expect(got).toHaveLength(3));
    const other = await openPage();
    await other.whenFree(() => void log.push("fechou"));
    expect(log.at(-1)).toBe("fechou");
  });
});

describe("pedido marcado antes de sair", () => {
  it("a página recarregou no meio: não sai de novo sozinho e fica para a loja conferir", async () => {
    const a = await openPage();
    printer.room = 2;
    void a.printOrder("loja", order("p1"), store, true).catch(() => {});
    await vi.waitFor(() => expect(got).toHaveLength(2));
    const b = await openPage();
    printer.room = Infinity;
    expect(b.stores.half.get()).toEqual(["p1"]);
    expect(b.stores.printed.get()).toEqual([]);
    await b.printOrder("loja", order("p1"), store, true);
    expect(got).toHaveLength(2);
    // "Imprimir de novo": sai inteiro e a pergunta some
    await b.printOrder("loja", order("p1"), store);
    expect(bytesSince(2).slice(FILL)).toEqual(ticket());
    expect(b.stores.half.get()).toEqual([]);
    expect(b.stores.printed.get()).toEqual(["p1"]);
  });

  it("saiu inteiro: entra nos impressos e não deixa pergunta", async () => {
    const p = await openPage();
    await p.printOrder("loja", order("p1"), store, true);
    expect(p.stores.printed.get()).toEqual(["p1"]);
    expect(p.stores.half.get()).toEqual([]);
  });

  it("acabou o papel no meio: continua perguntando", async () => {
    const p = await openPage();
    printer.room = 2;
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toMatchObject({ partial: true });
    expect(p.stores.half.get()).toEqual(["p1"]);
    expect(p.stores.printed.get()).toEqual([]);
  });

  it("nada chegou na impressora (desligada ou muda): volta para a fila sem pergunta", async () => {
    const p = await openPage();
    printer.off = true;
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toMatchObject({ partial: false });
    expect(p.stores.half.get()).toEqual([]);
    printer = { off: false, room: 0 };
    await expect(p.printOrder("loja", order("p1"), store, true)).rejects.toMatchObject({ partial: false });
    expect(p.stores.half.get()).toEqual([]);
    printer.room = Infinity;
    const before = got.length;
    await p.printOrder("loja", order("p1"), store, true);
    expect(bytesSince(before)).toEqual(ticket());
  });

  it("já estava pela metade e a loja mandou de novo sem a impressora responder: a pergunta continua", async () => {
    const p = await openPage();
    p.stores.half.set(["p1"]);
    printer.off = true;
    await expect(p.printOrder("loja", order("p1"), store)).rejects.toThrow();
    expect(p.stores.half.get()).toEqual(["p1"]);
    printer = { off: false, room: 0 };
    await expect(p.printOrder("loja", order("p1"), store)).rejects.toThrow();
    expect(p.stores.half.get()).toEqual(["p1"]);
  });
});
