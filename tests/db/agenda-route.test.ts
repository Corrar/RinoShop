/**
 * Rota de vagas da agenda (o seletor de dia e período da sacola usa).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));

import { GET } from "@/app/api/loja/[slug]/agenda/route";

let store: { id: string; slug: string; offersServices: boolean; serviceAgenda: unknown };
const call = async (slug: string) => GET(new Request(`http://localhost/api/loja/${slug}/agenda`), { params: Promise.resolve({ slug }) });

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "acai-tropical" },
    select: { id: true, slug: true, offersServices: true, serviceAgenda: true },
  });
});
afterAll(async () => {
  await db.store.update({ where: { id: store.id }, data: { offersServices: store.offersServices, serviceAgenda: store.serviceAgenda ?? {} } });
  await db.$disconnect();
});

describe("GET /api/loja/[slug]/agenda", () => {
  it("loja de serviço com agenda devolve 14 dias, sem cache", async () => {
    await db.store.update({ where: { id: store.id }, data: { offersServices: true, serviceAgenda: { "6": { MORNING: 2 } } } });
    const res = await call(store.slug);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.agenda).toBe(true);
    expect(body.days).toHaveLength(14);
    const sat = body.days.find((d: { day: string }) => new Date(`${d.day}T12:00:00Z`).getUTCDay() === 6);
    expect(sat.periods.MORNING).toBe("free");
    expect(sat.periods.AFTERNOON).toBe("closed");
  });
  it("sem agenda (ou loja que não é serviço): agenda false e nenhum dia", async () => {
    await db.store.update({ where: { id: store.id }, data: { offersServices: false, serviceAgenda: { "6": { MORNING: 2 } } } });
    const body = await (await call(store.slug)).json();
    expect(body).toEqual({ agenda: false, days: [] });
  });
  it("loja que não existe: 404", async () => {
    expect((await call("nao-existe-xyz")).status).toBe(404);
  });
});
