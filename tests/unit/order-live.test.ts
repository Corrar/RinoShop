import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cardMoved, followOrders, orderNowText, readOrder, type OrderNow } from "@/components/site/order-live";

const snap = (over: Partial<OrderNow> = {}): OrderNow => ({
  status: "NEW",
  mode: "PICKUP",
  leadTimeDays: null,
  scheduledSlot: null,
  service: false,
  tz: "America/Sao_Paulo",
  updatedAt: "2026-12-26T10:00:00.000Z",
  ...over,
});
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

/** o que o servidor responde para cada pedido agora (função = responde quando quiser) */
let server: Record<string, () => Response | Promise<Response>>;
let asked: string[];
const page = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
const show = (v: DocumentVisibilityState) => {
  page.visibilityState = v;
  page.dispatchEvent(new Event("visibilitychange"));
};
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  page.visibilityState = "visible";
  server = {};
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const id = url.match(/^\/api\/pedido\/([^?]+)/)![1];
    asked.push(id);
    return server[id]();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("listas de pedidos ao vivo", () => {
  const stops: (() => void)[] = [];
  // quem falhar no meio não deixa a consulta rodando para o próximo
  afterEach(() => stops.splice(0).forEach((stop) => stop()));
  const follow = (ids: string[]) => {
    const seen: [string, boolean][] = [];
    const stop = followOrders(
      ids.map((id) => ({ id, token: null })),
      (now, done) => seen.push([ids.map((id) => now[id]?.status ?? "-").join(" "), done]),
      page as unknown as Document,
    );
    stops.push(stop);
    return { seen, stop };
  };

  it("consulta na hora, de tempos em tempos e ao voltar para a tela", async () => {
    server.a = () => json(snap());
    const { seen } = follow(["a"]);
    await flush();
    expect(asked).toEqual(["a"]);
    expect(seen.at(-1)).toEqual(["NEW", true]);

    server.a = () => json(snap({ status: "ACCEPTED", updatedAt: "2026-12-26T10:05:00.000Z" }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen.at(-1)).toEqual(["ACCEPTED", true]);

    // celular bloqueado: não consulta; ao desbloquear, na hora
    show("hidden");
    server.a = () => json(snap({ status: "READY", updatedAt: "2026-12-26T10:20:00.000Z" }));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toHaveLength(2);
    show("visible");
    await flush();
    expect(asked).toHaveLength(3);
    expect(seen.at(-1)).toEqual(["READY", true]);
  });

  it("só continua com os que estão em aberto e para quando o último termina", async () => {
    server.a = () => json(snap({ status: "COMPLETED" }));
    server.b = () => json(snap());
    const { seen } = follow(["a", "b"]);
    await flush();
    expect(asked).toEqual(["a", "b"]);
    server.b = () => json(snap({ status: "CANCELLED", updatedAt: "2026-12-26T10:05:00.000Z" }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toEqual(["a", "b", "b"]);
    expect(seen.at(-1)).toEqual(["COMPLETED CANCELLED", true]);
    show("hidden");
    show("visible");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toHaveLength(3);
  });

  it("pedido apagado sai; sem rede, tenta de novo e não perde o que já sabia", async () => {
    server.a = () => json({ error: "not_found" }, 404);
    server.b = () => json(snap({ status: "ACCEPTED" }));
    const { seen } = follow(["a", "b"]);
    await flush();
    server.b = () => Promise.reject(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen.at(-1)).toEqual(["- ACCEPTED", true]);
    server.b = () => json(snap({ status: "READY", updatedAt: "2026-12-26T10:05:00.000Z" }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toEqual(["a", "b", "b", "b"]);
    expect(seen.at(-1)).toEqual(["- READY", true]);
  });

  it("uma resposta lenta não segura as outras nem desfaz a mais nova", async () => {
    let slow = (_: Response) => {};
    server.a = () => new Promise<Response>((r) => (slow = r));
    server.b = () => json(snap());
    const { seen } = follow(["a", "b"]);
    await flush();
    expect(seen).toEqual([["- NEW", false]]);
    // voltou à tela com a primeira ainda no ar: a nova chega antes
    server.a = () => json(snap({ status: "READY", updatedAt: "2026-12-26T10:20:00.000Z" }));
    show("visible");
    await flush();
    expect(seen.at(-1)).toEqual(["READY NEW", true]);
    slow(json(snap({ status: "ACCEPTED", updatedAt: "2026-12-26T10:05:00.000Z" })));
    await flush();
    expect(seen.at(-1)).toEqual(["READY NEW", true]);
  });

  it("no máximo 10 consultas por rodada: as dos pedidos mais recentes", async () => {
    const ids = Array.from({ length: 14 }, (_, i) => `p${i}`);
    for (const id of ids) server[id] = () => json(snap());
    follow(ids);
    await flush();
    expect(asked).toEqual(ids.slice(0, 10));
  });

  it("quem saiu da tela não recebe mais nada", async () => {
    let slow = (_: Response) => {};
    server.a = () => new Promise<Response>((r) => (slow = r));
    const { seen, stop } = follow(["a"]);
    await flush();
    stop();
    slow(json(snap()));
    show("visible");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toHaveLength(1);
    expect(seen).toEqual([]);
  });

  it("só o 404 da nossa rota conta como apagado", async () => {
    server.a = () => json({ error: "not_found" }, 404);
    expect(await readOrder("a", "s")).toBe("gone");
    server.a = () => json({ message: "portal do hotel" }, 404);
    expect(await readOrder("a", "s")).toBeNull();
    server.a = () => json({}, 500);
    expect(await readOrder("a", "s")).toBeNull();
  });
});

describe("o cartão mudou?", () => {
  const at = (hm: string) => new Date(`2026-12-26T${hm}:00Z`);
  const slot = "2026-12-26|18:30"; // 21:30Z
  it("status novo, ou a hora de preparar o agendado", () => {
    const shown = [{ id: "a", status: "ACCEPTED", scheduledAhead: true }];
    const now = { a: snap({ status: "ACCEPTED", scheduledSlot: slot }) };
    expect(cardMoved(shown, now, at("20:00"))).toBe(false);
    expect(cardMoved(shown, now, at("20:45"))).toBe(true);
    expect(cardMoved(shown, { a: snap({ status: "READY", scheduledSlot: slot }) }, at("20:00"))).toBe(true);
    // sem resposta ainda (ou apagado): nada a atualizar
    expect(cardMoved(shown, {}, at("20:45"))).toBe(false);
  });
  it("remarcado em outra tela: o cartão pede o horário novo", () => {
    const booked = "2026-12-30|15:00";
    const shown = [{ id: "a", status: "ACCEPTED", scheduledAhead: false, slot: booked }];
    expect(cardMoved(shown, { a: snap({ status: "ACCEPTED", bookedSlot: booked }) })).toBe(false);
    expect(cardMoved(shown, { a: snap({ status: "ACCEPTED", bookedSlot: "2026-12-31|09:00" }) })).toBe(true);
    // pedido sem hora marcada, ou resposta de antes desta versão
    expect(cardMoved([{ ...shown[0], slot: null }], { a: snap({ status: "ACCEPTED" }) })).toBe(false);
    expect(cardMoved(shown, { a: snap({ status: "ACCEPTED" }) })).toBe(false);
  });
  it("a palavra é a mesma da tela do pedido", () => {
    const o = snap({ status: "ACCEPTED", scheduledSlot: slot });
    expect(orderNowText(o, at("20:44"))).toBe("Agendado");
    expect(orderNowText(o, at("20:45"))).toBe("Em preparo");
    expect(orderNowText(snap({ status: "ACCEPTED", leadTimeDays: 3 }))).toBe("Em preparo");
    expect(orderNowText(snap({ status: "ACCEPTED", service: true }))).toBe("Confirmado");
  });
});

describe("peso corrigido depois de pronto", () => {
  it("o status é o mesmo, mas o total mudou: o cartão pede a página nova", () => {
    const shown = [{ id: "a", status: "READY", scheduledAhead: false, total: 21850 }];
    expect(cardMoved(shown, { a: snap({ status: "READY", total: 21400 }) })).toBe(true);
    expect(cardMoved(shown, { a: snap({ status: "READY", total: 21850 }) })).toBe(false);
    // resposta de antes desta versão, sem o total
    expect(cardMoved(shown, { a: snap({ status: "READY" }) })).toBe(false);
  });
});

describe("as consultas do pacote na agenda", () => {
  const at = new Date("2027-01-10T12:00:00Z");
  const base = { status: "COMPLETED", mode: null, leadTimeDays: null, scheduledSlot: null, service: true, tz: "America/Sao_Paulo" as const, updatedAt: "1" };
  const v = (id: string, slot: string, done = false) => ({ id, slot, done });
  const now = (...visits: ReturnType<typeof v>[]) => ({ o1: { ...base, pack: { visits } } });
  const shown = (...visits: { id: string; slot: string }[]) => [{ id: "o1", scheduledAhead: false, visits }];
  it("remarcou, cancelou ou marcou outra: a página busca de novo", () => {
    expect(cardMoved(shown(v("a", "2027-02-01|15:00")), now(v("a", "2027-02-01|15:00")), at)).toBe(false);
    expect(cardMoved(shown(v("a", "2027-02-01|15:00")), now(v("a", "2027-02-02|15:00")), at)).toBe(true);
    expect(cardMoved(shown(v("a", "2027-02-01|15:00")), now(), at)).toBe(true);
    expect(cardMoved(shown(), now(v("a", "2027-02-01|15:00")), at)).toBe(true);
    // pedido cancelado: o pacote inteiro some
    expect(cardMoved(shown(v("a", "2027-02-01|15:00")), { o1: { ...base, pack: null } }, at)).toBe(true);
  });
  it("a que já passou não fica pedindo a página de novo", () => {
    expect(cardMoved(shown(), now(v("a", "2027-01-05|15:00", true), v("b", "2027-01-06|15:00")), at)).toBe(false);
    expect(cardMoved(shown(v("b", "2027-01-06|15:00")), now(), at)).toBe(false);
  });
  it("lista que não mostra o pacote não muda por causa dele", () => {
    expect(cardMoved([{ id: "o1", status: "COMPLETED", scheduledAhead: false }], now(v("a", "2027-02-01|15:00")), at)).toBe(false);
  });
});
