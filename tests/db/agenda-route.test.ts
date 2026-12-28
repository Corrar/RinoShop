/**
 * Rota de vagas da agenda (o seletor de dia e período da sacola usa).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));

import { GET } from "@/app/api/loja/[slug]/agenda/route";

let store: { id: string; slug: string; offersServices: boolean; serviceAgenda: unknown; booking: unknown; openingHours: string };
const call = async (slug: string, query = "") =>
  GET(new Request(`http://localhost/api/loja/${slug}/agenda${query}`), { params: Promise.resolve({ slug }) });

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "acai-tropical" },
    select: { id: true, slug: true, offersServices: true, serviceAgenda: true, booking: true, openingHours: true },
  });
});
afterAll(async () => {
  await db.store.update({
    where: { id: store.id },
    data: {
      offersServices: store.offersServices,
      serviceAgenda: store.serviceAgenda ?? {},
      booking: store.booking ?? {},
      openingHours: store.openingHours,
    },
  });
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

describe("GET /api/loja/[slug]/agenda com horário marcado", () => {
  const HOURS = JSON.stringify({ "6": [["08:00", "12:00"], ["14:00", "18:00"]] });
  const pros = [
    { id: "ana", name: "Ana", days: [6] },
    { id: "bia", name: "Bia", days: [1] },
  ];
  // um sábado que não é hoje (hoje, os horários dependem da hora do teste)
  const saturday = (days: { day: string }[]) => days.slice(1).find((d) => new Date(`${d.day}T12:00:00Z`).getUTCDay() === 6) as { day: string; times: string[] };

  beforeAll(async () => {
    await db.store.update({
      where: { id: store.id },
      data: { offersServices: true, serviceAgenda: {}, openingHours: HOURS, booking: { mode: "TIME", step: 30, pros } },
    });
  });

  it("sem a duração da sacola, não há o que marcar", async () => {
    const body = await (await call(store.slug)).json();
    expect(body.agenda).toBe(false);
    expect(body.mode).toBe("time");
  });

  it("com a duração, devolve as profissionais e os horários livres de cada dia", async () => {
    const res = await call(store.slug, "?min=60");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ agenda: true, mode: "time", pros: [{ id: "ana", name: "Ana" }, { id: "bia", name: "Bia" }] });
    // mês de verdade no seletor: 60 dias seguidos, também os sem horário
    expect(body.days).toHaveLength(60);
    expect(body.days[59].times.every((t: string) => /^\d\d:\d\d$/.test(t))).toBe(true);
    const sat = saturday(body.days);
    expect(sat.times).toContain("08:00");
    expect(sat.times).toContain("17:00");
    expect(sat.times).not.toContain("11:30");
  });

  it("profissional escolhida: só os dias dela; desconhecida: nada", async () => {
    const bia = await (await call(store.slug, "?min=60&pro=bia")).json();
    expect(saturday(bia.days).times).toEqual([]);
    const zeca = await (await call(store.slug, "?min=60&pro=zeca")).json();
    expect(zeca.days.every((d: { times: string[] }) => d.times.length === 0)).toBe(true);
  });

  it("duração absurda não quebra", async () => {
    const body = await (await call(store.slug, "?min=abc")).json();
    expect(body.agenda).toBe(false);
    const huge = await (await call(store.slug, "?min=99999")).json();
    expect(huge.days.every((d: { times: string[] }) => d.times.length === 0)).toBe(true);
  });
});
