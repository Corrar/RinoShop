/** Início: a agenda de hoje de quem tem fichas e de quem marca hora. Lojas e pessoas inventadas, num dia longe. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { agendaDay } from "@/lib/agenda-blocks";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { saveClient } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { homeOf } from "@/lib/home-kit";
import { loadDayAgenda } from "@/lib/home/day-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { panelKit } from "@/lib/painel-kit";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";

vi.mock("@/app/painel/divulgar/actions", () => ({ markKitShared: async () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {} }) }));
const { DayAgenda } = await import("@/components/painel/home/day-agenda");

const TAG = `dia-${randomUUID().slice(0, 8)}`;
const FRI = "2027-03-12";
const SAT = "2027-03-13";
const at = (hhmm: string, day = FRI) => new Date(`${day}T${hhmm}:00-03:00`);
/** segunda a sexta */
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]])));
const pro = (id: string, name: string, days = [1, 2, 3, 4, 5]) => ({ id, name, days });
let ownerId = "";
let n = 0;

async function make(name: string, slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (
    await db.store.create({
      data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", state: "SP", offersServices: true, openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] }, ...data },
    })
  ).id;
}
const barber = (data: object = {}) => make("Barbearia do Téo", "beleza", data);
const nutri = (data: object = {}) => make("Consultório Exemplo", "saude", { trade: "nutri", clientsTermsAt: new Date(), ...data });
const service = (storeId: string, durationMin: number | null = 60, data: object = {}) => db.product.create({ data: { storeId, name: `Corte ${++n}`, price: 4000, durationMin, ...data } });
const order = (storeId: string, slot: string, data: object = {}) =>
  db.order.create({
    data: {
      storeId, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: slot.includes("|") ? slot : `${FRI}|${slot}`, slotMinutes: 60, customerName: "Caio Reis", customerPhone: "18990000000",
      items: [{ productId: "x", name: "Corte da casa", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data,
    },
    select: { id: true },
  });
const person = async (storeId: string, name: string) => {
  const r = await saveClient(storeId, { name, phone: "", data: clientDataSchema.parse({}) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const visit = (storeId: string, clientId: string, time: string, data: object = {}) => db.storeVisit.create({ data: { storeId, clientId, slot: `${FRI}|${time}`, minutes: 60, ...data } });

/** o contexto como a página monta */
async function open(id: string, now: Date) {
  const store = await db.store.findUniqueOrThrow({ where: { id }, include: { category: true, extraCategory: true, subscription: { include: { plan: true } } } });
  const tz = storeZone(store.state);
  const timed = timeBookingOn(parseBooking(store.booking), store.openingHours);
  const kit = panelKit(store, true);
  const pack = packOf({ ...store, categorySlug: store.category.slug, timed });
  const today = slotDay(now, 0, tz);
  const byHour = parseBooking(store.booking).mode === "TIME";
  const home = homeOf(store, kit, pack, { timed: byHour, quotes: false, takesQuotes: false, classes: false, preorder: false, empty: false });
  const ctx = { store, home, kit, pack, timed, discreet: discreetStore(store), inApp: false, now, today, tz, day: byHour || kit.people ? agendaDay(id, today, now) : null } as unknown as HomeCtx;
  const lead = await loadDayAgenda(ctx);
  const html = lead.data ? renderToStaticMarkup(createElement(DayAgenda, { data: lead.data, ctx })) : "";
  return { ...lead, data: lead.data!, html, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
}

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("as pessoas de hoje", () => {
  it("quatro pessoas à vista: quem está agora e os próximos em ordem; o resto abre ali; quem já foi não aparece", async () => {
    const id = await barber();
    await order(id, "08:00", { customerName: "Já Atendido", status: "COMPLETED" });
    const now = await order(id, "09:00", { customerName: "Rui Lopes" });
    for (const [h, name] of [["16:00", "Eva"], ["10:00", "Ana"], ["11:00", "Bia"], ["14:00", "Cid"], ["15:00", "Davi"], ["17:00", "Fred"]]) await order(id, h, { customerName: name });
    const { data, covers, cells, html, text } = await open(id, at("09:20"));
    expect(data.now).toMatchObject([{ name: "Rui Lopes", time: "09:00", until: "10:00", detail: "Corte da casa", assess: null }]);
    expect(data.now[0].href).toContain(now.id);
    expect(data.next.map((p) => p.name)).toEqual(["Ana", "Bia", "Cid"]);
    expect(data.rest!.map((p) => p.name)).toEqual(["Davi", "Eva", "Fred"]);
    expect(data).toMatchObject({ more: 3, past: [], empty: null });
    // a página não repete a pessoa no cartão "Próximo"
    expect(covers).toEqual(["next"]);
    expect(cells.clients).toBe(8);
    expect(text).toContain("Agora");
    expect(text).toContain("Ver mais 3");
    // um caminho só para a agenda, e um botão só: o de quem está na hora
    expect(html.match(/href="\/painel\/agenda"/g)).toHaveLength(1);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Atendi: Rui Lopes"');
    expect(html).toContain('href="/painel/agenda"');
    expect(text).not.toContain("Já Atendido");
  });
  it("pedido sem resposta ganha Aceitar na linha, a página sabe que ele já está aqui, e nunca é o de agora", async () => {
    const id = await barber();
    const o = await order(id, "09:00", { status: "NEW", customerName: "Ivo" });
    await order(id, "10:00", { customerName: "Ana" });
    const { data, text, answers } = await open(id, at("09:20"));
    expect(data.now).toEqual([]);
    expect(data.next).toMatchObject([{ name: "Ivo", waiting: true }, { name: "Ana", waiting: false }]);
    expect(answers).toEqual([o.id]);
    expect(text.match(/Aceitar/g)).toHaveLength(1);
    // só amanhã: a linha do próximo também responde
    const later = await barber();
    const next = await order(later, `${SAT}|09:00`, { status: "NEW" });
    expect(await open(later, at("09:20"))).toMatchObject({ answers: [next.id], advice: false });
  });
  it("quem passou da hora e ninguém concluiu fica à vista com Atendi, sem tirar o lugar do próximo", async () => {
    const id = await barber();
    for (const [h, name] of [["08:00", "Ana"], ["09:00", "Bia"], ["10:00", "Cid"], ["15:00", "Davi"], ["16:00", "Eva"], ["17:00", "Fred"]]) await order(id, h, { customerName: name });
    const { data, html, pending } = await open(id, at("13:00"));
    expect(data.past!.map((p) => p.name)).toEqual(["Bia", "Cid"]);
    expect(data.next.map((p) => p.name)).toEqual(["Davi", "Eva"]);
    expect(data.rest!.map((p) => p.name)).toEqual(["Ana", "Fred"]);
    expect(data.past![0].act).toMatchObject({ from: "ACCEPTED", tap: { to: "COMPLETED", label: "Atendi" }, missed: "order" });
    expect(data.next[0].act).toMatchObject({ tap: null, missed: null });
    expect(html).toContain('aria-label="Atendi: Bia"');
    expect(pending).toBe(true);
    // fim do dia: "Por hoje é só" seria mentira enquanto falta concluir
    expect((await open(id, at("19:00"))).data).toMatchObject({ empty: { title: "Mais ninguém hoje" }, past: [{ name: "Cid" }, { name: "Davi" }, { name: "Eva" }, { name: "Fred" }], more: 2 });
  });
  it("Pix avisado ou item por pesar: sem atalho, o toque abre o pedido; fora do ar, sem conversa", async () => {
    const id = await barber();
    await order(id, "09:00", { customerName: "Rui", pixClaimedAt: new Date() });
    await order(id, "09:00", { customerName: "Bia" });
    const act = async () => Object.fromEntries((await open(id, at("09:20"))).data.now.map((p) => [p.name, p.act]));
    const a = await act();
    expect(a.Rui).toBeNull();
    expect(decodeURIComponent(a.Bia!.chat!)).toContain("Oi, Bia! Aqui é Barbearia do Téo.");
    await db.store.update({ where: { id }, data: { status: "PENDING" } });
    expect((await act()).Bia).toMatchObject({ chat: null, move: null });
  });
  it("equipe: diz quem atende, e mostra todo mundo que está sendo atendido", async () => {
    const id = await barber({ booking: { mode: "TIME", step: 30, pros: [pro("ana", "Ana Dias"), pro("bia", "Bia Luz")] } });
    await order(id, "09:00", { customerName: "Rui", professionalId: "ana", professionalName: "Ana Dias" });
    await order(id, "09:00", { customerName: "Sara", professionalId: "bia", professionalName: "Bia Luz" });
    const { data } = await open(id, at("09:20"));
    expect(data.now.map((p) => p.detail)).toEqual(["com Ana Dias · Corte da casa", "com Bia Luz · Corte da casa"]);
    // quem trabalha sozinha não lê o próprio nome em toda linha
    const solo = await barber({ booking: { mode: "TIME", step: 30, pros: [pro("ana", "Ana Dias")] } });
    await order(solo, "10:00", { professionalId: "ana", professionalName: "Ana Dias" });
    expect((await open(solo, at("09:20"))).data.next[0].detail).toBe("Corte da casa");
  });
  it.each([["Psicóloga Clara Reis", "saude"], ["Silva Advocacia", "servicos"]])("%s: nome e hora, nunca o serviço", async (name, slug) => {
    const id = await make(name, slug);
    const items = [{ productId: "x", name: "Terapia para luto", unitPrice: 100, qty: 1 }];
    await order(id, "09:00", { items, customerName: "Rui Lopes" });
    await order(id, `2027-03-15|10:00`, { items, customerName: "Eva" });
    const { text, html } = await open(id, at("09:20"));
    expect(text).toContain("Rui Lopes");
    expect((await open(id, at("13:00"))).text).toContain("Eva");
    expect(html + (await open(id, at("13:00"))).html).not.toContain("luto");
  });
});

describe("com fichas", () => {
  it("Avaliar em quem está na hora, a ficha no toque, e quem chamar de volta", async () => {
    const id = await nutri();
    const [maria, joao, lia, rita] = await Promise.all(["Maria Souza", "João Lima", "Lia Melo", "Rita Reis"].map((p) => person(id, p)));
    const v = await visit(id, maria, "09:00");
    await visit(id, joao, "11:00");
    await db.storeClient.updateMany({ where: { id: { in: [lia, rita] } }, data: { returnOn: "2027-03-05" } });
    const { data, cells, html, text } = await open(id, at("09:20"));
    expect(data.now).toMatchObject([{ name: "Maria Souza", href: `/painel/pacientes/${maria}`, assess: `/painel/pacientes/${maria}/avaliar?visita=${v.id}`, detail: "" }]);
    expect(data.next).toMatchObject([{ name: "João Lima", assess: null }]);
    expect(html).toContain('aria-label="Avaliar Maria Souza"');
    // Avaliar é a ação da hora: Atendi não aparece junto
    expect(html).not.toContain("Atendi:");
    expect(data.next[0].act).toMatchObject({ kind: "visit", tap: null, missed: null, move: { out: false } });
    expect(cells).toMatchObject({ coming: 2, back: 2, people: 4 });
    expect(text).toContain("2 para chamar de volta");
    expect(html).toContain('href="/painel/pacientes?filtro=voltar"');
    expect(text).not.toContain("Retorno");
    // a consulta passou da hora e ainda falta avaliar: continua à mão até a próxima, ou por uma hora
    expect((await open(id, at("10:20"))).data.now).toMatchObject([{ name: "Maria Souza", late: true }]);
    expect((await open(id, at("11:10"))).data.now).toMatchObject([{ name: "João Lima", late: false }]);
    await db.storeVisit.update({ where: { id: v.id }, data: { status: "DONE" } });
    expect((await open(id, at("10:20"))).data.now).toEqual([]);
  });
  it("consulta do app já ligada à ficha: abre o pedido e avalia por ele", async () => {
    const id = await nutri();
    const c = await person(id, "Maria Souza");
    const o = await order(id, "09:00", { clientId: c, customerName: "Maria Souza" });
    const { data } = await open(id, at("09:20"));
    expect(data.now[0]).toMatchObject({ assess: `/painel/pacientes/${c}/avaliar?pedido=${o.id}` });
    expect(data.now[0].href).toContain(o.id);
  });
  it("a do app também fica em Falta avaliar depois da hora", async () => {
    const id = await nutri();
    const c = await person(id, "Maria Souza");
    const o = await order(id, "09:00", { clientId: c, customerName: "Maria Souza" });
    const lead = await open(id, at("10:20"));
    expect(lead.data.now).toMatchObject([{ name: "Maria Souza", late: true, assess: `/painel/pacientes/${c}/avaliar?pedido=${o.id}` }]);
    expect(lead.pending).toBe(true);
    // sem ficha não há o que avaliar
    await db.order.update({ where: { id: o.id }, data: { clientId: null } });
    expect((await open(id, at("10:20"))).data.now).toEqual([]);
  });
  it("já avaliada hoje: segue à vista na hora dela, sem pedir Avaliar, e não fica devendo", async () => {
    const id = await nutri();
    const [maria, rui] = [await person(id, "Maria Souza"), await person(id, "Rui Lopes")];
    await visit(id, maria, "09:00");
    await order(id, "09:00", { clientId: rui, customerName: "Rui Lopes" });
    await db.storeClient.updateMany({ where: { storeId: id }, data: { lastSeenOn: FRI } });
    const during = await open(id, at("09:20"));
    expect(during.data.now.map((p) => p.assess)).toEqual([null, null]);
    expect(during.text).not.toContain("Avaliar");
    expect(await open(id, at("10:20"))).toMatchObject({ pending: false, data: { now: [] } });
    // a avaliação de outro dia não vale por hoje
    await db.storeClient.updateMany({ where: { storeId: id }, data: { lastSeenOn: "2027-02-10" } });
    expect((await open(id, at("09:20"))).text).toContain("Avaliar");
  });
  it("não mostra horário livre: o bloco dela é a consulta", async () => {
    const id = await nutri();
    await service(id);
    expect((await open(id, at("09:20"))).data.free).toBeNull();
  });
});

describe("horários livres", () => {
  it("sem os que passaram, os marcados e os bloqueados, e sem contar a mesma hora duas vezes", async () => {
    const id = await barber();
    await service(id, 60);
    await service(id, 60, { available: false });
    await order(id, "15:00");
    await db.agendaBlock.create({ data: { storeId: id, day: FRI, endDay: FRI, start: 960, end: 1020 } });
    const { data, cells, text } = await open(id, at("10:10"));
    // 10:40 em diante: 11:00; a tarde perde 15:00 e 16:00
    expect(data.free).toMatchObject({ times: ["11:00", "14:00", "17:00"], url: expect.stringContaining(`/loja/${TAG}-`) });
    expect(cells.free).toBe(3);
    expect(text).toContain("3 horários livres");
  });
  it("vale o tempo do serviço do meio, não o mais curto", async () => {
    const id = await barber();
    for (const m of [15, 60, 120]) await service(id, m);
    expect((await open(id, at("13:00"))).data.free!.times).toEqual(["14:00", "15:00", "16:00", "17:00"]);
  });
  it("equipe: livre se alguém pode atender", async () => {
    const id = await barber({ booking: { mode: "TIME", step: 60, pros: [pro("ana", "Ana"), pro("bia", "Bia")] } });
    await service(id);
    for (const p of ["ana", "bia"]) await order(id, "14:00", { professionalId: p, professionalName: p });
    await order(id, "15:00", { professionalId: "ana", professionalName: "Ana" });
    expect((await open(id, at("13:00"))).data.free!.times).toEqual(["15:00", "16:00", "17:00"]);
  });
  it("dia cheio não mostra a linha; sem tempo no serviço, o número nem existe", async () => {
    const id = await barber();
    await service(id);
    await db.agendaBlock.create({ data: { storeId: id, day: FRI, endDay: FRI, start: 840, end: 1080 } });
    const full = await open(id, at("13:00"));
    expect(full.data.free).toBeNull();
    expect(full.cells.free).toBe(0);
    const none = await barber();
    await service(none, null);
    expect((await open(none, at("13:00"))).cells).not.toHaveProperty("free");
  });
  it("loja fora do ar ou em pausa não convida: o link não marcaria", async () => {
    for (const data of [{ status: "PENDING" }, { acceptingOrders: false }]) {
      const id = await barber(data);
      await service(id);
      expect((await open(id, at("13:00"))).data.free!.url).toBeNull();
    }
  });
});

describe("dia sem ninguém", () => {
  it("diz o próximo compromisso", async () => {
    const id = await barber();
    await service(id);
    await order(id, "2027-03-16|09:30", { customerName: "Ana Prado" });
    const { data, text } = await open(id, at("13:00"));
    expect(data.empty).toMatchObject({ title: "Ninguém marcado hoje", next: { name: "Ana Prado", time: "09:30" }, step: null });
    expect(text).toContain("Terça, 16 de março");
    await order(id, "09:00", { status: "COMPLETED" });
    expect((await open(id, at("13:00"))).data.empty!.title).toBe("Por hoje é só");
  });
  it("sem compromisso: um passo só, o que falta", async () => {
    const step = async (id: string) => (await open(id, at("13:00"))).data.empty!.step;
    expect(await step(await nutri({ openingHours: "{}", booking: { mode: "PERIOD", step: 30, pros: [] } }))).toEqual({ label: "Informar horários", href: "/painel/loja?secao=horarios" });
    expect(await step(await nutri({ booking: { mode: "PERIOD", step: 30, pros: [] } }))).toEqual({ label: "Ligar horário marcado", href: "/painel/loja?secao=servico" });
    const id = await barber();
    expect(await step(id)).toEqual({ label: "Cadastrar um serviço", href: "/painel/produtos" });
    const s = await service(id, null);
    expect(await step(id)).toEqual({ label: "Pôr o tempo dos serviços", href: "/painel/produtos" });
    // com horário livre, o passo é divulgar, e o botão já está na linha dele
    await db.product.update({ where: { id: s.id }, data: { durationMin: 60 } });
    expect(await step(id)).toBeNull();
    const care = await nutri();
    await service(care);
    expect(await step(care)).toEqual({ label: "Marcar consulta", href: "/painel/agenda?novo=1" });
  });
  it("fechado hoje: diz quando abre, contando folga e dia de quem atende", async () => {
    const id = await barber();
    await service(id);
    const shut = await open(id, at("10:00", SAT));
    expect(shut.data.empty).toMatchObject({ title: "Fechado hoje", text: "Abre segunda, 15 de março, às 08:00", step: null });
    expect(shut.data.free).toBeNull();
    expect(shut.text).toContain("Fechado hoje");
    await db.agendaBlock.create({ data: { storeId: id, day: "2027-03-15", endDay: "2027-03-15", start: 0, end: 1440 } });
    await db.agendaBlock.create({ data: { storeId: id, day: "2027-03-16", endDay: "2027-03-16", start: 0, end: 540 } });
    expect((await open(id, at("10:00", SAT))).data.empty!.text).toBe("Abre terça, 16 de março, às 09:00");
    // folga hoje
    await db.agendaBlock.create({ data: { storeId: id, day: FRI, endDay: FRI, start: 0, end: 1440 } });
    expect((await open(id, at("10:00"))).data.empty).toMatchObject({ title: "Fechado hoje" });
    const team = await barber({ booking: { mode: "TIME", step: 30, pros: [pro("ana", "Ana", [4])] } });
    expect((await open(team, new Date("2027-03-10T10:00:00-03:00"))).data.empty!.text).toBe("Abre amanhã às 08:00");
  });
});

describe("hora marcada ligada, sem horário de funcionamento", () => {
  it("quem já está marcado continua à vista, e o passo é informar horários; nada leva à agenda desligada", async () => {
    const id = await barber({ openingHours: "{}" });
    await service(id);
    await order(id, "15:00", { customerName: "Rui Lopes" });
    const { data, cells, html, text } = await open(id, at("10:00"));
    expect(data.next).toMatchObject([{ name: "Rui Lopes", time: "15:00" }]);
    expect(html).toContain('href="/painel/loja?secao=horarios"');
    expect(text).toContain("Informar horários");
    expect(html).not.toContain("/painel/agenda");
    expect(cells).toEqual({ clients: { value: 1, href: "/painel/pedidos?aba=ACCEPTED" } });
    // sem ninguém: o mesmo passo, uma vez só
    expect((await open(id, at("10:00", SAT))).text.match(/Informar horários/g)).toHaveLength(1);
  });
});

describe("fora do ar", () => {
  it("nada convida a falar com cliente; suspensa nem ganha outro passo", async () => {
    for (const status of ["PENDING", "SUSPENDED"]) {
      const id = await nutri({ status });
      const c = await person(id, "Rita Reis");
      await db.storeClient.update({ where: { id: c }, data: { returnOn: "2027-03-05" } });
      const { data, text } = await open(id, at("09:20"));
      expect(data.call, status).toBeNull();
      expect(text).not.toContain("chamar de volta");
      expect(data.empty!.step === null, status).toBe(status === "SUSPENDED");
    }
  });
});

describe("tem algo esperando?", () => {
  it("falta avaliar e chamar de volta contam; dia em ordem não", async () => {
    const id = await nutri();
    const [maria, rita] = [await person(id, "Maria Souza"), await person(id, "Rita Reis")];
    const v = await visit(id, maria, "09:00");
    expect((await open(id, at("08:20"))).pending).toBe(false);
    expect((await open(id, at("10:20"))).pending).toBe(true);
    await db.storeVisit.update({ where: { id: v.id }, data: { status: "DONE" } });
    expect((await open(id, at("10:20"))).pending).toBe(false);
    await db.storeClient.update({ where: { id: rita }, data: { returnOn: "2027-03-05" } });
    expect((await open(id, at("10:20"))).pending).toBe(true);
  });
});

describe("para voltar, na loja com hora marcada", () => {
  it("quem já passou do prazo do serviço, com o caminho até a mensagem pronta", async () => {
    const id = await barber();
    const p = await service(id, 60, { returnDays: 30 });
    await order(id, "2027-02-08|10:00", { status: "COMPLETED", completedAt: at("11:00", "2027-02-08"), createdAt: at("08:00", "2027-02-08"), lines: { create: { productId: p.id, name: p.name, unitPrice: 100, qty: 1 } } });
    const { cells, data, text } = await open(id, at("13:00"));
    expect(cells.back).toEqual({ value: 1, href: "/painel/agenda#agenda-voltar" });
    expect(data.call).toEqual({ count: 1, href: "/painel/agenda#agenda-voltar" });
    expect(text).toContain("1 para chamar de volta");
  });
});

it("sem cor fixa nem travessão na tela", async () => {
  const id = await barber();
  await service(id);
  await order(id, "14:00", { status: "NEW" });
  const { html, text } = await open(id, at("13:00"));
  expect(html).not.toMatch(/#[0-9a-f]{6}\b/i);
  expect(text).not.toMatch(/[—–]/);
});
