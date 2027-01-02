/** O Assistente faz: grava, mostra antes e depois, desfaz, e só na loja da sessão. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { readPacks } from "@/lib/charge-mode";
import { readMonthly } from "@/lib/monthly";
import { addDays, weekdayOf } from "@/lib/calendar-grid";
import { slotDay } from "@/lib/preferred-slot";
import type { Deed, DeedReply } from "@/lib/store-guide/deeds/types";

let session = "";
let maxProducts: number | null = null;
const alerted: string[][] = [];
const checked: string[] = [];
const paths: string[] = [];
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: session }, include: { category: true } }) }) }));
const verified: string[] = [];
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<object>()), rateLimit: async () => ({ ok: true, remaining: 1, retryAfterSec: 1 }) }));
vi.mock("@/lib/store-verification/run", async (original) => ({ ...(await original<object>()), verificationEnabled: () => true, verificationRunning: async () => false, verifyStore: async (id: string) => void verified.push(id) }));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => paths.push(p) }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", async (original) => ({ ...(await original<object>()), getStoreLimits: async () => ({ maxProducts }) }));
vi.mock("@/lib/stock-alert", async (original) => ({ ...(await original<object>()), alertBackInStockLater: (ids: string[]) => alerted.push(ids) }));
vi.mock("@/lib/item-check/server", async (original) => ({ ...(await original<object>()), afterItemSaved: async (_: unknown, id: string) => void checked.push(id) }));

const { doDeeds, doReady, undoDeeds } = await import("@/app/painel/assistente/deed-actions");
const { loadDeedPlace, loadReady } = await import("@/lib/store-guide/deeds/run");
const { readDeeds } = await import("@/lib/store-guide/deeds/read");

const TAG = `ordens-${randomUUID().slice(0, 8)}`;
const HOURS = Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]]));
const TODAY = slotDay(new Date(), 0, "America/Sao_Paulo");
/** a próxima terça, daqui a pelo menos uma semana */
const TUE = Array.from({ length: 7 }, (_, i) => addDays(TODAY, 7 + i)).find((d) => weekdayOf(d) === 2)!;
let ownerId = "";
let mine = "";
let other = "";
let clothes = "";
let n = 0;
const id = { consulta: "", retorno: "", alheio: "" };

const say = async (text: string): Promise<DeedReply> => {
  const read = readDeeds(text, await loadDeedPlace(session));
  expect(read?.deeds.length).toBeGreaterThan(0);
  return doDeeds(read!.deeds);
};
const product = (key: string) => db.product.findUniqueOrThrow({ where: { id: key } });
const store = () => db.store.findUniqueOrThrow({ where: { id: mine } });
const book = (slot: string, over: object = {}) =>
  db.order.create({
    data: { storeId: mine, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: slot, slotMinutes: 60, items: [{ productId: "p", name: "Consulta", qty: 1, unitPrice: 18_000, note: "", options: [] }], itemCount: 1, subtotal: 18_000, total: 18_000, customerName: "Joana Exemplo", customerPhone: "18990000000", ...over },
  });

