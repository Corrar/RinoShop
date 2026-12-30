/**
 * Agenda que anda sozinha: horário que nasce confirmado, limite por pessoa, remarcar e cancelar pelo cliente,
 * e os avisos da loja. Loja própria, apagada no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { orderLimits } from "@/lib/order-limits";
import { weekdayOf } from "@/lib/calendar-grid";
import { rateLimitStoreKey } from "@/lib/rate-limit";
import { slotDay } from "@/lib/preferred-slot";
import { MAX_OPEN_SLOTS } from "@/lib/slot-change";

const push = vi.hoisted(() => ({ sent: [] as { title: string; body: string; url: string; tag: string }[] }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  return { default: { sendNotification: async (_s: unknown, body: string) => void push.sent.push(JSON.parse(body)), generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _h: string, text: string) => {
    mail.sent.push({ to, subject, text });
    return true;
  },
}));
const google = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/lib/google-calendar-sync", async (orig) => ({
  ...(await orig<typeof import("@/lib/google-calendar-sync")>()),
  syncOrderToGoogle: async (id: string) => void google.calls.push(`grava ${id}`),
  removeDeletedOrderFromGoogle: async (o: { id: string }) => void google.calls.push(`tira ${o.id}`),
}));
const queue = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("@/lib/scheduled-queue", () => ({ queueReminder: async (id: string) => void queue.ids.push(id) }));
let user: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// o que sai depois da resposta entra numa lista, para o teste esperar
const later: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => void later.push(Promise.resolve(f())) }));
const settle = async () => {
  while (later.length) await later.shift();
};
let ip = "";
const ips: string[] = [];
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => ip }));

const { advanceOrder, cancelOrderByCustomer, claimOrderPix, createAppOrder, getOrderBoard, getTrackedOrder, trackingSnapshot } = await import("@/lib/orders");
const { moveOptions, moveSlot, notifySlotMoved } = await import("@/lib/slot-move");
const { notifyCustomerCancelled, remindStoreIfWaiting } = await import("@/lib/push");
const { placeOrder } = await import("@/app/(site)/loja/[slug]/actions");
const { cancelMyOrder, moveMyOrder } = await import("@/app/(site)/pedido/[id]/actions");
const { GET } = await import("@/app/api/pedido/[id]/horarios/route");
const { NextRequest } = await import("next/server");

const TAG = `agenda-${randomUUID().slice(0, 8)}`;
const DAY = slotDay(new Date(), 5);
const NEXT = slotDay(new Date(), 6);
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const HOURS = JSON.stringify(Object.fromEntries(EVERY.map((d) => [d, [["08:00", "18:00"]]])));
const ANA = { id: "ana", name: "Ana", days: EVERY };
const BIA = { id: "bia", name: "Bia", days: EVERY };
const auto = { mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 };
const PHONE = "18990000000";
let ownerId = "";
let anaId = "";
let storeId = "";
const items: Record<"plain" | "from" | "quote", string> = { plain: "", from: "", quote: "" };

const setBooking = (booking: object) => db.store.update({ where: { id: storeId }, data: { booking } });
const bag = (preferredSlot: string, o: { product?: keyof typeof items; pro?: string | null; phone?: string; idemKey?: string; mode?: "PICKUP" | "DELIVERY" } = {}) => ({
  idemKey: o.idemKey ?? randomUUID(),
  storeId,
  lines: [{ productId: items[o.product ?? "plain"], qty: 1, note: "" }],
  mode: o.mode ?? ("PICKUP" as const),
  coupon: null,
  customer: { name: "Maria", phone: o.phone ?? PHONE, address: o.mode === "DELIVERY" ? "Rua A, 1" : "", reference: "" },
  payment: (o.product === "quote" ? null : "PIX") as "PIX" | null,
  changeFor: null,
  preferredSlot,
  professionalId: o.pro ?? null,
});
const book = (slot: string, o: Parameters<typeof bag>[1] = {}, userId: string | null = null) => createAppOrder(bag(slot, o), userId);
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const hoursBefore = (slot: string, h: number) => new Date(new Date(`${slot.replace("|", "T")}:00-03:00`).getTime() - h * 3_600_000);

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  anaId = (await db.user.create({ data: { name: "Maria", email: `${TAG}-m@teste.local`, passwordHash: "x" }, select: { id: true } })).id;
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Studio Exemplo", pickupAvailable: true, deliveryAvailable: true, offersServices: true, openingHours: HOURS, pixKey: "teste@exemplo.com", state: "SP" },
      select: { id: true },
    })
  ).id;
  const product = async (name: string, priceType: string, price: number) => (await db.product.create({ data: { storeId, name, price, priceType, durationMin: 60 }, select: { id: true } })).id;
  items.plain = await product("Manicure", "FIXED", 4000);
  items.from = await product("Alongamento", "FROM", 9000);
  items.quote = await product("Decoração", "QUOTE", 0);
});
beforeEach(async () => {
  user = null;
  ip = randomUUID();
  ips.push(ip);
  await setBooking(auto);
});
afterEach(async () => {
  await settle();
  push.sent.length = mail.sent.length = google.calls.length = queue.ids.length = 0;
  await db.order.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.pushSubscription.deleteMany({ where: { userId: ownerId } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, anaId] } } });
  const who = ips.map((v) => ({ userId: null, ip: v, phone: PHONE, storeId }));
  const keys = [...who.flatMap((s) => orderLimits(s).map((l) => l.key)), ...ips.flatMap((v) => [`order-move:${v}`, `order-cancel:${v}`, `horarios:${v}`])];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("confirmar sozinho", () => {
  it("nasce aceito, com a hora do aceite; 'a partir de' também", async () => {
    for (const [slot, product] of [["09:00", "plain"], ["11:00", "from"]] as const) {
      const o = await book(`${DAY}|${slot}`, { product });
      expect(o.status).toBe("ACCEPTED");
      expect(await row(o.id)).toMatchObject({ status: "ACCEPTED", acceptedAt: expect.any(Date), slotMinutes: 60 });
    }
  });
  it("sob orçamento, no endereço do cliente ou loja sem a opção: espera o aceite, como antes", async () => {
    expect((await book(`${DAY}|09:00`, { product: "quote" })).status).toBe("NEW");
    expect((await book(`${DAY}|10:00`, { mode: "DELIVERY" })).status).toBe("NEW");
    await setBooking({ mode: "TIME", step: 30, pros: [] });
    const o = await book(`${DAY}|11:00`);
    expect(await row(o.id)).toMatchObject({ status: "NEW", acceptedAt: null });
  });
  it("cinco horários em aberto por WhatsApp ou conta; o que passou ou foi cancelado não conta; loja sem a opção não limita", async () => {
    const times = ["08:00", "09:00", "10:00", "11:00", "12:00"];
    expect(times).toHaveLength(MAX_OPEN_SLOTS);
    const made = [];
    for (const t of times) made.push(await book(`${DAY}|${t}`));
    await expect(book(`${DAY}|13:00`)).rejects.toThrow("Você já tem 5 horários marcados nesta loja");
    // o mesmo celular sem o nono dígito, e outra pessoa
    await expect(book(`${DAY}|13:00`, { phone: "1890000000" })).rejects.toThrow("Você já tem 5 horários");
    await book(`${DAY}|13:00`, { phone: "18990000001" });
    await db.order.update({ where: { id: made[0].id }, data: { status: "CANCELLED" } });
    await db.order.update({ where: { id: made[1].id }, data: { preferredSlot: `${slotDay(new Date(), -1)}|09:00` } });
    await book(`${DAY}|14:00`);
    // pela conta, com outro número
    await db.order.updateMany({ where: { storeId, customerPhone: PHONE }, data: { userId: anaId } });
    await book(`${DAY}|15:00`, { phone: "18990000002" }, anaId);
    await expect(book(`${DAY}|16:00`, { phone: "18990000003" }, anaId)).rejects.toThrow("Você já tem 5 horários");
    await setBooking({ mode: "TIME", step: 30, pros: [] });
    await expect(book(`${DAY}|16:00`)).resolves.toBeTruthy();
  });
  it("o envio diz `auto`, avisa a loja e marca Google e lembrete; o reenvio devolve o estado e não avisa de novo", async () => {
    await db.pushSubscription.create({ data: { userId: ownerId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    const sent = bag(`${DAY}|09:00`);
    const r = await placeOrder(sent);
    expect(r).toMatchObject({ ok: true, auto: true });
    expect(r).not.toHaveProperty("status");
    await settle();
    const id = r.ok ? r.orderId : "";
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0].title).toMatch(/^Horário marcado #\d+ · Studio Exemplo$/);
    expect(push.sent[0].body).toContain("Já está confirmado. Toque para ver.");
    expect(google.calls).toEqual([`grava ${id}`]);
    expect(queue.ids).toEqual([id]);
    const again = await placeOrder(sent);
    expect(again).toMatchObject({ ok: true, orderId: id, status: "ACCEPTED" });
    expect(again).not.toHaveProperty("auto");
    await settle();
    expect(push.sent).toHaveLength(1);
  });
  it("loja sem aparelho: o e-mail também diz que já está confirmado", async () => {
    await placeOrder(bag(`${DAY}|09:00`));
    await settle();
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].subject).toMatch(/^Horário marcado #/);
    expect(mail.sent[0].text).toContain("Maria marcou um horário para atendimento no local.");
    expect(mail.sent[0].text).toContain("Já está confirmado.");
  });
});

const move = (o: { id: string; token: string }, slot: string, professionalId: string | null = null, now?: Date) =>
  moveSlot({ orderId: o.id, token: o.token, viewerId: null, slot, professionalId }, now);

describe("remarcar", () => {
  it("troca, libera o horário antigo, zera os lembretes e continua confirmado", async () => {
    const o = await book(`${DAY}|09:00`);
    const old = new Date(Date.now() - 60_000);
    await db.order.update({ where: { id: o.id }, data: { slotDayRemindedAt: old, slotHourRemindedAt: old, storeRemindedAt: old, etaMinutes: 30, acceptedAt: old } });
    const r = await move(o, `${NEXT}|14:00`);
    expect(r).toMatchObject({ status: "ACCEPTED", from: { slot: `${DAY}|09:00` }, to: { slot: `${NEXT}|14:00` } });
    const saved = await row(o.id);
    expect(saved).toMatchObject({ preferredSlot: `${NEXT}|14:00`, slotMoves: 1, slotDayRemindedAt: null, slotHourRemindedAt: null, storeRemindedAt: null, etaMinutes: null, slotMinutes: 60 });
    expect(saved.acceptedAt!.getTime()).toBeGreaterThan(old.getTime());
    await expect(book(`${DAY}|09:00`, { phone: "18990000001" })).resolves.toBeTruthy();
  });
  it("loja que confirma na mão: volta a esperar o aceite", async () => {
    await setBooking({ ...auto, auto: false });
    const o = await book(`${DAY}|09:00`);
    await db.order.update({ where: { id: o.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    expect((await move(o, `${DAY}|10:00`)).status).toBe("NEW");
    expect(await row(o.id)).toMatchObject({ status: "NEW", acceptedAt: null });
  });
  it("o próprio horário não atrapalha: dá para andar meia hora; o mesmo horário não é troca", async () => {
    const o = await book(`${DAY}|09:00`);
    await expect(move(o, `${DAY}|09:00`)).rejects.toThrow("Esse já é o seu horário");
    await expect(move(o, `${DAY}|09:30`)).resolves.toBeTruthy();
  });
  it("muda só a profissional; a que não atende nesse horário recusa", async () => {
    await setBooking({ ...auto, pros: [ANA, BIA] });
    const o = await book(`${DAY}|09:00`, { pro: "ana" });
    await expect(move(o, `${DAY}|09:00`, "ana")).rejects.toThrow("Esse já é o seu horário");
    await book(`${DAY}|11:00`, { pro: "bia", phone: "18990000001" });
    await expect(move(o, `${DAY}|11:00`, "bia")).rejects.toThrow("acabou de ser marcado");
    await expect(move(o, `${DAY}|10:00`, "zeca")).rejects.toThrow("não está mais na agenda");
    await move(o, `${DAY}|09:00`, "bia");
    expect(await row(o.id)).toMatchObject({ professionalId: "bia", professionalName: "Bia", slotMoves: 1 });
  });
  it("dois clientes disputando o mesmo horário: só um leva, e o outro fica onde estava", async () => {
    const a = await book(`${DAY}|09:00`);
    const b = await book(`${DAY}|10:00`, { phone: "18990000001" });
    const r = await Promise.allSettled([move(a, `${DAY}|15:00`), move(b, `${DAY}|15:00`), book(`${DAY}|15:00`, { phone: "18990000002" })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.flatMap((x) => (x.status === "rejected" ? [String(x.reason.message)] : [])).every((m) => m.includes("acabou de ser marcado"))).toBe(true);
    const at15 = await db.order.findMany({ where: { storeId, preferredSlot: `${DAY}|15:00` } });
    expect(at15).toHaveLength(1);
    // dois toques juntos no mesmo pedido: nunca somam duas trocas para o mesmo lugar
    await Promise.allSettled([move(a, `${NEXT}|08:00`), move(a, `${NEXT}|08:00`)]);
    expect(await db.order.count({ where: { storeId, preferredSlot: `${NEXT}|08:00` } })).toBe(1);
  });
  it("prazo, três trocas, Pix, dono e horário inválido", async () => {
    const o = await book(`${DAY}|09:00`);
    await expect(move(o, `${NEXT}|09:00`, null, hoursBefore(`${DAY}|09:00`, 11.9))).rejects.toThrow("até 12 horas antes");
    await expect(move(o, `${NEXT}|09:00`, null, hoursBefore(`${DAY}|09:00`, 12.1))).resolves.toBeTruthy();
    for (const bad of [`${NEXT}|07:00`, `${NEXT}|10:10`, `${NEXT}|17:30`, `${slotDay(new Date(), 60)}|09:00`, `${slotDay(new Date(), -1)}|09:00`]) await expect(move(o, bad)).rejects.toThrow("não está mais disponível");
    for (const bad of ["", `${NEXT}|MORNING`, "x|09:00"]) await expect(move(o, bad)).rejects.toThrow("Escolha o dia e o horário");
    await expect(move({ id: o.id, token: "outro" }, `${NEXT}|10:00`)).rejects.toThrow("Pedido não encontrado.");
    await expect(moveSlot({ orderId: o.id, token: null, viewerId: anaId, slot: `${NEXT}|10:00`, professionalId: null })).rejects.toThrow("Pedido não encontrado.");
    await db.order.update({ where: { id: o.id }, data: { pixClaimedAt: new Date() } });
    await expect(move(o, `${NEXT}|10:00`)).rejects.toThrow("já tem pagamento");
    await db.order.update({ where: { id: o.id }, data: { pixClaimedAt: null, slotMoves: 3 } });
    await expect(move(o, `${NEXT}|10:00`)).rejects.toThrow("já foi trocado 3 vezes");
    await db.order.update({ where: { id: o.id }, data: { slotMoves: 0, status: "COMPLETED" } });
    await expect(move(o, `${NEXT}|10:00`)).rejects.toThrow("já foi finalizado");
  });
  it("até 60 dias à frente, para marcar e para trocar; férias lá longe também fecham", async () => {
    const [last, out] = [slotDay(new Date(), 59), slotDay(new Date(), 60)];
    const o = await book(`${slotDay(new Date(), 40)}|09:00`);
    await expect(book(`${out}|09:00`)).rejects.toThrow("Escolha o dia e o horário");
    const free = async () => (await moveOptions({ orderId: o.id, token: o.token, viewerId: null })).days(null);
    expect(await free()).toHaveLength(60);
    expect((await free()).at(-1)).toMatchObject({ day: last, times: expect.arrayContaining(["09:00"]) });
    await db.agendaBlock.create({ data: { storeId, day: slotDay(new Date(), 50), endDay: slotDay(new Date(), 80), start: 0, end: 1440 } });
    expect((await free()).filter((d) => d.times.length).at(-1)!.day).toBe(slotDay(new Date(), 49));
    await expect(move(o, `${last}|09:00`)).rejects.toThrow("acabou de ser marcado");
    await expect(book(`${last}|09:00`, { phone: "18990000001" })).rejects.toThrow("acabou de ser marcado");
    await db.agendaBlock.deleteMany({ where: { storeId } });
    expect(await move(o, `${last}|09:00`)).toMatchObject({ to: { slot: `${last}|09:00` } });
    // dois clientes no mesmo horário do dia 59: só um leva
    const race = await Promise.allSettled(["18990000001", "18990000002"].map((phone) => book(`${last}|14:00`, { phone })));
    expect(race.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    // quem já estava lá longe não some para o próximo
    await expect(book(`${last}|09:30`, { phone: "18990000001" })).rejects.toThrow("acabou de ser marcado");
  });
  it("loja que não deixa trocar, bloqueio no caminho e loja fora do ar", async () => {
    const o = await book(`${DAY}|09:00`);
    await db.agendaBlock.create({ data: { storeId, day: NEXT, endDay: NEXT, start: 0, end: 1440 } });
    await expect(move(o, `${NEXT}|10:00`)).rejects.toThrow("acabou de ser marcado");
    await expect(book(`${NEXT}|10:00`, { phone: "18990000001" })).rejects.toThrow("acabou de ser marcado");
    await setBooking({ mode: "TIME", step: 30, pros: [], auto: true });
    await expect(move(o, `${DAY}|10:00`)).rejects.toThrow("fale com a loja");
    await setBooking(auto);
    await db.store.update({ where: { id: storeId }, data: { deletedAt: new Date() } });
    try {
      await expect(move(o, `${DAY}|10:00`)).rejects.toThrow("não está mais disponível no app");
    } finally {
      await db.store.update({ where: { id: storeId }, data: { deletedAt: null } });
    }
  });
  it("opções do seletor: o próprio horário não ocupa nem aparece; bloqueio e outros clientes saem", async () => {
    const o = await book(`${DAY}|09:00`);
    await book(`${DAY}|11:00`, { phone: "18990000001" });
    await db.agendaBlock.create({ data: { storeId, day: DAY, endDay: DAY, start: 13 * 60, end: 18 * 60 } });
    const r = await moveOptions({ orderId: o.id, token: o.token, viewerId: null });
    expect(r.minutes).toBe(60);
    expect(r.days(null).find((d) => d.day === DAY)!.times).toEqual(["08:00", "08:30", "09:30", "10:00", "12:00"]);
    const call = (q: string) => GET(new NextRequest(`http://localhost/api/pedido/${o.id}/horarios${q}`), { params: Promise.resolve({ id: o.id }) });
    const ok = await call(`?t=${o.token}`);
    expect(ok.headers.get("Cache-Control")).toContain("no-store");
    expect(await ok.json()).toEqual({ pros: [], days: r.days(null), auto: true });
    expect((await call("")).status).toBe(404);
    await setBooking({ mode: "TIME", step: 30, pros: [] });
    const no = await call(`?t=${o.token}`);
    expect(no.status).toBe(409);
    expect(await no.json()).toMatchObject({ days: [], error: "Para trocar o horário, fale com a loja pelo WhatsApp." });
  });
  it("promoção do dia: só troca para quando ela vale, e a lista já vem assim", async () => {
    const deal = await db.storeDeal.create({ data: { storeId, title: "Dia fraco", days: [weekdayOf(DAY)], sections: [], minQty: 1, discountType: "PERCENT", discountValue: 50 }, select: { id: true } });
    try {
      const o = await book(`${DAY}|09:00`);
      const paid = { total: 2000, discount: 2000, dealId: deal.id };
      expect(await row(o.id)).toMatchObject(paid);
      await expect(move(o, `${NEXT}|14:00`)).rejects.toThrow("A promoção deste pedido não vale nesse dia ou horário. Escolha outro ou fale com a loja.");
      expect(await row(o.id)).toMatchObject({ ...paid, preferredSlot: `${DAY}|09:00`, slotMoves: 0 });
      const times = async () => {
        const res = await GET(new NextRequest(`http://localhost/api/pedido/${o.id}/horarios?t=${o.token}`), { params: Promise.resolve({ id: o.id }) });
        const { days, dealOnly } = (await res.json()) as { days: { day: string; times: string[] }[]; dealOnly?: boolean };
        return { dealOnly, day: days.find((d) => d.day === DAY)!.times.length, next: days.find((d) => d.day === NEXT)!.times.length };
      };
      expect(await times()).toEqual({ dealOnly: true, day: expect.any(Number), next: 0 });
      expect((await times()).day).toBeGreaterThan(0);
      // no mesmo dia vale, e o desconto continua; pausada depois, o combinado segue
      await db.storeDeal.update({ where: { id: deal.id }, data: { active: false } });
      await move(o, `${DAY}|14:00`);
      expect(await row(o.id)).toMatchObject({ ...paid, preferredSlot: `${DAY}|14:00` });
      // com horário: fora da faixa não entra
      await db.storeDeal.update({ where: { id: deal.id }, data: { from: "13:00", to: "16:00" } });
      await expect(move(o, `${DAY}|16:00`)).rejects.toThrow("promoção");
      await expect(move(o, `${DAY}|15:30`)).resolves.toBeTruthy();
      // trocar só quem atende, no mesmo horário, não mexe no dia da promoção
      await setBooking({ ...auto, pros: [ANA, BIA] });
      await db.order.update({ where: { id: o.id }, data: { slotMoves: 0, professionalId: "ana", professionalName: "Ana" } });
      await db.storeDeal.update({ where: { id: deal.id }, data: { days: [weekdayOf(NEXT)] } });
      await expect(move(o, `${DAY}|15:30`, "bia")).resolves.toBeTruthy();
      // a loja apagou a promoção: não há o que conferir
      await db.storeDeal.delete({ where: { id: deal.id } });
      expect((await times()).dealOnly).toBeUndefined();
      await move(o, `${NEXT}|14:00`);
      expect(await row(o.id)).toMatchObject({ total: 2000, preferredSlot: `${NEXT}|14:00` });
    } finally {
      await db.storeDeal.deleteMany({ where: { storeId } });
    }
  });
  it("a ação avisa a loja, o Google e a fila; na loja que confirma na mão, o evento antigo sai do Google", async () => {
    await db.pushSubscription.create({ data: { userId: ownerId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    const o = await book(`${DAY}|09:00`);
    const r = await moveMyOrder(o.id, o.token, `${NEXT}|14:00`, null);
    expect(r).toMatchObject({ ok: true, status: "ACCEPTED", message: expect.stringMatching(/^Pronto! Seu novo horário é .*às 14:00\.$/) });
    await settle();
    expect(push.sent[0].title).toMatch(/^Maria remarcou #\d+ · Studio Exemplo$/);
    expect(push.sent[0].body).toMatch(/^De .*às 09:00 para .*às 14:00\.\nJá está confirmado\.$/);
    expect(google.calls).toEqual([`grava ${o.id}`]);
    expect(queue.ids).toEqual([o.id]);
    await setBooking({ ...auto, auto: false });
    expect(await moveMyOrder(o.id, o.token, `${NEXT}|15:00`, null)).toMatchObject({ ok: true, status: "NEW", message: expect.stringContaining("A loja ainda vai confirmar.") });
    await settle();
    expect(push.sent[1].body).toContain("Toque para confirmar.");
    // loja de saúde: o número no lugar do nome
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    await notifySlotMoved(o.id, { slot: `${DAY}|09:00`, professional: null });
    await db.store.update({ where: { id: storeId }, data: { trade: null } });
    expect(push.sent[2].title).toMatch(/^Horário #\d+ remarcado pelo cliente$/);
    expect(`${push.sent[2].title} ${push.sent[2].body}`).not.toMatch(/Maria|Studio/);
    expect(google.calls[1]).toBe(`tira ${o.id}`);
    expect(await moveMyOrder(o.id, "x", `${NEXT}|16:00`, null)).toEqual({ ok: false, message: "Pedido não encontrado." });
    expect(await moveMyOrder(o.id, o.token, 5 as never, null)).toMatchObject({ ok: false });
  });
});

describe("a loja aceita com o quadro desatualizado", () => {
  const CHANGED = "O cliente trocou o horário. Confira o novo antes de continuar.";
  const accept = (id: string, slot: string | null, pro: string | null = null, from: "NEW" | "ACCEPTED" = "NEW") => advanceOrder(storeId, id, from, null, null, undefined, { slot, pro });

  it("recusa o horário que a loja não viu, em qualquer etapa, e aceita o que está na tela", async () => {
    await setBooking({ ...auto, auto: false });
    const o = await book(`${DAY}|09:00`);
    await move(o, `${DAY}|10:00`);
    await expect(accept(o.id, `${DAY}|09:00`)).rejects.toThrow(CHANGED);
    expect(await row(o.id)).toMatchObject({ status: "NEW", acceptedAt: null });
    expect(await accept(o.id, `${DAY}|10:00`)).toBe("ACCEPTED");
    // já aceito, o cliente troca e volta a esperar: a tela velha tenta marcar como pronto
    await move(o, `${DAY}|11:00`);
    await expect(accept(o.id, `${DAY}|10:00`, null, "ACCEPTED")).rejects.toThrow(CHANGED);
    // etapa mudou, horário não: o aviso de sempre
    await expect(accept(o.id, `${DAY}|11:00`, null, "ACCEPTED")).rejects.toThrow("O pedido mudou enquanto você olhava");
    // tela aberta antes desta versão não manda o horário: segue como era
    expect(await advanceOrder(storeId, o.id, "NEW")).toBe("ACCEPTED");
  });
  it("confirmado sozinho: a troca continua aceita, e a tela velha também é avisada", async () => {
    const o = await book(`${DAY}|09:00`);
    await move(o, `${DAY}|10:00`);
    await expect(accept(o.id, `${DAY}|09:00`, null, "ACCEPTED")).rejects.toThrow(CHANGED);
    expect(await accept(o.id, `${DAY}|10:00`, null, "ACCEPTED")).toBe("READY");
  });
  it("trocar só a profissional também conta", async () => {
    await setBooking({ ...auto, auto: false, pros: [ANA, BIA] });
    const o = await book(`${DAY}|09:00`, { pro: "ana" });
    await move(o, `${DAY}|09:00`, "bia");
    await expect(accept(o.id, `${DAY}|09:00`, "Ana")).rejects.toThrow(CHANGED);
    expect(await accept(o.id, `${DAY}|09:00`, "Bia")).toBe("ACCEPTED");
  });
  it("os dois ao mesmo tempo: nunca fica aceito um horário que a loja não viu", async () => {
    await setBooking({ ...auto, auto: false });
    for (let i = 0; i < 6; i++) {
      const o = await book(`${DAY}|09:00`);
      const r = await Promise.allSettled([move(o, `${NEXT}|09:00`), accept(o.id, `${DAY}|09:00`)]);
      expect(r.some((x) => x.status === "fulfilled")).toBe(true);
      const saved = await row(o.id);
      if (saved.preferredSlot === `${NEXT}|09:00`) expect(saved).toMatchObject({ status: "NEW", acceptedAt: null });
      else expect(saved).toMatchObject({ status: "ACCEPTED", preferredSlot: `${DAY}|09:00` });
      await db.order.deleteMany({ where: { storeId } });
    }
  });
});

it("viu o Pix, trocou o horário e cancelou: o acompanhamento lembra que a loja devolve", async () => {
  await setBooking({ ...auto, auto: false });
  const o = await book(`${DAY}|09:00`);
  await advanceOrder(storeId, o.id, "NEW");
  expect((await getTrackedOrder(o.id, o.token, null))!.pix!.state).toBe("PAY");
  await move(o, `${DAY}|10:00`);
  expect((await getTrackedOrder(o.id, o.token, null))!.pix).toMatchObject({ state: "WAITING", payload: null });
  await cancelOrderByCustomer(o.id, o.token, null);
  expect((await getTrackedOrder(o.id, o.token, null))!.pix).toMatchObject({ state: "CANCELLED", payload: null });
  expect((await getOrderBoard(storeId)).find((x) => x.id === o.id)!.pix!.state).toBe("CANCELLED");
});

it("remarcado esperando o aceite: o lembrete de pedido parado conta da troca", async () => {
  await setBooking({ ...auto, auto: false });
  await db.store.update({ where: { id: storeId }, data: { openingHours: JSON.stringify(Object.fromEntries(EVERY.map((d) => [d, [["00:00", "00:00"]]]))) } });
  try {
    const o = await book(`${DAY}|09:00`);
    await db.order.update({ where: { id: o.id }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    await move(o, `${DAY}|10:00`);
    expect(await remindStoreIfWaiting(o.id)).toBe(false);
    expect(await remindStoreIfWaiting(o.id, new Date(Date.now() + 20 * 60_000))).toBe(true);
    expect(mail.sent.at(-1)!.subject).toMatch(/esperando há 20 min$/);
  } finally {
    await db.store.update({ where: { id: storeId }, data: { openingHours: HOURS } });
  }
});

describe("acompanhar e cancelar", () => {
  it("a tela recebe o prazo, sem os dados do Pix nem a agenda da loja", async () => {
    const o = await book(`${DAY}|09:00`);
    const t = (await getTrackedOrder(o.id, o.token, null))!;
    expect(trackingSnapshot(t)).toMatchObject({ bookedSlot: `${DAY}|09:00`, change: { until: hoursBefore(`${DAY}|09:00`, 12).toISOString(), movesLeft: 3, hours: 12 } });
    for (const k of ["pixClaimedAt", "paidAt", "slotMoves"]) expect(t).not.toHaveProperty(k);
    expect(t.store).not.toHaveProperty("booking");
    await claimOrderPix(o.id, o.token, null);
    expect((await getTrackedOrder(o.id, o.token, null))!.change).toBeNull();
  });
  it("cancela o horário aceito até o prazo; depois, com Pix ou sem a opção, fala com a loja", async () => {
    const o = await book(`${DAY}|09:00`);
    await expect(cancelOrderByCustomer(o.id, o.token, null, hoursBefore(`${DAY}|09:00`, 2))).rejects.toThrow("até 12 horas antes");
    await db.order.update({ where: { id: o.id }, data: { paidAt: new Date() } });
    await expect(cancelOrderByCustomer(o.id, o.token, null)).rejects.toThrow("A loja já aceitou o pedido");
    await db.order.update({ where: { id: o.id }, data: { paidAt: null } });
    await setBooking({ mode: "TIME", step: 30, pros: [], auto: true });
    await expect(cancelOrderByCustomer(o.id, o.token, null)).rejects.toThrow("A loja já aceitou o pedido");
    await setBooking(auto);
    expect(await cancelMyOrder(o.id, o.token)).toMatchObject({ ok: true });
    await settle();
    expect(await row(o.id)).toMatchObject({ status: "CANCELLED", cancelledBy: "CUSTOMER" });
    // sem aparelho da loja: o horário livre vai por e-mail
    expect(mail.sent.at(-1)!.text).toMatch(/Maria desistiu\. O horário de .*às 09:00 ficou livre\./);
    await expect(cancelOrderByCustomer(o.id, o.token, null)).rejects.toThrow("já foi finalizado");
    await expect(book(`${DAY}|09:00`, { phone: "18990000001" })).resolves.toBeTruthy();
  });
  it("esperando o aceite: cancela sempre, mesmo sem prazo e em cima da hora", async () => {
    await setBooking({ mode: "TIME", step: 30, pros: [] });
    const o = await book(`${DAY}|09:00`);
    await expect(cancelOrderByCustomer(o.id, o.token, null, hoursBefore(`${DAY}|09:00`, 0))).resolves.toBeUndefined();
    await notifyCustomerCancelled(o.id);
    // ainda não tinha sido aceito: sem aparelho, nada de e-mail (como antes)
    expect(mail.sent).toHaveLength(0);
  });
});
