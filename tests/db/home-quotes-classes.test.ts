/** Blocos do Início de quem vive de orçamento e de quem dá aula: o que buscam, o que mostram e o que escondem. Lojas e pessoas inventadas. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ClassesLead } from "@/components/painel/home/classes-lead";
import { QuotesLead } from "@/components/painel/home/quotes-lead";
import { agendaDay } from "@/lib/agenda-blocks";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { homeOf } from "@/lib/home-kit";
import { loadClassesLead } from "@/lib/home/classes-lead";
import { loadQuotesLead } from "@/lib/home/quotes-lead";
import type { HomeCtx } from "@/lib/home/types";
import { homeUse } from "@/lib/home/use";
import { panelKit } from "@/lib/painel-kit";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";

const state = vi.hoisted(() => ({ storeId: "" }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
const readStore = (id: string) => db.store.findUniqueOrThrow({ where: { id }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  requireMerchant: async () => {
    const store = await readStore(state.storeId);
    return { user: store.owner, store };
  },
}));
const { default: HomePage } = await import("@/app/painel/page");

const TAG = `hqc-${randomUUID().slice(0, 8)}`;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "23:59"]]])));
const TIMED = { offersServices: true, booking: { mode: "TIME" } };
/** quarta, 30/12/2026, meio-dia em São Paulo */
const NOW = new Date("2026-12-30T15:00:00Z");
const TODAY = "2026-12-30";
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const DAY = 24;
let ownerId = "";
let n = 0;

async function make(name: string, slug = "servicos", data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", openingHours: HOURS, ...data } })).id;
}
/** cada pessoa com o seu telefone, a não ser que o teste diga o contrário */
const quote = (storeId: string, customerName: string, data: object = {}) =>
  db.quote.create({ data: { storeId, idemKey: randomUUID(), tokenHash: randomUUID(), customerName, customerPhone: `1899${String(++n).padStart(7, "0")}`, text: "Trocar a fiação da sala", createdAt: ago(2), ...data } });
const order = (storeId: string, customerName: string, data: object = {}) =>
  db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", customerName, items: [{ productId: "x", name: "Instalar chuveiro", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data } });
const course = (storeId: string, name: string, data: object = {}) => db.product.create({ data: { storeId, name, price: 10_000, course: { format: "CLASS" }, ...data } });
const klass = (storeId: string, productId: string, name: string, data: object = {}) =>
  db.courseClass.create({ data: { storeId, productId, name, days: [3], start: 19 * 60, end: 20 * 60, seats: 10, ...data } });
const enroll = (storeId: string, productId: string, studentName: string, data: object = {}) =>
  db.enrollment.create({ data: { storeId, productId, kind: "ENROLL", status: "NEW", tokenHash: randomUUID(), idemKey: randomUUID(), courseName: "Violão", studentName, customerPhone: "18990000000", createdAt: ago(3), ...data } });
const lesson = (storeId: string, enrollmentId: string, slot: string, data: object = {}) => db.courseLesson.create({ data: { storeId, enrollmentId, slot, minutes: 60, ...data } });

