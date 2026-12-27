/** Lembretes de 3 h e 1 h pela fila: um de cada, mesmo com a mensagem repetida, e nenhum quando o dia mudou. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierWorld } from "./courier-fixtures";
import { makeDay, makeDeal, subscribe } from "./courier-ops-kit";

const out = vi.hoisted(() => ({ push: [] as { to: string; title: string; body: string }[], down: false }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 503;
    body = "";
  }
  const sendNotification = async (s: { endpoint: string }, body: string) => {
    if (out.down) throw new WebPushError();
    out.push.push({ to: s.endpoint.split("/").pop()!, ...JSON.parse(body) });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { queueDay, handleDay, queueDueDays } = await import("@/lib/courier/queue");

const w = courierWorld(`moto-fila-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000;
/** 18h em Rinópolis, 17h em Três Lagoas */
const START = new Date("2031-01-10T21:00:00Z");
const before = (h: number, min = 0) => new Date(START.getTime() - h * HOUR - min * 60_000);
let sends: { id: string; delay: number }[] = [];
const send = async (id: string, delay: number) => void sends.push({ id, delay });

beforeAll(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", "");
});
beforeEach(() => {
  out.push.length = 0;
  out.down = false;
  sends = [];
});
afterAll(async () => {
  await w.clean();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

async function booked(day: object = {}, deal: object = {}, store: object = {}) {
  const s = await w.store(store);
  const r = await w.rider();
  await Promise.all([subscribe(s.owner.id), subscribe(r.user.id)]);
  const d = await makeDeal(s.store.id, r.profile.id, START, { acceptedAt: before(72), ...deal });
  return { owner: s.owner, user: r.user, dayId: (await makeDay(d, START, day)).id };
}
const to = (u: { id: string }) => out.push.filter((p) => p.to === u.id);
const row = (id: string) => db.courierDay.findUniqueOrThrow({ where: { id } });

describe("marcar na fila", () => {
  it("sem a fila da Vercel: devolve false e não lança", async () => {
    const { dayId } = await booked();
    expect(await queueDay(dayId, before(10))).toBe(false);
    expect(await queueDueDays(before(10))).toEqual({ queued: 0, failed: 0 });
  });

  it("espera até 3 h antes; no máximo 6 dias", async () => {
    const { dayId } = await booked({}, { acceptedAt: before(24 * 30) });
    expect(await queueDay(dayId, before(10), send)).toBe(true);
    expect(await queueDay(dayId, before(24 * 20), send)).toBe(true);
    expect(sends).toEqual([{ id: dayId, delay: 7 * 3600 }, { id: dayId, delay: 6 * 86_400 }]);
  });

  it("fechado depois das 3 h: só o de 1 h; fechado em cima da hora: nenhum", async () => {
    const a = await booked({}, { acceptedAt: before(2) });
    expect(await queueDay(a.dayId, before(2), send)).toBe(true);
    expect(sends[0].delay).toBe(3600);
    const b = await booked({}, { acceptedAt: before(0, 40) });
    expect(await queueDay(b.dayId, before(0, 40), send)).toBe(false);
    expect(await handleDay(b.dayId, before(0, 30), send)).toBe("skipped");
    expect(out.push).toEqual([]);
  });

  it("dia desmarcado, contrato desfeito ou id que não existe: não marca", async () => {
    const a = await booked({ cancelledAt: before(50) });
    const b = await booked({}, { status: "CANCELLED" });
    for (const id of [a.dayId, b.dayId, "nao-existe"]) expect(await queueDay(id, before(10), send)).toBe(false);
  });

  it("a fila recusa: tenta 3 vezes, devolve false e não lança", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { dayId } = await booked();
    let tries = 0;
    const broken = async () => {
      tries++;
      throw new Error("fila fora do ar");
    };
    expect(await queueDay(dayId, before(10), broken)).toBe(false);
    expect(tries).toBe(3);
    log.mockRestore();
  });

  it("passada diária: o que vence até a próxima, e um que falha não segura os outros", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const [near, bad, cancelled] = [await booked(), await booked(), await booked({ cancelledAt: before(50) })];
    const far = await booked();
    await db.courierDay.update({ where: { id: far.dayId }, data: { startsAt: new Date(START.getTime() + 40 * HOUR), endsAt: new Date(START.getTime() + 45 * HOUR) } });
    const picky = async (id: string, delay: number) => {
      if (id === bad.dayId) throw new Error("fila fora do ar");
      return send(id, delay);
    };
    const res = await queueDueDays(before(15), picky);
    expect(res.failed).toBe(1);
    const ids = sends.map((s) => s.id);
    expect(ids).toContain(near.dayId);
    expect(ids).not.toContain(cancelled.dayId);
    expect(ids).not.toContain(far.dayId);
    expect(res.queued).toBe(ids.length);
    log.mockRestore();
  });
});

