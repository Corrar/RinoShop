/** Agenda da profissional que tem fichas: marcar com paciente novo ou da lista, remarcar, situação e ligar a consulta do app. Só na loja logada. */
import { randomUUID } from "node:crypto";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const TAG = `consulta-${randomUUID().slice(0, 8)}`;
let me = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: me }, include: { category: true } }) }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }), useSearchParams: () => new URLSearchParams(), redirect: (to: string) => { throw new Error(`vai para ${to}`); } }));
const { saveVisit, rescheduleVisit, changeVisit, linkToClient, orderMissed } = await import("@/app/painel/agenda/visit-actions");

const { default: AgendaPage } = await import("@/app/painel/agenda/page");
const { AgendaView } = await import("@/components/painel/agenda/agenda-view");

const DAY = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
const when = { day: DAY, time: "09:00", minutes: 60, proId: null };
const OPEN = { openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]]))), booking: { mode: "TIME", step: 30, pros: [] } };
let ownerId = "";
let mine = "";
let other = "";

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = async (slug: string, data: object) =>
    (await db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Consultório Exemplo", state: "SP", offersServices: true, trade: "nutri", clientsTermsAt: new Date(), ...OPEN, ...data }, select: { id: true } })).id;
  mine = await store(TAG, {});
  other = await store(`${TAG}-b`, {});
  me = mine;
});
afterEach(async () => {
  me = mine;
  await db.order.deleteMany({ where: { storeId: mine } });
  await db.storeClient.deleteMany({ where: { storeId: { in: [mine, other] } } });
  await db.store.update({ where: { id: mine }, data: { clientsTermsAt: new Date(), trade: "nutri" } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

const visits = () => db.storeVisit.findMany({ where: { storeId: mine }, include: { client: { select: { name: true } } } });

describe("marcar", () => {
  it("nome novo cria a ficha e marca; paciente da lista não cria outra", async () => {
    const first = await saveVisit({ name: "  Maria   Souza ", kind: "FIRST", ...when });
    expect(first).toMatchObject({ ok: true, message: "Consulta marcada." });
    const [v] = await visits();
    expect(v).toMatchObject({ slot: `${DAY}|09:00`, minutes: 60, kind: "FIRST", status: "BOOKED", client: { name: "Maria Souza" } });
    expect(first.id).toBe(v.id);
    expect(await saveVisit({ clientId: v.clientId, kind: "RETURN", ...when, time: "11:00", minutes: 30 })).toMatchObject({ ok: true });
    expect(await db.storeClient.count({ where: { storeId: mine } })).toBe(1);
  });

  it("horário ocupado: recusa e não deixa a ficha nova para trás", async () => {
    await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when });
    expect(await saveVisit({ name: "João Lima", kind: "FIRST", ...when, time: "09:30" })).toMatchObject({ ok: false, message: "Esse horário já está ocupado. Escolha outro." });
    expect(await db.storeClient.findMany({ where: { storeId: mine }, select: { name: true } })).toEqual([{ name: "Maria Souza" }]);
  });

  it("dado torto ou ficha de outra loja: não grava nada", async () => {
    me = other;
    await saveVisit({ name: "Paciente da outra", kind: "FIRST", ...when });
    const { id } = await db.storeClient.findFirstOrThrow({ where: { storeId: other } });
    me = mine;
    expect(await saveVisit({ clientId: id, kind: "FIRST", ...when })).toMatchObject({ ok: false, message: "Não achei essa ficha." });
    for (const bad of [null, {}, { kind: "FIRST", ...when }, { name: " ", kind: "FIRST", ...when }, { name: "Ana", kind: "OUTRO", ...when }, { name: "Ana", kind: "FIRST", ...when, time: "99:99" }, { clientId: "a\u0000b", kind: "FIRST", ...when }])
      expect((await saveVisit(bad)).ok).toBe(false);
    expect(await db.storeClient.count({ where: { storeId: mine } })).toBe(0);
  });

  it("sem o aceite a porta não abre; quem já aceitou continua marcando depois de trocar de profissão", async () => {
    await db.store.update({ where: { id: mine }, data: { clientsTermsAt: null } });
    await expect(saveVisit({ name: "Ana", kind: "FIRST", ...when })).rejects.toThrow("/painel/pacientes/comecar");
    await db.store.update({ where: { id: mine }, data: { trade: "other" } });
    await expect(saveVisit({ name: "Ana", kind: "FIRST", ...when })).rejects.toThrow("vai para /painel");
    expect(await db.storeClient.count({ where: { storeId: mine } })).toBe(0);
    await db.store.update({ where: { id: mine }, data: { clientsTermsAt: new Date() } });
    expect((await saveVisit({ name: "Ana", kind: "FIRST", ...when })).ok).toBe(true);
  });
});

describe("mudar", () => {
  it("remarca, falta e cancela; a loja vizinha não mexe", async () => {
    const { id } = (await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when })) as { id: string };
    me = other;
    expect((await rescheduleVisit(id, { ...when, time: "14:00" })).ok).toBe(false);
    expect((await changeVisit(id, "CANCELLED")).ok).toBe(false);
    me = mine;
    expect(await rescheduleVisit(id, { ...when, time: "14:00" })).toMatchObject({ ok: true, message: "Consulta remarcada." });
    expect((await visits())[0].slot).toBe(`${DAY}|14:00`);
    expect(await changeVisit(id, "MISSED")).toMatchObject({ ok: true, message: "Falta anotada." });
    expect(await changeVisit(id, "CANCELLED")).toMatchObject({ ok: true, message: "Consulta cancelada." });
    expect((await visits())[0].status).toBe("CANCELLED");
    expect((await changeVisit(id, "SUMIU")).ok).toBe(false);
    expect((await changeVisit({ not: "" }, "DONE")).ok).toBe(false);
  });

  it("liga a consulta do app à ficha", async () => {
    await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when });
    const [{ clientId }] = await visits();
    const o = await db.order.create({ data: { storeId: mine, channel: "APP", number: 1, status: "ACCEPTED", itemCount: 1, subtotal: 1, total: 1, items: [], customerName: "Maria", customerPhone: "" }, select: { id: true } });
    expect(await linkToClient(o.id, clientId)).toMatchObject({ ok: true });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBe(clientId);
    me = other;
    expect((await linkToClient(o.id, clientId)).ok).toBe(false);
    expect((await linkToClient(o.id, null)).ok).toBe(false);
    me = mine;
    // sem dizer a ficha não desliga por engano; só null desliga
    for (const bad of [undefined, "", 0]) expect((await linkToClient(o.id, bad)).ok).toBe(false);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBe(clientId);
    expect(await linkToClient(o.id, null)).toMatchObject({ ok: true, message: "Consulta desligada da ficha." });
    // o número que a ligação pôs na ficha sai com ela, e a tela diz
    await db.order.update({ where: { id: o.id }, data: { customerPhone: "18991112222" } });
    await linkToClient(o.id, clientId);
    expect(await linkToClient(o.id, null)).toMatchObject({ message: "Consulta desligada da ficha. O WhatsApp que veio dela saiu da ficha. Se era o certo, escreva de novo." });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).clientId).toBeNull();
  });

  it("faltou na consulta do app: só a loja dela marca, e desfazer põe de volta", async () => {
    await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when });
    const [{ clientId }] = await visits();
    const past = `${new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)}|09:00`;
    const o = await db.order.create({ data: { storeId: mine, clientId, channel: "APP", number: 1, status: "ACCEPTED", preferredSlot: past, slotMinutes: 60, itemCount: 1, subtotal: 1, total: 1, items: [], customerName: "Maria", customerPhone: "" }, select: { id: true } });
    const status = async () => (await db.order.findUniqueOrThrow({ where: { id: o.id } })).status;
    me = other;
    expect((await orderMissed(o.id, true)).ok).toBe(false);
    me = mine;
    expect((await orderMissed("x\u0000", true)).ok).toBe(false);
    expect((await orderMissed(o.id, "sim")).ok).toBe(false);
    expect(await status()).toBe("ACCEPTED");
    expect(await orderMissed(o.id, true)).toMatchObject({ ok: true, message: "Falta anotada." });
    expect(await status()).toBe("CANCELLED");
    expect(await orderMissed(o.id, false)).toMatchObject({ ok: true, message: "Consulta de volta à agenda." });
    expect(await status()).toBe("ACCEPTED");
  });
});

