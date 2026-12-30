/**
 * Agenda da loja por link secreto (o lojista assina no Google Agenda).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.10" }) }));

import { GET } from "@/app/calendario/[token]/agenda.ics/route";
import robots from "@/app/robots";
import { calendarOrders, newCalendarToken } from "@/lib/calendar-feed-server";

const NAME = "Teste Vitest agenda";
let store: { id: string; calendarToken: string | null };
let other: { id: string };
const call = (token: string) => GET(new Request(`http://localhost/calendario/${token}/agenda.ics`), { params: Promise.resolve({ token }) });
const day = slotDay(new Date(), 2);

// número de pedido sempre diferente: a loja não aceita dois pedidos com o mesmo número,
// e um sorteio repetido derrubava o teste de vez em quando
let seq = 1_000_000 + Math.floor(Math.random() * 1_000_000) * 100;
const nextNumber = () => ++seq;

async function order(storeId: string, status: "NEW" | "ACCEPTED" | "COMPLETED" | "CANCELLED", preferredSlot: string | null, customerName = NAME) {
  return db.order.create({
    data: {
      storeId,
      channel: "APP",
      status,
      number: nextNumber(),
      idemKey: randomUUID(),
      items: [{ productId: "p1", name: "Lavagem completa", qty: 1, unitPrice: 4000, note: "", options: [], answers: [{ q: "Modelo do carro", a: "Gol" }] }],
      itemCount: 1,
      subtotal: 4000,
      total: 4000,
      customerName,
      customerPhone: "18990001122",
      preferredSlot,
      mode: "PICKUP",
    },
    select: { id: true },
  });
}

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({ where: { slug: "acai-tropical" }, select: { id: true, calendarToken: true } });
  other = await db.store.findFirstOrThrow({ where: { id: { not: store.id } }, select: { id: true } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { customerName: { startsWith: NAME } } });
  await db.store.update({ where: { id: store.id }, data: { calendarToken: store.calendarToken } });
  await db.$disconnect();
});

describe("GET /calendario/[token]/agenda.ics", () => {
  it("token válido devolve a agenda só com os pedidos aceitos da loja", async () => {
    const token = newCalendarToken();
    await db.store.update({ where: { id: store.id }, data: { calendarToken: token } });
    const accepted = await order(store.id, "ACCEPTED", `${day}|MORNING`);
    const fresh = await order(store.id, "NEW", `${day}|AFTERNOON`);
    const cancelled = await order(store.id, "CANCELLED", `${day}|EVENING`);
    const noDay = await order(store.id, "ACCEPTED", null);
    const foreign = await order(other.id, "ACCEPTED", `${day}|MORNING`);
    const old = await order(store.id, "COMPLETED", `${slotDay(new Date(), -30)}|MORNING`);

    const res = await call(token);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    const body = await res.text();
    expect(body).toContain(`UID:pedido-${accepted.id}@vitraa.com.br`);
    for (const o of [fresh, cancelled, noDay, foreign, old]) expect(body).not.toContain(o.id);
    expect(body).toContain("Modelo do carro: Gol");
    expect(body).toContain(`DTSTART:${day.replace(/-/g, "")}T110000Z`);
  });

  it("loja de saúde: as respostas e o WhatsApp do cliente ficam só no painel", async () => {
    const health = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
    const token = newCalendarToken();
    const before = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { categoryId: true } });
    await db.store.update({ where: { id: store.id }, data: { calendarToken: token, categoryId: health.id } });
    try {
      const { id } = await order(store.id, "ACCEPTED", `${day}|10:00`);
      const body = await (await call(token)).text();
      expect(body).toContain(id);
      expect(body).not.toMatch(/Modelo do carro|WhatsApp/);
    } finally {
      await db.store.update({ where: { id: store.id }, data: before });
    }
  });

  it("token errado, curto ou vazio: 404 sem dizer por quê", async () => {
    for (const t of [newCalendarToken(), "abc", "%20"]) expect((await call(t)).status).toBe(404);
  });

  it("depois de gerar um link novo, o antigo para de funcionar", async () => {
    const oldToken = newCalendarToken();
    await db.store.update({ where: { id: store.id }, data: { calendarToken: oldToken } });
    expect((await call(oldToken)).status).toBe(200);
    const next = newCalendarToken();
    await db.store.update({ where: { id: store.id }, data: { calendarToken: next } });
    expect((await call(oldToken)).status).toBe(404);
    expect((await call(next)).status).toBe(200);
    await db.store.update({ where: { id: store.id }, data: { calendarToken: null } });
    expect((await call(next)).status).toBe(404);
  });

  it("o endereço da agenda não é proibido no robots.txt (o Google Agenda respeita o robots)", () => {
    const rules = [robots().rules].flat();
    const blocked = rules.flatMap((r) => [r.disallow ?? []].flat());
    expect(blocked.some((d) => "/calendario/x/agenda.ics".startsWith(d))).toBe(false);
  });

  it("dono desativado: a agenda para de responder", async () => {
    const token = newCalendarToken();
    const s = await db.store.update({ where: { id: store.id }, data: { calendarToken: token }, select: { ownerId: true } });
    expect((await call(token)).status).toBe(200);
    await db.user.update({ where: { id: s.ownerId }, data: { active: false } });
    try {
      expect((await call(token)).status).toBe(404);
    } finally {
      await db.user.update({ where: { id: s.ownerId }, data: { active: true } });
    }
  });

  it("o token tem 43 caracteres seguros para URL e nunca repete", () => {
    const a = newCalendarToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newCalendarToken()).not.toBe(a);
  });

  it("calendarOrders lê os itens gravados com segurança", async () => {
    const rows = await calendarOrders(store.id);
    expect(rows.every((r) => Array.isArray(r.items))).toBe(true);
  });
});