/** o mesmo contexto que a página monta, com o relógio parado */
async function ctxOf(id: string, now = NOW): Promise<HomeCtx> {
  const store = await readStore(id);
  const kit = panelKit(store, true);
  const timed = timeBookingOn(parseBooking(store.booking), store.openingHours);
  const extraCategory = store.extraCategoryId ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null;
  const discreet = discreetStore({ ...store, extraCategory });
  const pack = packOf({ ...store, categorySlug: store.category.slug, timed });
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  return { store, home: homeOf(store, kit, pack, await homeUse(store, kit, { timed, discreet })), kit, pack, timed, discreet, inApp: false, now, today, tz, day: timed ? agendaDay(id, today, now) : null };
}
async function quotes(id: string, now = NOW) {
  const ctx = await ctxOf(id, now);
  const lead = await loadQuotesLead(ctx);
  return { ...lead, html: lead.data ? renderToStaticMarkup(createElement(QuotesLead, { data: lead.data, ctx })) : "" };
}
async function classes(id: string, now = NOW) {
  const ctx = await ctxOf(id, now);
  const lead = await loadClassesLead(ctx);
  return { ...lead, html: lead.data ? renderToStaticMarkup(createElement(ClassesLead, { data: lead.data, ctx })) : "" };
}
const inOrder = (html: string, texts: string[]) => {
  const at = texts.map((t) => html.indexOf(t));
  for (const [i, x] of at.entries()) expect(x, texts[i]).toBeGreaterThan(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};
const text = (html: string) => decodeURIComponent(html).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("orçamento", () => {
  it("responder primeiro (o mais antigo na frente), depois os trabalhos marcados, depois quem esqueceu de responder", async () => {
    const id = await make("Eletricista Beto");
    const old = await quote(id, "Caio Reis", { text: "Trocar a fiação\nda sala inteira", createdAt: ago(5) });
    for (const [i, name] of ["Dora Lins", "Enzo Melo", "Fábio Sá"].entries()) await quote(id, name, { createdAt: ago(4 - i) });
    // marcados: período e hora, em ordem de verdade. Os de hoje ficam até concluir, mesmo com a hora passada; o de ontem, o novo e o cancelado ficam de fora
    await order(id, "Gil Noite", { preferredSlot: `${TODAY}|EVENING` });
    await order(id, "Hugo Tarde", { preferredSlot: `${TODAY}|14:00` });
    await order(id, "Iara Manhã", { preferredSlot: `${TODAY}|MORNING` });
    await order(id, "Jean Ontem", { preferredSlot: "2026-12-29|14:00" });
    await order(id, "Kátia Nova", { status: "NEW", preferredSlot: `${TODAY}|13:00` });
    await order(id, "Léo Fora", { status: "CANCELLED", preferredSlot: `${TODAY}|13:00` });
    // respondidos: há 5 dias (lembrar), há 1 (cedo para lembrar), há 60 (já passou a hora: nem na lista, nem no número)
    await quote(id, "Mara Cedo", { status: "ANSWERED", answeredAt: ago(DAY) });
    await quote(id, "Nina Cinco", { status: "ANSWERED", answeredAt: ago(5 * DAY), customerPhone: "18990000000" });
    await quote(id, "Olga Velha", { status: "ANSWERED", answeredAt: ago(60 * DAY) });
    await quote(id, "Paulo Sim", { status: "ACCEPTED", decidedAt: ago(10 * DAY) });
    await quote(id, "Quitéria Antes", { status: "ACCEPTED", decidedAt: ago(40 * DAY) });

    const r = await quotes(id);
    expect(r.cells).toEqual({ toAnswer: 4, waitingClient: 2, accepted: 2 });
    expect(r.covers).toContain("orcamento");
    inOrder(r.html, ["4 orçamentos para responder", "Caio Reis", "Dora Lins", "Enzo Melo", "Ver todos", "Trabalhos marcados", "Iara Manhã", "Hoje, de manhã", "Hugo Tarde", "Hoje, às 14:00", "Gil Noite", "Hoje, à noite", "Esperando o cliente", "Nina Cinco", "há 5 dias", "Mara Cedo", "há 1 dia"]);
    for (const no of ["Fábio", "Jean", "Kátia", "Léo", "Olga", "Paulo"]) expect(r.html, no).not.toContain(no);
    // numa linha só, e o toque abre o orçamento
    expect(r.html).toContain("Trocar a fiação da sala inteira");
    expect(r.html).toContain(`orcamento=${old.id}`);
    expect(r.html).toContain("há 5 h");
    expect(r.html).toContain("Instalar chuveiro");
    // conversa pronta, com o nome da loja e sem o que a pessoa escreveu
    const wa = text(r.html.match(/https:\/\/wa\.me\/[^"]+/)![0]);
    expect(wa).toContain("5518990000000");
    expect(wa).toContain("Oi, Nina! Aqui é Eletricista Beto.");
    expect(wa).not.toContain("fiação");
  });
  it("Lembrar só depois de 3 dias: na hora certa entra, um minuto antes não", async () => {
    const id = await make("Encanador Rui");
    await quote(id, "Caio Reis", { status: "ANSWERED", answeredAt: ago(3 * DAY) });
    await quote(id, "Dora Lins", { status: "ANSWERED", answeredAt: new Date(ago(3 * DAY).getTime() + 60_000) });
    const { html } = await quotes(id);
    expect(html).toContain("Lembrar Caio Reis");
    expect(html).toContain("Dora Lins");
    expect(html).not.toContain("Lembrar Dora Lins");
  });
  it("o mesmo cliente aparece uma vez só, pela resposta mais nova, e o número conta pessoas como a lista", async () => {
    const id = await make("Eletricista Beto");
    const answered = (name: string, days: number, customerPhone: string) => quote(id, name, { status: "ANSWERED", answeredAt: ago(days * DAY), customerPhone });
    await answered("Bernadete Aparecida Souza", 12, "18997770001");
    const last = await answered("Bernadete Aparecida Souza", 5, "5518997770001");
    // outro de ontem para quem já esperava: falaram agora há pouco, não é hora de lembrar
    await answered("Caio Reis", 9, "18997770002");
    await answered("Caio Reis", 1, "18997770002");
    await answered("Dora Lins", 200, "18997770003");
    const r = await quotes(id);
    expect(r.cells.waitingClient).toBe(2);
    expect(r.html.match(/aria-label="Lembrar /g)).toHaveLength(1);
    expect(r.html).toContain(`orcamento=${last.id}`);
    expect(r.html).toContain("há 5 dias");
    for (const no of ["há 12 dias", "há 9 dias", "Dora", "Ver todos"]) expect(r.html, no).not.toContain(no);
    // não coube: a lista inteira fica a um toque
    await answered("Enzo Melo", 4, "18997770004");
    const more = await quotes(id);
    expect(more.cells.waitingClient).toBe(3);
    inOrder(more.html, ["Enzo Melo", "Bernadete", "Ver todos"]);
  });
  it("em 360 px: nome sem corte, tempo curto, e o Lembrar vira ícone com nome para leitor de tela", async () => {
    const id = await make("Eletricista Beto");
    await quote(id, "Bernadete Aparecida Souza", { status: "ANSWERED", answeredAt: ago(12 * DAY) });
    const { html } = await quotes(id);
    expect(html).toContain(">há 12 dias<");
    expect(html.match(/<b class="([^"]*)">Bernadete/)![1]).not.toContain("truncate");
    const button = html.match(/<a [^>]*aria-label="Lembrar Bernadete Aparecida Souza no WhatsApp"[^>]*>.*?<\/a>/)![0];
    expect(button).toMatch(/class="[^"]*\bsize-11\b/);
    expect(button).toMatch(/<span class="hidden min-\[400px\]:inline">Lembrar<\/span>/);
  });
  it("loja fora do ar: ninguém recebe mensagem dela, mas quem espera continua na tela", async () => {
    for (const status of ["SUSPENDED", "PENDING", "REJECTED"]) {
      const id = await make("Eletricista Beto", "servicos", { status });
      await quote(id, "Caio Reis", { status: "ANSWERED", answeredAt: ago(5 * DAY) });
      const { html, data } = await quotes(id);
      expect(html, status).toContain("Caio Reis");
      expect(html + JSON.stringify(data), status).not.toMatch(/wa\.me|Lembrar/);
    }
  });
  it("advogado: o pedido aparece, o que a pessoa escreveu não, nem o serviço marcado", async () => {
    const id = await make("Advogada Clara Reis");
    await quote(id, "Caio Reis", { text: "Quero me divorciar" });
    await order(id, "Dora Lins", { items: [{ productId: "x", name: "Consulta de divórcio", unitPrice: 100, qty: 1 }], preferredSlot: `${TODAY}|14:00` });
    const { html, data } = await quotes(id);
    expect(html).toContain("Caio Reis");
    expect(html).toContain("Dora Lins");
    expect(html + JSON.stringify(data)).not.toMatch(/div[oó]rci/);
  });
  it("diz à página se algo espera a loja: orçamento, trabalho de hoje ou cliente para lembrar", async () => {
    const of = async (fill: (id: string) => Promise<unknown>) => {
      const id = await make("Eletricista Beto");
      await fill(id);
      const { pending, advice } = await quotes(id);
      return { pending, advice };
    };
    const yes = { pending: true, advice: false };
    const no = { pending: false, advice: false };
    expect(await of((id) => quote(id, "Caio Reis"))).toEqual(yes);
    expect(await of((id) => quote(id, "Caio Reis", { status: "ANSWERED", answeredAt: ago(5 * DAY) }))).toEqual(yes);
    expect(await of((id) => quote(id, "Caio Reis", { status: "ANSWERED", answeredAt: ago(DAY) }))).toEqual(no);
    expect(await of((id) => order(id, "Caio Reis", { preferredSlot: `${TODAY}|14:00` }))).toEqual(yes);
    expect(await of((id) => order(id, "Caio Reis", { preferredSlot: "2026-12-31|14:00" }))).toEqual(no);
    expect(await of(async () => {})).toEqual({ pending: false, advice: true });
  });
  it("saúde com orçamento antigo: não some e não mostra o texto; sem nenhum, os números ficam de fora", async () => {
    const id = await make("Cuidadora Lia", "saude");
    expect((await quotes(id)).cells).toEqual({});
    await quote(id, "Caio Reis", { text: "Cuidar do meu pai com Alzheimer" });
    const r = await quotes(id);
    expect(r.cells).toMatchObject({ toAnswer: 1 });
    expect(r.covers).toContain("orcamento");
    expect(r.html).toContain("Caio Reis");
    expect(r.html + JSON.stringify(r.data)).not.toContain("Alzheimer");
  });
  it("dia vazio: um passo da profissão. Primeiro a foto do trabalho, depois o link", async () => {
    const id = await make("Marceneiro Téo");
    const first = await quotes(id);
    expect(first).toMatchObject({ cells: { toAnswer: 0, waitingClient: 0, accepted: 0 }, covers: [] });
    expect(first.html).toContain("/painel/trabalhos/novo");
    expect(first.html).toContain("móvel");
    expect(first.html.match(/<a /g)).toHaveLength(1);
    await db.portfolioItem.create({ data: { storeId: id, kind: "GALLERY", title: "Armário", images: ["/x.jpg"] } });
    const then = await quotes(id);
    expect(then.html).toContain('href="/painel/divulgar"');
    expect(then.html).not.toContain("/painel/trabalhos");
    // pedido esperando logo abaixo: hoje não é dia vazio, e o conselho não passa na frente dele
    await order(id, "Caio Reis", { status: "NEW" });
    expect((await quotes(id)).data).toBeNull();
  });
  it("advogado e contador não recebem conselho de foto; loja fora do ar não divulga", async () => {
    for (const name of ["Advogada Clara Reis", "Contador Ivo"]) expect((await quotes(await make(name))).html, name).toContain('href="/painel/divulgar"');
    expect((await quotes(await make("Contador Ivo", "servicos", { status: "PENDING" }))).data).toBeNull();
  });
  it("com hora marcada: o Próximo só sai da página quando a pessoa está no bloco", async () => {
    const id = await make("Fotógrafo Nilo", "servicos", TIMED);
    await db.product.create({ data: { storeId: id, name: "Ensaio", price: 0, priceType: "QUOTE" } });
    // começou há meia hora e vai até 13:30
    await order(id, "Caio Reis", { preferredSlot: `${TODAY}|11:30`, slotMinutes: 120 });
    const r = await quotes(id);
    expect(r.html).toContain("Caio Reis");
    expect(r.html).toContain("Agora");
    expect(r.covers).toEqual(["next"]);
    await order(id, "Dora Nova", { status: "NEW", preferredSlot: `${TODAY}|11:00`, slotMinutes: 120 });
    expect((await quotes(id)).covers).toEqual([]);
  });
});

describe("aulas", () => {
  it("turmas e aulas de hoje na ordem da hora, com alunos e vagas; o que já terminou só conta no número", async () => {
    const id = await make("Escola de Música Sol");
    const p = await course(id, "Violão");
    const early = await klass(id, p.id, "Turma cedo", { start: 8 * 60, end: 9 * 60, seats: 4 });
    const night = await klass(id, p.id, "Turma da noite");
    await klass(id, p.id, "Turma de quinta", { days: [4] });
    await klass(id, p.id, "Turma de janeiro", { startsOn: "2027-01-06", open: false });
    for (const name of ["Caio Reis", "Dora Lins"]) await enroll(id, p.id, name, { classId: night.id, status: "CONFIRMED" });
    await enroll(id, p.id, "Gil Dias", { classId: early.id, status: "CONFIRMED" });
    // experimental dentro da turma: entra na linha dela, não em outra
    const trial = await enroll(id, p.id, "Enzo Melo", { classId: night.id, kind: "TRIAL", status: "CONFIRMED" });
    await lesson(id, trial.id, `${TODAY}|19:00`, { classId: night.id });
    const solo = await enroll(id, p.id, "Fábio Sá", { status: "CONFIRMED", lessonsMonth: 4 });
    await lesson(id, solo.id, `${TODAY}|15:00`);
    await lesson(id, solo.id, `${TODAY}|07:00`, { status: "DONE" });

    const r = await classes(id);
    // cedo, 07:00 (dada), 15:00 e 19:00; vagas: 3 + 8 + 10 (a fechada não conta)
    expect(r.cells).toEqual({ lessons: 4, enrollments: 0, seats: 21 });
    expect(r.covers).toEqual([]);
    inOrder(r.html, ["Aulas de hoje", "15:00", "Fábio Sá", "19:00", "Turma da noite · 2 alunos · 8 vagas · 1 experimental", "21 vagas abertas"]);
    for (const no of ["Turma cedo", "Enzo", "quinta", "janeiro", "07:00"]) expect(r.html, no).not.toContain(no);
    expect(r.html).toContain(`matricula=${solo.id}`);
    expect(r.html).toContain(`/painel/produtos/${p.id}#turmas`);
    // às 8:30 a de cedo está acontecendo
    const morning = await classes(id, new Date("2026-12-30T11:30:00Z"));
    expect(morning.html).toContain("Agora");
    expect(morning.html).toContain(early.name);
  });
  it("turma sem aluno não é aula: fica só nas vagas. Com uma experimental marcada, é", async () => {
    const id = await make("Escola de Música Paz");
    const p = await course(id, "Violão");
    for (let i = 0; i < 5; i++) await klass(id, p.id, `Turma ${i}`, { start: (13 + i) * 60, end: (14 + i) * 60 });
    const empty = await classes(id);
    expect(empty.cells).toEqual({ lessons: 0, enrollments: 0, seats: 50 });
    // nem hoje, nem como a próxima aula: o dia vazio leva a divulgar as vagas
    expect(empty.html).toContain("50 vagas abertas");
    expect(empty.html).not.toMatch(/Aulas de hoje|Próxima aula|0 alunos/);
    expect(empty).toMatchObject({ pending: false, advice: true });
    const k = await klass(id, p.id, "Turma da noite");
    const trial = await enroll(id, p.id, "Enzo Melo", { classId: k.id, kind: "TRIAL", status: "CONFIRMED" });
    await lesson(id, trial.id, `${TODAY}|19:00`, { classId: k.id });
    const r = await classes(id);
    expect(r.cells.lessons).toBe(1);
    expect(r).toMatchObject({ pending: true, advice: false });
    inOrder(r.html, ["Aulas de hoje", "Turma da noite", "1 experimental", "60 vagas abertas"]);
    expect(r.html).not.toContain("Turma 0");
  });
  it("mais de quatro aulas: as outras abrem ali mesmo, e sem horário marcado nada leva à agenda desligada", async () => {
    const id = await make("Escola de Música Som");
    const p = await course(id, "Violão");
    for (let i = 0; i < 6; i++) {
      const k = await klass(id, p.id, `Turma ${i}`, { start: (13 + i) * 60, end: (14 + i) * 60 });
      await enroll(id, p.id, `Aluno ${i}`, { classId: k.id, status: "CONFIRMED" });
    }
    const r = await classes(id);
    expect(r.cells.lessons).toBe(6);
    inOrder(r.html, ["Turma 3", "<details", "Mais 2 aulas", "Turma 4", "Turma 5", "</details>"]);
    expect(r.html).not.toContain("/painel/agenda");
  });
  it("feriado e recesso: turma não tem aula, e a próxima aparece no lugar", async () => {
    const id = await make("Escola de Música Lua");
    const p = await course(id, "Violão");
    const a = await klass(id, p.id, "Turma A", { days: [3, 4] });
    await enroll(id, p.id, "Caio Reis", { classId: a.id, status: "CONFIRMED" });
    await db.agendaBlock.create({ data: { storeId: id, day: TODAY, endDay: TODAY, start: 0, end: 1440 } });
    // recesso com data para acabar cobre a quinta
    await db.agendaWeekly.create({ data: { storeId: id, days: [4], start: 0, end: 1440, startsOn: "2026-12-01", endsOn: "2027-01-02" } });
    const r = await classes(id);
    expect(r.cells.lessons).toBe(0);
    expect(r.html).toContain("Próxima aula");
    expect(r.html).not.toContain("Aulas de hoje");
    expect(r.html).toContain("Quarta, 06/01, às 19:00");
  });
  it("matrícula sem resposta e aluno que quer marcar aparecem, e somem do Para resolver", async () => {
    const id = await make("Escola de Música Mar");
    const p = await course(id, "Violão");
    const a = await enroll(id, p.id, "Caio Reis");
    await enroll(id, p.id, "Dora Lins", { kind: "TRIAL", createdAt: ago(2) });
    await enroll(id, p.id, "Enzo Melo", { status: "CONFIRMED", createdAt: ago(1), askedAt: ago(1) });
    await enroll(id, p.id, "Fábio Sá", { status: "CONFIRMED" });
    await enroll(id, p.id, "Gil Dias", { status: "WAITLIST" });
    const r = await classes(id);
    expect(r.cells).toMatchObject({ enrollments: 3 });
    expect(r.pending).toBe(true);
    expect(r.covers).toEqual(["matricula"]);
    inOrder(r.html, ["3 alunos esperando você", "Caio Reis", "Matrícula em Violão", "Dora Lins", "Aula experimental de Violão", "Enzo Melo", "Quer marcar as aulas"]);
    expect(r.html).toContain(`matricula=${a.id}`);
    expect(r.html).not.toContain("Fábio");
    expect(r.html).not.toContain("Gil");
  });
  it("professor particular com hora marcada: as aulas marcadas, e o Próximo não repete", async () => {
    const id = await make("Professor Davi de Violão", "servicos", TIMED);
    await course(id, "Pacote mensal", { course: { format: "FLEX" } });
    await order(id, "Caio Reis", { preferredSlot: `${TODAY}|14:00`, slotMinutes: 60, items: [{ productId: "x", name: "Aula avulsa", unitPrice: 100, qty: 1 }] });
    const r = await classes(id);
    // só pacote: não há vaga de turma para contar
    expect(r.cells).toEqual({ lessons: 1, enrollments: 0 });
    expect(r.covers).toEqual(["next"]);
    inOrder(r.html, ["Aulas de hoje", "14:00", "Caio Reis", "Aula avulsa"]);
  });
  it("saúde que dá aula em grupo: da pessoa, só nome e hora", async () => {
    const id = await make("Fisioterapeuta Ana Lima", "saude", TIMED);
    const p = await course(id, "Pilates para hérnia", { course: { format: "FLEX" } });
    const e = await enroll(id, p.id, "Caio Reis", { status: "CONFIRMED", courseName: "Pilates para hérnia" });
    await lesson(id, e.id, `${TODAY}|14:00`);
    await enroll(id, p.id, "Dora Lins", { courseName: "Pilates para hérnia" });
    const r = await classes(id);
    expect(r.html).toContain("Caio Reis");
    expect(r.html).toContain("Dora Lins");
    expect(r.html + JSON.stringify(r.data)).not.toContain("hérnia");
  });
  it("sem aula nem pedido: um passo só. Criar a turma, ou divulgar as vagas", async () => {
    const id = await make("Escola de Música Rio");
    expect((await classes(id)).data).toBeNull();
    const p = await course(id, "Violão");
    const first = await classes(id);
    expect(first.html).toContain(`/painel/produtos/${p.id}#turmas`);
    expect(first.html.match(/<a /g)).toHaveLength(1);
    expect(first.cells).toEqual({ lessons: 0, enrollments: 0 });
    await klass(id, p.id, "Turma de março", { startsOn: "2027-03-03", seats: 1 });
    const then = await classes(id);
    expect(then.html).toContain("1 vaga aberta");
    expect(then.html).toContain('href="/painel/divulgar"');
    expect(then.html.match(/<a /g)).toHaveLength(1);
  });
});

describe("na página", () => {
  const page = async (id: string) => {
    state.storeId = id;
    return renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
  };
  it("orçamento e matrícula aparecem uma vez só, com os números do grupo", async () => {
    const e = await make("Pintor Leo");
    await quote(e, "Caio Reis", { createdAt: new Date() });
    const h = await page(e);
    expect(h.match(/Caio Reis/g)).toHaveLength(1);
    expect(h).toContain("1 orçamento para responder");
    expect(h).not.toContain("Responder 1 orçamento");
    expect(h).toContain("Serviços pedidos hoje");
    // ninguém aceitou ainda: zero não ocupa lugar
    expect(h).not.toContain("Aceitos");

    const s = await make("Escola de Música Céu");
    const p = await course(s, "Violão");
    // todo dia, o dia inteiro: o número de hoje não depende de quando o teste roda
    const a = await klass(s, p.id, "Turma A", { days: [0, 1, 2, 3, 4, 5, 6], start: 0, end: 1439 });
    await enroll(s, p.id, "Gil Dias", { classId: a.id, status: "CONFIRMED" });
    await enroll(s, p.id, "Dora Lins", { createdAt: new Date() });
    const h2 = await page(s);
    expect(h2.match(/Dora Lins/g)).toHaveLength(1);
    expect(h2).not.toContain("Responder 1 pedido de aluno");
    // sem horário marcado, a tela Agenda só tem um convite: nada do Início leva aula até ela
    expect(h2).toMatch(/href="\/painel\/pedidos\/matriculas"[^>]*>(?:(?!<\/a>).)*Aula hoje/);
    for (const t of ["1 aluno esperando você", "Matrícula nova", "Vagas"]) expect(h2).toContain(t);
  });
});
