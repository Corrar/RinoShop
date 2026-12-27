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
let printer: { off: boolean; room: number; release: () => void };

const port = {
  writable: null as unknown,
  baud: 0,
  open: async (o?: { baudRate: number }) => {
    port.baud = o?.baudRate ?? 0;
    if (printer.off) throw new Error("fora do ar");
    log.push("abriu");
    port.writable = {
      getWriter: () => ({
        write: (part: Uint8Array) => {
          if (printer.room <= 0)
            return new Promise<void>((ok) => {
              printer.release = () => {
                printer.room = Infinity;
                got.push(part);
                ok();
              };
            });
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
  port.baud = 0;
  printer = { off: false, room: Infinity, release: () => {} };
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
    printer = { off: false, room: 0, release: () => {} };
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
    printer = { off: false, room: 0, release: () => {} };
    await expect(p.printOrder("loja", order("p1"), store)).rejects.toThrow();
    expect(p.stores.half.get()).toEqual(["p1"]);
  });

  it("lembra o modelo escolhido na lista; reconectar não perde, e trocar por uma fora da lista apaga", async () => {
    const p = await openPage();
    const nav = navigator as unknown as { serial: { requestPort: () => Promise<typeof port> } };
    nav.serial.requestPort = async () => port;
    const saved = () => JSON.parse(disk.get("vitraa:impressora:aparelho") ?? "null") as { model?: string };
    expect(await p.choosePrinter("serial", "elgin-i9")).toBe(true);
    expect(saved().model).toBe("elgin-i9");
    expect(await p.choosePrinter("serial")).toBe(true);
    expect(saved().model).toBe("elgin-i9");
    nav.serial.requestPort = async () => {
      throw new DOMException("fechou a lista", "NotFoundError");
    };
    expect(await p.choosePrinter("serial", "outra")).toBe(false);
    expect(saved().model).toBe("elgin-i9");
    nav.serial.requestPort = async () => port;
    expect(await p.choosePrinter("serial", null)).toBe(true);
    expect(saved()).not.toHaveProperty("model");
  });

  /** a impressora nova: outra porta, com o que ela recebeu */
  const other = () => {
    const seen: Uint8Array[] = [];
    const p = { writable: null as unknown, open: async () => void (p.writable = { getWriter: () => ({ write: async (x: Uint8Array) => void seen.push(x), close: async () => {}, abort: async () => {}, releaseLock: () => {} }) }), close: async () => void (p.writable = null) };
    (navigator as unknown as { serial: { requestPort: () => Promise<unknown> } }).serial.requestPort = async () => p;
    return { seen, bytes: () => Uint8Array.from(seen.flatMap((x) => [...x])) };
  };

  it("trocar com pedido esperando a velha voltar: o que foi montado para ela não vai para a nova, e o pedido é montado de novo e sai", async () => {
    const p = await openPage();
    printer.off = true;
    const waiting = p.printOrder("loja", order("p1"), store, true).then(() => "saiu", () => "não saiu");
    await vi.waitFor(() => expect(port.baud).toBe(9600), { interval: 1 });
    const next = other();
    const apply = vi.fn(() => void (paper.bytes = ticket(0x53)));
    expect(await p.choosePrinter("serial", "etiqueta", apply)).toBe(true);
    expect(apply).toHaveBeenCalledOnce();
    expect(await waiting).toBe("saiu");
    expect(next.bytes()).toEqual(ticket(0x53));
    expect(p.stores.printed.get()).toEqual(["p1"]);
    expect(p.stores.half.get()).toEqual([]);
  });

  it("tocou em Imprimir e trocou de impressora antes de sair: sai na nova, uma vez", async () => {
    const p = await openPage();
    printer.off = true;
    const manual = p.printOrder("loja", order("p1"), store);
    await vi.waitFor(() => expect(port.baud).toBe(9600), { interval: 1 });
    const next = other();
    await p.choosePrinter("serial", "nova");
    expect(await manual).toBe(true);
    expect(next.bytes()).toEqual(ticket());
  });

  it("tirou a impressora com pedido esperando: avisa que não há impressora", async () => {
    const p = await openPage();
    printer.off = true;
    const manual = p.printOrder("loja", order("p1"), store).catch((e: Error) => e.message);
    await vi.waitFor(() => expect(port.baud).toBe(9600), { interval: 1 });
    await p.forgetPrinter();
    expect(await manual).toBe("Nenhuma impressora conectada.");
    expect(p.stores.half.get()).toEqual([]);
  });

  it("desligou e ligou o cabo: a porta que o navegador lembrava morreu, e o pedido sai pela nova", async () => {
    const p = await openPage();
    await p.sendToPrinter(ticket());
    const next = other();
    const again = await (navigator as unknown as { serial: { requestPort: () => Promise<unknown> } }).serial.requestPort();
    (navigator as unknown as { serial: { getPorts: () => Promise<unknown[]> } }).serial.getPorts = async () => [again];
    printer.off = true;
    await port.close();
    await p.setPrinterBaud(9600); // fecha a conexão guardada
    expect(await p.printOrder("loja", order("p1"), store, true)).toBe(true);
    expect(next.bytes()).toEqual(ticket());
  });

  it("tiraram a permissão: pede para reconectar, em vez de repetir o erro", async () => {
    const p = await openPage();
    await p.restorePrinter();
    printer.off = true;
    (navigator as unknown as { serial: { getPorts: () => Promise<unknown[]> } }).serial.getPorts = async () => [];
    await expect(p.sendToPrinter(ticket())).rejects.toThrow("Reconectar");
    expect(p.printerNow().state).toBe("lost");
  });

  it("mudar a velocidade depois de um erro deixa a impressora pronta para tentar de novo", async () => {
    const p = await openPage();
    printer.off = true;
    await expect(p.sendToPrinter(ticket())).rejects.toThrow();
    expect(p.printerNow().state).toBe("error");
    await p.setPrinterBaud(38400);
    expect(p.printerNow()).toMatchObject({ state: "ready", error: null, baud: 38400 });
  });

  it("trocar por outra do mesmo modelo avisa as outras abas: o que fica guardado muda", async () => {
    const p = await openPage();
    other();
    await p.choosePrinter("serial", "x");
    const before = disk.get("vitraa:impressora:aparelho");
    other();
    await p.choosePrinter("serial", "x");
    expect(disk.get("vitraa:impressora:aparelho")).not.toBe(before);
  });

  it("outra aba troca enquanto esta abre a conexão: nada vai para a antiga", async () => {
    let swapped: (e: { key: string }) => void = () => {};
    const p = await openPage();
    window.addEventListener = ((_: string, f: typeof swapped) => (swapped = f)) as never;
    p.watchPrinter(() => {});
    let opened = () => {};
    const normal = port.open;
    port.open = () => new Promise<void>((ok) => (opened = () => void normal().then(ok)));
    try {
      const sending = p.printOrder("loja", order("p1"), store, true);
      await vi.waitFor(() => expect(String(opened)).toContain("normal"), { interval: 1 });
      const next = other();
      const fresh = await (navigator as unknown as { serial: { requestPort: () => Promise<unknown> } }).serial.requestPort();
      (navigator as unknown as { serial: { getPorts: () => Promise<unknown[]> } }).serial.getPorts = async () => [fresh];
      paper.bytes = ticket(0x53);
      swapped({ key: "vitraa:impressora:aparelho" });
      opened();
      expect(await sending).toBe(true);
      expect(got).toHaveLength(0);
      expect(next.bytes()).toEqual(ticket(0x53));
    } finally {
      port.open = normal;
    }
  });

  it("trocar com papel saindo: a comanda termina na velha antes", async () => {
    const p = await openPage();
    printer.room = 2;
    const printing = p.sendToPrinter(ticket());
    await vi.waitFor(() => expect(got).toHaveLength(2), { interval: 1 });
    const next = other();
    // a velha volta a responder: solta a parte presa
    const swap = p.choosePrinter("serial", null);
    printer.release();
    expect(await printing).toBe(true);
    expect(await swap).toBe(true);
    expect(bytesSince(0)).toEqual(ticket());
    await p.sendToPrinter(ticket());
    expect(next.bytes()).toEqual(ticket());
  });

  it("comanda montada antes da troca e enviada depois: não sai", async () => {
    const p = await openPage();
    const turn = p.printerTurn();
    const next = other();
    await p.choosePrinter("serial", "nova");
    await expect(p.sendToPrinter(ticket(), { turn })).rejects.toMatchObject({ partial: false });
    expect(next.seen).toHaveLength(0);
  });

  it("velocidade da porta: 9600 até a loja mudar, e trocar de impressora volta ao padrão", async () => {
    const p = await openPage();
    await p.sendToPrinter(ticket());
    expect(port.baud).toBe(9600);
    await p.setPrinterBaud(38400);
    await p.sendToPrinter(ticket());
    expect(port.baud).toBe(38400);
    (navigator as unknown as { serial: { requestPort: () => Promise<unknown> } }).serial.requestPort = async () => port;
    await p.choosePrinter("serial");
    await p.sendToPrinter(ticket());
    expect(port.baud).toBe(38400);
    await p.choosePrinter("serial", "outra");
    await p.sendToPrinter(ticket());
    expect(port.baud).toBe(9600);
  });
});
