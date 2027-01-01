/** Agenda de quem atende por período: os dias de verdade e o que se anota por fora. Lojas e pessoas inventadas, num dia longe. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }), useSearchParams: () => new URLSearchParams() }));
const { periodNotes, periodView } = await import("@/lib/home/period-agenda");
const { periodDays } = await import("@/lib/period-days");
const { PeriodBoard } = await import("@/components/painel/agenda/period-board");

const TAG = `pd-${randomUUID().slice(0, 8)}`;
const FRI = "2027-03-12";
const NOW = new Date(`${FRI}T13:00:00-03:00`);
let ownerId = "";
let n = 0;
const make = async (name: string, slug: string) => {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", state: "SP", createdAt: NOW } })).id;
};
const order = (storeId: string, customerName: string, preferredSlot: string | null, data: object = {}) =>
  db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", customerName, customerPhone: "18990000000", preferredSlot, createdAt: new Date(NOW.getTime() - ++n * 1000), items: [{ productId: "x", name: "Corte da casa", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data } });
const note = (storeId: string, day: string, start: number, end: number, text: string, endDay = day) => db.agendaBlock.create({ data: { storeId, day, endDay, start, end, note: text } });
const open = async (id: string) => periodDays(await db.store.findUniqueOrThrow({ where: { id }, include: { category: true, extraCategory: true } }), NOW);
const flat = (parts: { title: string; people: { name: string; detail: string }[] }[] = []) => parts.map((p) => [p.title, ...p.people.map((x) => [x.name, x.detail].filter(Boolean).join(": "))]);

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("periodDays", () => {
  it("cada dia em Manhã, Tarde e Noite, com o que a loja anotou; concluído fica, cancelado e outra loja não", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await order(id, "Mauro", `${FRI}|MORNING`, { status: "COMPLETED" });
    await order(id, "Hilda", `${FRI}|17:00`);
    await order(id, "Tadeu", "2027-03-15|AFTERNOON", { status: "NEW" });
    await order(id, "Fora", `${FRI}|MORNING`, { status: "CANCELLED" });
    await order(await make("Barbearia do Ivo", "beleza"), "Outra", `${FRI}|MORNING`);
    await note(id, FRI, 1080, 1320, "Joana, unha");
    await note(id, FRI, 840, 900, "Caio do balcão");
    // folga e bloqueio sem nome não são gente
    await note(id, FRI, 0, 1440, "");
    await note(id, "2027-03-20", 0, 1440, "Viagem", "2027-03-22");
    const r = await open(id);
    expect(flat(r.days[FRI])).toEqual([["Manhã", "Mauro: Corte da casa"], ["Tarde", "Caio do balcão: às 14:00 · Anotado por você", "Hilda: às 17:00 · Corte da casa"], ["Noite", "Joana, unha: Anotado por você"]]);
    expect(Object.keys(r.days).sort()).toEqual([FRI, "2027-03-15"]);
    const [done] = r.days[FRI][0].people;
    expect(done).toMatchObject({ done: true, act: null });
    expect(r.days["2027-03-15"][0].people[0].act).toMatchObject({ tap: { label: "Aceitar" } });
    const html = renderToStaticMarkup(createElement(PeriodBoard, { ...r, tone: 4, start: FRI }));
    for (const t of ["Mauro", "Hilda", "Joana, unha"]) expect(html).toContain(t);
    // o outro dia espera o toque
    expect(html).not.toContain("Tadeu");
  });
  it("sem dia combinado e o que passou sem concluir ficam em hoje, separados", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await order(id, "Solange", null);
    await order(id, "Novo sem dia", null, { status: "NEW" });
    await order(id, "Lauro", `${FRI}|ANY`);
    await order(id, "Antigo", "2027-03-08|MORNING");
    await order(id, "Muito antigo", "2026-10-08|MORNING");
    const r = await open(id);
    expect(flat(r.days[FRI])).toEqual([["A combinar", "Lauro: Corte da casa", "Solange: Corte da casa"]]);
    expect(r.behind.map((p) => [p.name, p.detail, p.act?.tap?.label])).toEqual([["Antigo", "Segunda, 8 de março · Corte da casa", "Atendi"]]);
  });
  it("o combinado por fora aparece também no Início, sem botão de pedido", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await order(id, "Hilda", `${FRI}|AFTERNOON`);
    await note(id, FRI, 480, 720, "Joana");
    const list = await periodNotes(id, FRI, FRI);
    const hilda = { id: "h", customerName: "Hilda", status: "ACCEPTED" as const, preferredSlot: `${FRI}|AFTERNOON`, createdAt: NOW, items: ["Corte"] };
    const view = periodView([hilda, ...list], { today: FRI, secret: false });
    expect(flat(view.today)).toEqual([["Manhã", "Joana: Anotado por você"], ["Tarde", "Hilda: Corte"]]);
    expect(view.today[0].people[0].href).toBe(`/painel/agenda?dia=${FRI}`);
  });
  it("com muita anotação guardada, a nova não some", async () => {
    const id = await make("Barbearia do Téo", "beleza");
    await db.agendaBlock.createMany({ data: Array.from({ length: 1100 }, (_, i) => ({ storeId: id, day: "2027-03-01", endDay: "2027-03-01", start: 480, end: 540, note: `Antiga ${i}`, createdAt: new Date(NOW.getTime() - 86_400_000) })) });
    await note(id, FRI, 840, 900, "Joana");
    expect(flat((await open(id)).days[FRI])).toEqual([["Tarde", "Joana: às 14:00 · Anotado por você"]]);
  });
  it("saúde: nunca o serviço", async () => {
    const id = await make("Psicóloga Clara Reis", "saude");
    await order(id, "Mauro", `${FRI}|MORNING`, { items: [{ productId: "x", name: "Terapia para luto", unitPrice: 100, qty: 1 }] });
    expect(JSON.stringify(await open(id))).not.toContain("luto");
  });
});