describe("a página da agenda", () => {
  type Props = { people: { clients: object[]; matches: object } | null; days: { open: number[][] }[]; minis: { off: object }[] };
  const page = async (sp: Record<string, string> = {}) => (await AgendaPage({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) })) as unknown as { props: { children?: { type: unknown; props: Props }[] } };
  const open = async (sp: Record<string, string> = {}) => {
    const drawn = await page(sp);
    const view = drawn.props.children?.find((c) => c?.type === AgendaView);
    if (!view) throw new Error("sem a agenda");
    return { ...view.props, html: renderToStaticMarkup(createElement("div", null, ...drawn.props.children!.filter((c) => c?.type !== AgendaView).map((c) => c as unknown as ReactNode))) };
  };
  const off = async (sp: Record<string, string> = {}) => renderToStaticMarkup((await page(sp)) as unknown as ReactElement);
  const setStore = (data: object) => db.store.update({ where: { id: mine }, data });
  afterEach(() => setStore(OPEN));

  it("leva só id, nome e se já veio", async () => {
    await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when });
    const { id } = await db.storeClient.findFirstOrThrow({ where: { storeId: mine } });
    await db.storeClient.update({ where: { id }, data: { phone: "18991112222" } });
    const o = await db.order.create({ data: { storeId: mine, channel: "APP", number: 2, status: "ACCEPTED", preferredSlot: `${DAY}|15:00`, slotMinutes: 60, itemCount: 1, subtotal: 1, total: 1, items: [], customerName: "Maria", customerPhone: "18991112222" }, select: { id: true } });
    const { people, html } = await open({ dia: DAY, novo: "1", paciente: id });
    expect(people).toEqual({ one: "Paciente", clients: [{ id, name: "Maria Souza", seen: false }], matches: { [o.id]: [{ id, name: "Maria Souza" }] } });
    expect(html).not.toContain("horário marcado");
  });
  it("sem o aceite, ou em profissão sem fichas: a agenda de sempre", async () => {
    await setStore({ clientsTermsAt: null });
    expect((await open()).people).toBeNull();
    await setStore({ trade: "other" });
    expect((await open({ novo: "1" })).people).toBeNull();
  });
  it("sem o aceite, Marcar consulta leva a começar; só abrir a agenda, não", async () => {
    await setStore({ clientsTermsAt: null });
    await expect(page({ novo: "1" })).rejects.toThrow("vai para /painel/pacientes/comecar");
    await setStore({ openingHours: "{}" });
    await expect(page({ novo: "1" })).rejects.toThrow("vai para /painel/pacientes/comecar");
    expect(await off()).toContain("Cadastrar seus horários");
  });
  it("com fichas e sem horário cadastrado: agenda completa, consulta marcada e o convite curto", async () => {
    await setStore({ openingHours: "{}" });
    expect(await saveVisit({ name: "Maria Souza", kind: "FIRST", ...when })).toMatchObject({ ok: true, message: "Consulta marcada." });
    const { people, days, minis, html } = await open({ dia: DAY });
    expect(people?.clients).toHaveLength(1);
    // nada de "A loja não abre neste dia": sem horário cadastrado, o dia é dela
    expect(days[0].open).toEqual([[480, 1080]]);
    expect(minis.every((m) => !Object.keys(m.off).length)).toBe(true);
    expect(html.replace(/<[^>]+>/g, "")).toBe("Cadastrar seus horários");
    expect(html).toContain('href="/painel/loja?secao=horarios"');
  });
  it("com fichas e horário por período: a agenda abre e o convite leva a ligar o horário marcado", async () => {
    await setStore({ booking: { mode: "PERIOD", step: 30, pros: [] } });
    const { days, html } = await open({ dia: DAY });
    expect(days[0].open).toEqual([[480, 1080]]);
    expect(html.replace(/<[^>]+>/g, "")).toBe("Ligar o horário marcado");
    expect(html).toContain('href="/painel/loja?secao=servico"');
  });
  it("loja sem fichas e sem horário marcado: a agenda por período, e o convite numa linha", async () => {
    await setStore({ trade: "other", clientsTermsAt: null, openingHours: "{}" });
    const html = await off({ novo: "1" });
    for (const t of [">Agenda</h1>", "Anotar atendimento", "Ninguém marcado", "Cadastrar seus horários"]) expect(html).toContain(t);
    await setStore({ openingHours: OPEN.openingHours, booking: { mode: "PERIOD", step: 30, pros: [] } });
    expect(await off()).toContain("Ligar o horário marcado");
  });
});