describe("a fila entregou", () => {
  it("cedo demais: espera de novo, sem avisar", async () => {
    const { dayId } = await booked();
    expect(await handleDay(dayId, before(3, 1), send)).toBe("requeued");
    expect(sends).toEqual([{ id: dayId, delay: 60 }]);
    expect(out.push).toEqual([]);
  });

  it("3 h antes: pergunta ao motoboy uma vez, mesmo com a mensagem repetida, e marca o de 1 h", async () => {
    const { dayId, user, owner } = await booked();
    expect(await handleDay(dayId, before(3), send)).toBe("sent");
    expect(await handleDay(dayId, before(3), send)).toBe("requeued");
    await Promise.all([handleDay(dayId, before(2, 59), send), handleDay(dayId, before(2, 59), send)]);
    expect(to(user)).toHaveLength(1);
    expect(to(user)[0]).toMatchObject({ title: "Hoje às 18h: Pizzaria X", body: expect.stringContaining("Você vai?") });
    expect(to(owner)).toEqual([]);
    expect(sends[0]).toEqual({ id: dayId, delay: 2 * 3600 });
    expect((await row(dayId)).remindedAt).toEqual(before(3));
  });

  it("1 h antes sem resposta: avisa os dois; quem já confirmou ou chegou não é incomodado", async () => {
    const a = await booked({ remindedAt: before(3) });
    expect(await handleDay(a.dayId, before(1), send)).toBe("sent");
    expect(await handleDay(a.dayId, before(1), send)).toBe("skipped");
    expect([to(a.user).length, to(a.owner).length]).toEqual([1, 1]);
    expect(to(a.owner)[0]).toMatchObject({ title: "João ainda não confirmou", body: "Hoje às 18h. Quer falar com ele?" });
    expect((await row(a.dayId)).nudgedAt).toEqual(before(1));
    out.push.length = 0;
    for (const more of [{ goingAt: before(2) }, { arrivedAt: before(1) }]) {
      const b = await booked({ remindedAt: before(3), ...more });
      expect(await handleDay(b.dayId, before(1), send)).toBe("skipped");
    }
    expect(out.push).toEqual([]);
  });

  it("desmarcado no meio-tempo, ou já começou: nenhum aviso", async () => {
    const a = await booked({ cancelledAt: before(4) });
    const b = await booked();
    expect(await handleDay(a.dayId, before(3), send)).toBe("skipped");
    expect(await handleDay(b.dayId, START, send)).toBe("skipped");
    expect([out.push, sends]).toEqual([[], []]);
  });

  it("o relógio é o da loja, e depois da meia-noite não é hoje", async () => {
    const a = await booked({}, {}, { city: "Três Lagoas", state: "MS" });
    await handleDay(a.dayId, before(3), send);
    expect(to(a.user)[0].title).toBe("Hoje às 17h: Pizzaria X");
    const late = new Date("2031-01-12T04:00:00Z");
    const b = await booked();
    await db.courierDay.update({ where: { id: b.dayId }, data: { startsAt: late, endsAt: new Date(late.getTime() + 3 * HOUR) } });
    await handleDay(b.dayId, new Date(late.getTime() - 3 * HOUR), send);
    expect(to(b.user)[0].title).toBe("Amanhã à 1h: Pizzaria X");
  });

  it("nada saiu: solta a marca e lança, e a próxima tentativa da fila avisa", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { dayId, user } = await booked();
    out.down = true;
    await expect(handleDay(dayId, before(3), send)).rejects.toThrow("nenhum aviso saiu");
    expect((await row(dayId)).remindedAt).toBeNull();
    // se a fila desistir da de 3 h, a de 1 h antes já está marcada
    expect(sends).toEqual([{ id: dayId, delay: 2 * 3600 }]);
    out.down = false;
    expect(await handleDay(dayId, before(2, 59), send)).toBe("sent");
    expect(to(user)).toHaveLength(1);
    log.mockRestore();
  });

  it("pessoa sem aparelho: não fica tentando à toa", async () => {
    const { dayId, user } = await booked();
    await db.pushSubscription.deleteMany({ where: { userId: user.id } });
    expect(await handleDay(dayId, before(3), send)).toBe("requeued");
    expect((await row(dayId)).remindedAt).toEqual(before(3));
  });
});
