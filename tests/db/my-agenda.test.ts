/** Minha agenda do cliente: o que entra, o que passou, de quem é, e o arquivo .ics. Lojas próprias, apagadas no fim. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { splitAgenda } from "@/lib/my-agenda";
import { rateLimitStoreKey } from "@/lib/rate-limit";

let user: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user }));
let ip = "";
const ips: string[] = [];
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => ip }));

const { hashOrderToken } = await import("@/lib/orders");
const { deviceAgenda, deviceLessons, myAgenda } = await import("@/lib/my-agenda-server");
const { GET } = await import("@/app/api/pedido/[id]/agenda.ics/route");
const { POST } = await import("@/app/api/agenda/route");
const { NextRequest } = await import("next/server");

const TAG = `minha-agenda-${randomUUID().slice(0, 8)}`;
// 28/12, 23h30 em Brasília e 22h30 em MS
const NOW = new Date("2026-12-29T02:30:00Z");
const KEY = "chave-do-pedido-de-teste";
/** a chave de cada pedido criado aqui */
const keys: Record<string, string> = {};
let maria = "";
let owner = "";
let studio = "";
let ms = "";
let food = "";
let n = 0;

const order = async (data: Partial<Prisma.OrderUncheckedCreateInput> = {}) => {
  const key = `${KEY}-${randomUUID()}`;
  const { id } = await db.order.create({
    data: {
      storeId: studio, userId: maria, channel: "APP", number: ++n, status: "ACCEPTED", mode: "PICKUP", preferredSlot: "2026-12-30|11:00", slotMinutes: 60, tokenHash: hashOrderToken(key),
      items: [{ productId: "p1", name: "Manicure", qty: 1, unitPrice: 4000, note: "", options: [] }], itemCount: 1, subtotal: 4000, total: 4000, customerName: "Maria", customerPhone: "18990000000",
      ...data,
    },
    select: { id: true },
  });
  keys[id] = key;
  return id;
};
const ics = (id: string, t?: string) => GET(new NextRequest(`http://localhost/api/pedido/${id}/agenda.ics${t ? `?t=${t}` : ""}`), { params: Promise.resolve({ id }) });
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/agenda", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeAll(async () => {
  const cat = async (slug: string) => (await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
  const person = async (k: string, role: "MERCHANT" | "CUSTOMER") => (await db.user.create({ data: { name: k, email: `${TAG}-${k}@teste.local`, passwordHash: "x", role }, select: { id: true } })).id;
  owner = await person("dona", "MERCHANT");
  maria = await person("maria", "CUSTOMER");
  const beauty = await cat("beleza");
  const other = (await db.category.findFirstOrThrow({ where: { slug: { notIn: ["beleza", "servicos"] }, stores: { some: { offersServices: false } } }, select: { id: true } })).id;
  const store = async (k: string, data: object) =>
    (await db.store.create({ data: { slug: `${TAG}-${k}`, ownerId: owner, categoryId: beauty, name: `Studio ${k}`, city: "Rinópolis", state: "SP", address: "Rua das Flores, 10", status: "ACTIVE", offersServices: true, ...data }, select: { id: true } })).id;
  studio = await store("a", {});
  ms = await store("ms", { state: "MS", city: "Três Lagoas" });
  food = await store("comida", { offersServices: false, categoryId: other });
});
beforeEach(() => {
  user = null;
  ip = randomUUID();
  ips.push(ip);
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [studio, ms, food] } } });
  await db.enrollment.deleteMany({ where: { storeId: { in: [studio, ms, food] } } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [studio, ms, food] } } });
  await db.user.deleteMany({ where: { id: { in: [owner, maria] } } });
  await db.rateLimit.deleteMany({ where: { key: { in: ips.flatMap((v) => [`agenda-ics:${v}`, `agenda:${v}`, `minha-agenda:${v}`]).map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("minha agenda", () => {
  it("traz o atendimento com tudo que a tela mostra", async () => {
    const id = await order({ professionalId: "ana", professionalName: "Ana" });
    expect(await myAgenda(maria)).toEqual([
      {
        orderId: id, enrollmentId: null, day: "2026-12-30", time: "11:00", period: null, minutes: 60, tz: "America/Sao_Paulo", services: "Manicure", productId: "p1", lines: 1, professional: "Ana", status: "ACCEPTED", mode: "PICKUP",
        store: { id: studio, slug: `${TAG}-a`, name: "Studio a", logoUrl: null, brandColor: expect.any(String), address: "Rua das Flores, 10, Centro, Rinópolis/SP", open: true },
      },
    ]);
  });
  it("cancelado, apagado do histórico, de outra pessoa, do WhatsApp e comida agendada ficam fora", async () => {
    const later = await order({ preferredSlot: "2027-02-20|09:00" });
    const period = await order({ preferredSlot: "2026-12-30|AFTERNOON", slotMinutes: null });
    const first = await order();
    await order({ status: "CANCELLED" });
    await order({ hiddenAt: NOW });
    await order({ userId: owner });
    await order({ channel: "WHATSAPP" });
    await order({ storeId: food, preferredSlot: "2026-12-30|19:00", slotMinutes: null });
    await order({ preferredSlot: null, slotMinutes: null });
    const all = await myAgenda(maria);
    expect(splitAgenda(all, NOW).upcoming.map((i) => i.orderId)).toEqual([first, period, later]);
    expect(all.find((i) => i.orderId === period)).toMatchObject({ time: null, period: "AFTERNOON", minutes: null });
    expect((await myAgenda(owner)).length).toBe(1);
  });
  it("já passou no relógio de cada loja: em MS ainda está acontecendo", async () => {
    const sp = await order({ preferredSlot: "2026-12-28|22:00" });
    const there = await order({ storeId: ms, preferredSlot: "2026-12-28|22:00" });
    const done = await order({ status: "COMPLETED", preferredSlot: "2026-12-30|10:00" });
    const night = await order({ preferredSlot: "2026-12-28|EVENING", slotMinutes: null });
    const { upcoming, past } = splitAgenda(await myAgenda(maria), NOW);
    expect(past.map((i) => i.orderId)).toEqual([done, sp]);
    expect(upcoming.map((i) => i.orderId)).toEqual([night, there]);
  });
  it("remarcar e cancelar aparecem na consulta seguinte", async () => {
    const id = await order();
    await db.order.update({ where: { id }, data: { preferredSlot: "2027-01-02|15:30", status: "NEW" } });
    expect(await myAgenda(maria)).toMatchObject([{ orderId: id, day: "2027-01-02", time: "15:30", status: "NEW" }]);
    await db.order.update({ where: { id }, data: { status: "CANCELLED" } });
    expect(await myAgenda(maria)).toEqual([]);
  });
  it("loja que saiu do ar continua na agenda, sem página para abrir", async () => {
    await order();
    await db.store.update({ where: { id: studio }, data: { status: "SUSPENDED" } });
    try {
      expect((await myAgenda(maria))[0].store.open).toBe(false);
    } finally {
      await db.store.update({ where: { id: studio }, data: { status: "ACTIVE" } });
    }
  });
});

describe("pedidos do aparelho, sem conta", () => {
  it("só com a chave certa de cada um, e a resposta não leva a chave nem o telefone", async () => {
    const mine = await order({ userId: null });
    const wrong = await order({ userId: null });
    expect((await deviceAgenda([{ id: mine, token: keys[mine] }, { id: wrong, token: "outra" }, { id: "nao-existe", token: KEY }], null)).map((i) => i.orderId)).toEqual([mine]);
    const res = await post({ orders: [{ id: mine, token: keys[mine] }] });
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    const text = await res.text();
    expect(JSON.parse(text).items.map((i: { orderId: string }) => i.orderId)).toEqual([mine]);
    for (const secret of [KEY, "18990000000", "tokenHash", "userId"]) expect(text).not.toContain(secret);
  });
  it("guardado numa conta: a chave antiga só vale para ela", async () => {
    const id = await order();
    const list = [{ id, token: keys[id] }];
    expect(await deviceAgenda(list, null)).toEqual([]);
    expect(await deviceAgenda(list, owner)).toEqual([]);
    expect((await deviceAgenda(list, maria)).length).toBe(1);
  });
  it("corpo estranho: recusa sem quebrar", async () => {
    for (const bad of ["{", { orders: "x" }, { orders: [{ id: 1 }] }, { orders: [{ id: "a\0", token: "b" }] }, { orders: Array(21).fill({ id: "a", token: "b" }) }]) expect((await post(bad)).status).toBe(400);
    expect(await (await post({ orders: [] })).json()).toEqual({ items: [] });
  });
  it("a tela aberta, que consulta sozinha, não gasta o limite dos horários da sacola", async () => {
    await post({ orders: [] });
    const used = (key: string) => db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(key) } });
    expect(await used(`minha-agenda:${ip}`)).not.toBeNull();
    expect(await used(`agenda:${ip}`)).toBeNull();
  });
});

describe("aulas", () => {
  const enroll = async (slots: (string | [string, string])[], data: Partial<Prisma.EnrollmentUncheckedCreateInput> = {}) => {
    const key = `${KEY}-${randomUUID()}`;
    const { id, lessons } = await db.enrollment.create({
      data: {
        storeId: ms, userId: maria, kind: "TRIAL", status: "CONFIRMED", tokenHash: hashOrderToken(key), idemKey: `${TAG}-${randomUUID()}`, courseName: "Conversação", studentName: "Aluna Exemplo", customerPhone: "18990000000",
        ...data,
        lessons: { create: slots.map((s) => ({ storeId: ms, minutes: 50, professionalId: "bia", professionalName: "Bia", ...(typeof s === "string" ? { slot: s } : { slot: s[0], status: s[1] }) })) },
      },
      select: { id: true, lessons: { orderBy: { slot: "asc" }, select: { id: true } } },
    });
    keys[id] = key;
    return { id, lessons: lessons.map((l) => l.id) };
  };

  it("entram na agenda da conta, uma por linha, junto com os atendimentos", async () => {
    const o = await order();
    const { id, lessons } = await enroll(["2026-12-29|20:00", "2026-12-31|20:00", ["2027-01-05|20:00", "CANCELLED"]]);
    const all = await myAgenda(maria);
    expect(splitAgenda(all, NOW).upcoming.map((i) => i.orderId)).toEqual([lessons[0], o, lessons[1]]);
    expect(all.find((i) => i.orderId === lessons[0])).toEqual({
      orderId: lessons[0], enrollmentId: id, day: "2026-12-29", time: "20:00", period: null, minutes: 50, tz: "America/Campo_Grande", services: "Conversação", productId: null, lines: 1, professional: "Bia", status: "CONFIRMED", mode: null,
      store: { id: ms, slug: `${TAG}-ms`, name: "Studio ms", logoUrl: null, brandColor: expect.any(String), address: "Rua das Flores, 10, Centro, Três Lagoas/MS", open: true },
    });
    expect(await myAgenda(owner)).toEqual([]);
  });
  it("a escola ainda não respondeu: a confirmar; aula dada ou falta de matrícula encerrada fica no passado", async () => {
    const wait = await enroll(["2026-12-29|20:00"], { status: "NEW" });
    const done = await enroll([["2026-12-10|20:00", "DONE"], ["2026-12-15|20:00", "MISSED"]], { status: "DONE" });
    const { upcoming, past } = splitAgenda(await myAgenda(maria), NOW);
    expect(upcoming.map((i) => [i.orderId, i.status])).toEqual([[wait.lessons[0], "NEW"]]);
    expect(past.map((i) => [i.orderId, i.status])).toEqual([[done.lessons[1], "CONFIRMED"], [done.lessons[0], "COMPLETED"]]);
  });
  describe("quem está numa turma", () => {
    // 28/12 (segunda), 19h30 em MS: a turma de seg e qua, das 19h às 20h, está no meio
    const CLASS_NOW = new Date("2026-12-28T23:30:00Z");
    const turma = async (data: Partial<Prisma.CourseClassUncheckedCreateInput> = {}, format = "CLASS") => {
      const { id: productId } = await db.product.create({ data: { storeId: ms, name: "Inglês", section: "Cursos", price: 25000, course: { format, lessonMin: 60, ...(format === "FLEX" && { lessonsMonth: 8 }) } }, select: { id: true } });
      const c = await db.courseClass.create({ data: { storeId: ms, productId, name: "Básico 1", days: [1, 3], start: 1140, end: 1200, seats: 5, teacher: "Bia", ...data }, select: { id: true } });
      return { productId, classId: c.id };
    };
    afterEach(async () => {
      await db.agendaBlock.deleteMany({ where: { storeId: ms } });
      await db.product.deleteMany({ where: { storeId: ms } });
    });

    it("vê as próximas aulas, com a de agora, e a semana em que a escola fecha fica sem", async () => {
      await db.agendaBlock.create({ data: { storeId: ms, day: "2027-01-01", endDay: "2027-01-05", start: 0, end: 1440, proId: null, note: "Recesso" } });
      const { id } = await enroll([], { kind: "ENROLL", ...(await turma()), courseName: "Inglês" });
      const all = await myAgenda(maria, CLASS_NOW);
      expect(all.slice(0, 4).map((i) => i.day)).toEqual(["2026-12-28", "2026-12-30", "2027-01-06", "2027-01-11"]);
      expect(all.at(-1)!.day).toBe("2027-02-24");
      expect(all[0]).toMatchObject({ enrollmentId: id, time: "19:00", minutes: 60, services: "Inglês", professional: "Bia", status: "CONFIRMED", lines: 1, store: { id: ms } });
      expect(new Set(all.map((i) => i.orderId)).size).toBe(all.length);
      expect(splitAgenda(all, CLASS_NOW).next!.day).toBe("2026-12-28");
    });
    it("só com a matrícula confirmada, na turma que ainda vale; sem conta, com a chave", async () => {
      const t = await turma();
      const flex = await turma({}, "FLEX");
      for (const data of [{ ...t, status: "NEW" }, { ...t, status: "WAITLIST" }, { ...t, status: "CANCELLED" }, { ...t, kind: "TRIAL" as const }, { ...flex }]) await enroll([], { kind: "ENROLL", ...data });
      expect(await myAgenda(maria, CLASS_NOW)).toEqual([]);
      const { id } = await enroll([], { kind: "ENROLL", ...t, userId: null });
      expect((await deviceLessons([{ id, token: keys[id] }], null, CLASS_NOW)).length).toBeGreaterThan(10);
      expect(await deviceLessons([{ id, token: "outra" }], null, CLASS_NOW)).toEqual([]);
    });
  });
  it("loja que não é de serviço também mostra as aulas do curso dela", async () => {
    await enroll(["2026-12-29|20:00"], { storeId: food });
    expect(await myAgenda(maria)).toHaveLength(1);
  });
  it("sem conta: só com a chave certa; guardada numa conta, só para ela; a resposta não leva a chave", async () => {
    const mine = await enroll(["2026-12-29|20:00", "2026-12-31|20:00"], { userId: null });
    const wrong = await enroll(["2026-12-29|20:00"], { userId: null });
    const hers = await enroll(["2026-12-29|20:00"]);
    const list = [{ id: mine.id, token: keys[mine.id] }, { id: wrong.id, token: "outra" }, { id: hers.id, token: keys[hers.id] }];
    expect((await deviceLessons(list, null)).map((i) => i.orderId).sort()).toEqual([...mine.lessons].sort());
    expect(await deviceLessons(list, owner)).toHaveLength(2);
    expect(await deviceLessons(list, maria)).toHaveLength(3);
    const guest = await order({ userId: null });
    const res = await post({ orders: [{ id: guest, token: keys[guest] }], enrollments: [list[0]] });
    const text = await res.text();
    expect(JSON.parse(text).items.map((i: { orderId: string }) => i.orderId).sort()).toEqual([guest, ...mine.lessons].sort());
    for (const secret of [KEY, "18990000000", "Aluna Exemplo", "tokenHash", "userId"]) expect(text).not.toContain(secret);
    // a chave de uma matrícula não abre um pedido, nem o contrário
    expect(await (await post({ orders: [list[0]], enrollments: [{ id: guest, token: keys[guest] }] })).json()).toEqual({ items: [] });
    expect((await post({ orders: [], enrollments: Array(21).fill({ id: "a", token: "b" }) })).status).toBe(400);
  });
});

describe("arquivo .ics do horário", () => {
  it("sai para o dono do pedido, com o link dele; sem conta, para quem tem a chave, que não vai dentro", async () => {
    const mine = await order();
    const guest = await order({ userId: null });
    for (const [id, who, t, page] of [[mine, maria, undefined, `/pedido/${mine}`], [guest, null, keys[guest], "/agenda"]] as const) {
      user = who ? { id: who } : null;
      const res = await ics(id, t);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
      expect(res.headers.get("Cache-Control")).toContain("no-store");
      const body = (await res.text()).replace(/\r\n /g, "");
      expect(body).toContain("DTSTART:20261230T140000Z");
      expect(body).toContain(`${page}\r\n`);
      for (const secret of [KEY, "Maria", "18990000000"]) expect(body).not.toContain(secret);
    }
  });
  it("outra pessoa, chave errada, cancelado, sem dia ou só com período: não encontrado", async () => {
    const id = await order();
    expect((await ics(id)).status).toBe(404);
    expect((await ics(id, "errada")).status).toBe(404);
    // já é de uma conta: a chave sozinha não abre
    expect((await ics(id, keys[id])).status).toBe(404);
    user = { id: owner };
    expect((await ics(id)).status).toBe(404);
    user = null;
    for (const o of [{ userId: null, status: "CANCELLED" }, { userId: null, preferredSlot: null, slotMinutes: null }, { userId: null, preferredSlot: "2026-12-30|MORNING", slotMinutes: null }]) {
      const gone = await order(o as Partial<Prisma.OrderUncheckedCreateInput>);
      expect((await ics(gone, keys[gone])).status).toBe(404);
    }
    expect((await ics("nao-existe", KEY)).status).toBe(404);
  });
});