beforeAll(async () => {
  const cat = async (slug: string) => (await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
  ownerId = (await db.user.create({ data: { name: "Dona Exemplo", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (slug: string, category: string, data: object) => (await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId, categoryId: await cat(category), name: "Loja Exemplo", state: "SP", ...data }, select: { id: true } })).id;
  const nutri = { trade: "nutri", offersServices: true, serviceKind: "health", booking: { mode: "TIME", step: 30, pros: [] } };
  mine = await make("a", "saude", nutri);
  other = await make("b", "saude", nutri);
  clothes = await make("c", "moda", { offersServices: false });
});
beforeEach(async () => {
  session = mine;
  maxProducts = null;
  for (const list of [alerted, checked, paths]) list.length = 0;
  await db.order.deleteMany({ where: { storeId: mine } });
  await db.agendaBlock.deleteMany({ where: { storeId: { in: [mine, other] } } });
  await db.product.deleteMany({ where: { storeId: { in: [mine, other, clothes] } } });
  await db.store.update({ where: { id: mine }, data: { openingHours: JSON.stringify(HOURS), description: "Atendo com hora marcada." } });
  const add = async (storeId: string, name: string, price: number, over: object = {}) => (await db.product.create({ data: { storeId, name, price, section: "Consultas", ...over }, select: { id: true } })).id;
  id.consulta = await add(mine, "Consulta", 18_000, { sortOrder: 0 });
  id.retorno = await add(mine, "Retorno", 8000, { durationMin: 30, sortOrder: 1 });
  id.alheio = await add(other, "Consulta", 15_000);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [mine, other, clothes] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("faz e desfaz", () => {
  it("várias ordens numa frase, com o antes e o depois; desfazer volta tudo", async () => {
    const r = await say("muda a consulta para 200, a consulta dura 45 minutos e esconde o retorno");
    expect(r).toMatchObject({ asks: [], problems: [] });
    expect(r.done!.lines).toMatchObject([{ title: "Consulta", what: "Preço" }, { title: "Consulta", what: "Tempo", after: "45 min" }, { title: "Retorno", after: "Escondido" }]);
    expect(await product(id.consulta)).toMatchObject({ price: 20_000, durationMin: 45 });
    expect((await product(id.retorno)).available).toBe(false);
    expect((await product(id.alheio)).price).toBe(15_000);
    expect(paths).toEqual(expect.arrayContaining(["/painel/produtos", `/loja/${TAG}-a`]));
    expect(checked).toEqual([id.consulta]);

    const back = await undoDeeds(r.done!.undo);
    expect(back.problems).toEqual([]);
    expect(await product(id.consulta)).toMatchObject({ price: 18_000, durationMin: null });
    expect((await product(id.retorno)).available).toBe(true);
  });
  it("o mesmo item duas vezes na lista: desfazer volta ao primeiro valor", async () => {
    const r = await doDeeds([{ kind: "price", id: id.consulta, from: 18_000, to: 20_000 }, { kind: "price", id: id.consulta, from: 20_000, to: 21_000 }]);
    expect((await product(id.consulta)).price).toBe(21_000);
    await undoDeeds(r.done!.undo);
    expect((await product(id.consulta)).price).toBe(18_000);
  });
  it("mudou depois: nem a ordem nem o desfazer passam por cima", async () => {
    const r = await say("muda a consulta para 200");
    await db.product.update({ where: { id: id.consulta }, data: { price: 22_000 } });
    expect(await undoDeeds(r.done!.undo)).toMatchObject({ done: null, problems: ["Isso mudou depois. Deixei como está."] });
    expect(await doDeeds([{ kind: "price", id: id.consulta, from: 18_000, to: 19_000 }])).toMatchObject({ done: null });
    expect((await product(id.consulta)).price).toBe(22_000);
  });
  it("item de outra loja não muda, nem pelo desfazer", async () => {
    const deed: Deed = { kind: "price", id: id.alheio, from: 15_000, to: 16_000 };
    expect((await doDeeds([deed])).done).toBeNull();
    expect((await undoDeeds([{ kind: "show", id: id.alheio, from: true, to: false }])).done).toBeNull();
    expect(await product(id.alheio)).toMatchObject({ price: 15_000, available: true });
  });
  it("salto grande pergunta, e o toque confirma", async () => {
    const r = await doDeeds([{ kind: "price", id: id.consulta, from: 18_000, to: 90_000 }]);
    expect(r.done).toBeNull();
    const [yes, keep] = r.asks[0].options;
    expect(keep.deeds).toEqual([]);
    expect((await doDeeds(yes.deeds)).done).not.toBeNull();
    expect((await product(id.consulta)).price).toBe(90_000);
  });
  it("aumenta tudo 10%: nada muda antes do toque; o toque grava a lista e o Desfazer volta cada preço", async () => {
    await db.product.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ storeId: mine, name: `Exame ${"abcdefghijklmnopqrstuvwxyzabcd"[i]}${i}`, price: 1000 + i, section: "Exames", sortOrder: 10 + i })) });
    const prices = async () => (await db.product.findMany({ where: { storeId: mine }, orderBy: { sortOrder: "asc" }, select: { price: true } })).map((p) => p.price);
    const before = await prices();
    const read = readDeeds("aumenta tudo 10%", await loadDeedPlace(mine))!;
    expect(read.deeds).toEqual([]);
    expect(await prices()).toEqual(before);
    const [{ options, lines }] = read.asks;
    expect(lines).toHaveLength(32);
    const r = await doDeeds(options[0].deeds);
    expect(r).toMatchObject({ asks: [], problems: [] });
    expect(await prices()).toEqual(before.map((p) => p + Math.round(p / 10)));
    expect((await product(id.alheio)).price).toBe(15_000);
    // uma lista destas não gasta uma leitura da IA por item
    expect(checked).toEqual([]);
    expect((await undoDeeds(r.done!.undo)).problems).toEqual([]);
    expect(await prices()).toEqual(before);
  });
  it("lista estragada, texto da loja e desbloqueio não entram por doDeeds", async () => {
    for (const raw of [null, "x", [{ kind: "delete", id: id.consulta }], [{ kind: "about", from: "Atendo com hora marcada.", to: "Outro" }], [{ kind: "open", block: "x", day: TUE, endDay: TUE, start: 0, end: 1440 }]])
      expect((await doDeeds(raw)).done).toBeNull();
    expect((await undoDeeds([{ kind: "about", from: "Atendo com hora marcada.", to: "Texto escolhido por quem chamou" }])).done).toBeNull();
    expect((await store()).description).toBe("Atendo com hora marcada.");
  });
});

describe("item novo", () => {
  it("entra no fim, sem repetir nome, e desfazer esconde em vez de apagar", async () => {
    const r = await say("cadastra oficina de lanches por 90");
    const made = await db.product.findFirstOrThrow({ where: { storeId: mine, name: "Oficina de lanches" } });
    expect(made).toMatchObject({ price: 9000, available: true, sortOrder: 2 });
    expect((await doDeeds([{ kind: "add", name: "OFICINA de lanches", price: 5000, priceType: "FIXED", minutes: null, returnDays: null, months: null }])).problems).toEqual(["Já existe um item com esse nome."]);
    await undoDeeds(r.done!.undo);
    expect((await product(made.id)).available).toBe(false);
  });
  it("acompanhamento por mês guarda o preço fechado de cada duração", async () => {
    await say("cadastra acompanhamento de 3 meses por 600");
    const p = await db.product.findFirstOrThrow({ where: { storeId: mine, name: "Acompanhamento" } });
    expect(readMonthly(p)).toMatchObject({ prices: { 3: 60_000 }, visits: null });
    expect((await loadDeedPlace(mine)).items.find((i) => i.id === p.id)?.lock).toBe("month");
  });
  it("muda o preço de cada duração, mantém quantas por mês e as opções, e desfaz", async () => {
    await say("cadastra acompanhamento de 3 meses por 600");
    const p = await db.product.findFirstOrThrow({ where: { storeId: mine, name: "Acompanhamento" } });
    await db.product.update({ where: { id: p.id }, data: { monthly: { visits: 2 } } });
    const to = [{ months: 1, price: 25_000 }, { months: 3, price: 66_000 }];
    const r = await doDeeds([{ kind: "months", id: p.id, from: [{ months: 3, price: 60_000 }], to }]);
    expect(r.done?.lines).toHaveLength(1);
    expect(readMonthly(await product(p.id))).toMatchObject({ prices: { 1: 25_000, 3: 66_000 }, visits: 2 });
    // valor velho não passa por cima
    expect((await doDeeds([{ kind: "months", id: p.id, from: [{ months: 3, price: 60_000 }], to }])).done).toBeNull();
    expect((await undoDeeds(r.done!.undo)).done).not.toBeNull();
    expect(readMonthly(await product(p.id))).toMatchObject({ prices: { 3: 60_000 }, visits: 2 });
    session = other;
    expect((await doDeeds([{ kind: "months", id: p.id, from: [{ months: 3, price: 60_000 }], to }])).done).toBeNull();
  });
  it("um preço só vira unidade e cento, com os adicionais no lugar, e desfaz", async () => {
    const more = [{ id: "g1", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c1", name: "Caixa", price: 500 }] }];
    const p = await db.product.create({ data: { storeId: mine, name: "Beijinho de teste", price: 300, options: more }, select: { id: true } });
    const from = [{ units: 1, price: 300 }], to = [{ units: 1, price: 250 }, { units: 100, price: 20_000 }];
    const r = await doDeeds([{ kind: "packs", id: p.id, from, to }]);
    expect(r).toMatchObject({ problems: [], done: { lines: [{ what: "Preços" }] } });
    const now = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(readPacks(now)).toMatchObject({ packs: [{ units: 1, price: 250 }, { units: 100, price: 20_000 }], rest: more });
    // mais uma quantidade: o código das que já existiam não muda
    const ids = readPacks(now)!.packs.map((x) => x.id);
    await doDeeds([{ kind: "packs", id: p.id, from: to, to: [...to.slice(0, 1), { units: 12, price: 2_800 }, ...to.slice(1)] }]);
    expect(readPacks(await db.product.findUniqueOrThrow({ where: { id: p.id } }))!.packs.map((x) => x.id)).toEqual([ids[0], "qtd_12", ids[1]]);
    expect((await undoDeeds(r.done!.undo)).done).toBeNull();
    await doDeeds([{ kind: "packs", id: p.id, from: [...to.slice(0, 1), { units: 12, price: 2_800 }, ...to.slice(1)], to }]);
    expect((await undoDeeds(r.done!.undo)).done).not.toBeNull();
    const back = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect([back.price, back.options]).toEqual([300, more]);
    session = other;
    expect((await doDeeds([{ kind: "packs", id: p.id, from, to }])).done).toBeNull();
  });
  it("prêmio do cartão fidelidade e item de combo não passam a ser vendidos por quantidade", async () => {
    const add = (name: string, over: object = {}) => db.product.create({ data: { storeId: mine, name, price: 300, ...over }, select: { id: true } });
    const [prize, part] = [await add("Brinde de teste"), await add("Parte de teste")];
    await add("Combo de teste", { comboItems: [{ productId: part.id, qty: 1 }] });
    await db.store.update({ where: { id: mine }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: prize.id } });
    try {
      const turn = (key: string) => doDeeds([{ kind: "packs", id: key, from: [{ units: 1, price: 300 }], to: [{ units: 1, price: 300 }, { units: 100, price: 20_000 }] }]);
      expect(await turn(prize.id)).toMatchObject({ done: null, problems: [expect.stringContaining("prêmio do cartão")] });
      expect(await turn(part.id)).toMatchObject({ done: null, problems: [expect.stringContaining("parte de um combo")] });
      for (const { id: key } of [prize, part]) expect(readPacks(await product(key))).toBeNull();
    } finally {
      await db.store.update({ where: { id: mine }, data: { loyaltyEnabled: false, loyaltyRewardProductId: null } });
    }
  });
  it("respeita o limite do plano", async () => {
    maxProducts = 2;
    const r = await say("cadastra drenagem por 90");
    expect(r.done).toBeNull();
    expect(r.problems).toHaveLength(1);
    expect(await db.product.count({ where: { storeId: mine } })).toBe(2);
  });
});

describe("agenda e horário", () => {
  const close = (over: object = {}): Deed => ({ kind: "close", day: TUE, endDay: TUE, start: 0, end: 1440, ...over }) as Deed;
  it("fecha o dia e desfaz só aquele bloqueio", async () => {
    const mineToo = await db.agendaBlock.create({ data: { storeId: mine, day: TUE, endDay: TUE, start: 480, end: 540, note: "Reunião" } });
    const r = await doDeeds([close()]);
    expect(r.done!.lines[0].after).toBe("Fechado");
    expect(await db.agendaBlock.count({ where: { storeId: mine } })).toBe(2);
    // já está fechado: não repete
    expect((await doDeeds([close({ start: 840, end: 1080 })])).done).toBeNull();
    // de outra loja não sai
    session = other;
    expect((await undoDeeds(r.done!.undo)).done).toBeNull();
    session = mine;
    expect((await undoDeeds(r.done!.undo)).done).not.toBeNull();
    expect(await db.agendaBlock.findMany({ where: { storeId: mine }, select: { id: true } })).toEqual([{ id: mineToo.id }]);
    expect((await undoDeeds(r.done!.undo)).problems).toEqual(["Isso mudou depois. Deixei como está."]);
  });
  it("dia com gente marcada: pergunta sem dizer quem é, e não desmarca ninguém", async () => {
    await book(`${TUE}|15:00`);
    const r = await doDeeds([close()]);
    expect(r.done).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/Joana|18990|Consulta/);
    expect(r.asks[0].question).toMatch(/1 pessoa marcada/);
    expect(r.asks[0].options.map((o) => o.label)).toEqual(["Fechar mesmo assim", "Ver a agenda", "Deixar como está"]);
    expect((await doDeeds([close({ end: 720 })])).done).not.toBeNull();
    expect((await doDeeds(r.asks[0].options[0].deeds)).done).not.toBeNull();
    expect((await db.order.findFirstOrThrow({ where: { storeId: mine } })).status).toBe("ACCEPTED");
  });
  it("horário da semana: confere quem está marcado no pedaço que fecha", async () => {
    await book(`${TUE}|15:00`);
    const from = HOURS[2] as [string, string][];
    const deed = (to: [string, string][]): Deed => ({ kind: "hours", weekday: 2, from, to });
    expect((await doDeeds([deed([["08:00", "12:00"]])])).asks[0].question).toMatch(/1 pessoa marcada/);
    const r = await doDeeds([deed([["09:00", "12:00"], ["14:00", "18:00"]])]);
    expect(JSON.parse((await store()).openingHours)).toMatchObject({ "1": HOURS[1], "2": [["09:00", "12:00"], ["14:00", "18:00"]] });
    expect(paths).toContain("/painel");
    await undoDeeds(r.done!.undo);
    expect(JSON.parse((await store()).openingHours)).toEqual(HOURS);
  });
  it("loja sem horário nenhum: desfazer volta a não ter horário, e não a loja fechada a semana toda", async () => {
    await db.store.update({ where: { id: mine }, data: { openingHours: "{}" } });
    const r = await doDeeds([1, 2].map((weekday) => ({ kind: "hours", weekday, from: [], to: [["08:00", "12:00"]] }) as Deed));
    expect(Object.keys(JSON.parse((await store()).openingHours))).toEqual(["1", "2"]);
    expect((await undoDeeds(r.done!.undo)).problems).toEqual([]);
    expect(JSON.parse((await store()).openingHours)).toEqual({});
  });
  it("desfazer um dia aberto: se alguém já marcou nele, pergunta antes de fechar", async () => {
    const r = await doDeeds([{ kind: "hours", weekday: 6, from: [], to: [["08:00", "12:00"]] }]);
    const sat = addDays(TUE, 4);
    await book(`${sat}|09:00`);
    const back = await undoDeeds(r.done!.undo);
    expect(back.done).toBeNull();
    expect(back.asks[0].question).toMatch(/1 pessoa marcada/);
    expect(JSON.parse((await store()).openingHours)).toHaveProperty("6");
    expect((await doDeeds(back.asks[0].options[0].deeds)).done).not.toBeNull();
    expect(JSON.parse((await store()).openingHours)).toEqual(HOURS);
  });
  it("dois toques juntos em Fechar e em Colocar gravam uma vez só", async () => {
    await Promise.all([doDeeds([close()]), doDeeds([close()])]);
    expect(await db.agendaBlock.count({ where: { storeId: mine } })).toBe(1);
    const add: Deed = { kind: "add", name: "Drenagem", price: 9000, priceType: "FIXED", minutes: null, returnDays: null, months: null };
    await Promise.all([doDeeds([add]), doDeeds([add])]);
    expect(await db.product.count({ where: { storeId: mine, name: "Drenagem" } })).toBe(1);
  });
});

describe("volta à venda", () => {
  it("avisa quem esperava; sem estoque pede a quantidade", async () => {
    await db.product.update({ where: { id: id.retorno }, data: { available: false } });
    await say("mostra o retorno");
    expect(alerted).toEqual([[id.retorno]]);
    await db.product.update({ where: { id: id.retorno }, data: { available: false, stock: 0 } });
    expect((await doDeeds([{ kind: "show", id: id.retorno, from: false, to: true }])).asks).toHaveLength(1);
    expect((await product(id.retorno)).available).toBe(false);
  });
  it("roupa que volta deixa a data guardada", async () => {
    session = clothes;
    const { id: piece } = await db.product.create({ data: { storeId: clothes, name: "Saia midi", price: 9000, available: false }, select: { id: true } });
    await say("voltou a saia midi");
    expect(await db.pieceMove.count({ where: { productId: piece, kind: "BACK" } })).toBe(1);
  });
});

describe("já deixei pronto", () => {
  it("faz só o que a pessoa viu, recalculado aqui, e desfaz", async () => {
    await db.store.update({ where: { id: mine }, data: { description: "" } });
    const ready = await loadReady(mine);
    expect(ready.rows.length).toBeGreaterThan(0);
    // o texto que chega do navegador não vale: só o que o servidor montaria de novo
    const forged = ready.deeds.map((d) => (d.kind === "about" ? { ...d, to: "Texto trocado no navegador" } : d));
    await doReady(forged);
    expect((await store()).description).toBe("");
    expect((await product(id.consulta)).durationMin).toBe(60);
    const about = ready.deeds.filter((d) => d.kind === "about");
    const r = await doReady(about);
    expect((await store()).description).toMatch(/^Aqui você encontra/);
    expect((await undoDeeds(r.done!.undo)).done).not.toBeNull();
    expect((await store()).description).toBe("");
    expect((await product(id.consulta)).price).toBe(18_000);
  });
  it("o texto que mudou passa pela mesma reconferência da tela Minha loja; o horário, não", async () => {
    await db.store.update({ where: { id: mine }, data: { description: "", status: "ACTIVE" } });
    verified.length = 0;
    const r = await doReady((await loadReady(mine)).deeds.filter((d) => d.kind === "about"));
    expect(verified).toEqual([mine]);
    await undoDeeds(r.done!.undo);
    expect(verified).toEqual([mine, mine]);
    await doDeeds([{ kind: "hours", weekday: 1, from: HOURS[1] as [string, string][], to: [["08:00", "12:00"]] }]);
    expect((await db.store.findUniqueOrThrow({ where: { id: mine } })).openingHours).toContain('"1":[["08:00","12:00"]]');
    expect(verified).toHaveLength(2);
  });
});
