/** Telas do aluno: aula experimental, acompanhamento da matrícula, aulas do pacote e a lista em Pedidos. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnrollmentSnapshot } from "@/lib/enrollments";
import type { LessonRow, Schedule } from "@/lib/lesson-booking";
import type { EnrollRow } from "@/components/site/enrollment/enroll-list";
import type { LocalEnrollment } from "@/components/site/enrollment/my-enrollments";

vi.mock("@/app/(site)/matricula/[id]/actions", () => ({ amIWatchingEnrollment: null, bookMyLesson: null, cancelMyEnrollment: null, cancelMyLesson: null, unwatchMyEnrollment: null, watchMyEnrollment: null }));
vi.mock("@/app/(site)/matricula/[id]/lesson-actions", () => ({ askMySchool: null, bookMyLessons: null, claimMySeat: null, moveMyLesson: null, pickMyOffers: null, planMyLessons: null }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {}, refresh: () => {} }) }));
const local = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/components/site/cart/local-store", async (original) => ({ ...(await original<object>()), useLocalStore: () => local.list }));

const { EnrollTracker } = await import("@/components/site/enrollment/enroll-tracker");
const { newestEnrollment, readEnrollment } = await import("@/components/site/enrollment/enroll-live");
const { splitLessons } = await import("@/components/site/enrollment/enroll-text");
const { deviceEnrollments, EnrollSection, UnlessDeviceEnrollments } = await import("@/components/site/enrollment/enroll-list");
const { enrollPayload } = await import("@/components/site/enrollment/enroll-form");
const { clearEnrollDrafts, enrollSendKey } = await import("@/components/site/enrollment/enroll-draft");
const { trialRequestSchema } = await import("@/lib/enrollment");
const { DEFAULT_RULES } = await import("@/lib/lesson-rules");

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const NOW = new Date("2026-12-28T15:00:00Z");
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  local.list = [];
});

const snap = (p: Partial<EnrollmentSnapshot> = {}): EnrollmentSnapshot => ({
  kind: "ENROLL", status: "NEW", cancelledBy: null, reply: "", slot: null, slotMinutes: null, professionalName: null, canCancel: true, waitPos: null, schedule: null, holdUntil: null, answeredAt: null, updatedAt: "2026-12-28T10:00:00.000Z", ...p,
});
const shop = { name: "Escola Exemplo", logoUrl: null, brandColor: "#123456", href: "/loja/escola" as string | null, whatsapp: "18990000000" as string | null, phone: null as string | null, gone: false, tz: "America/Sao_Paulo" as const };
const base = { id: "e1", productId: "c1" as string | null, courseName: "Inglês", classText: "Kids · Seg e qua, 14:00 às 15:00", studentName: "Criança Exemplo", guardianName: "Ana Exemplo", note: "Já fez o básico", monthly: 25000 as number | null, enrollFee: 5000 as number | null, material: 18000 as number | null, lessonsMonth: null as number | null, lessonMin: null as number | null, createdAt: "2026-12-28T10:00:00.000Z", hasAccount: false };
const screen = (s: Partial<EnrollmentSnapshot> = {}, more: Partial<typeof base> = {}, store: Partial<typeof shop> = {}) =>
  nbsp(renderToStaticMarkup(createElement(EnrollTracker, { token: "seg/redo", pushKey: null, origin: "https://vitraa.teste", initial: snap(s), enrollment: { ...base, ...more, store: { ...shop, ...store } } })));
const waText = (html: string) => new URL(/href="(https:\/\/wa\.me[^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&") ?? "http://x").searchParams.get("text") ?? "";

describe("acompanhamento por situação", () => {
  it("em análise: o que foi pedido, cada valor na sua linha, quem cobra, cancelar e WhatsApp sem o segredo", () => {
    const html = screen();
    for (const t of ["Esperando a escola", "Inglês", "Kids · Seg e qua, 14:00 às 15:00", "Criança Exemplo", "Ana Exemplo", "Já fez o básico", "R$ 250", "por mês", "R$ 50", "R$ 180", "A mensalidade é paga direto para a escola.", "Cancelar pedido"]) expect(html).toContain(t);
    expect(waText(html)).toContain("Pedido de matrícula");
    expect(waText(html)).toContain("/painel/pedidos/matriculas?matricula=e1");
    expect(waText(html)).not.toContain("seg/redo");
  });
  it("na espera: diz o lugar na fila", () => {
    expect(screen({ status: "WAITLIST", waitPos: 2 })).toContain("2º lugar da fila");
    expect(screen({ status: "WAITLIST", waitPos: 1 })).toContain("primeira pessoa da fila");
  });
  it("confirmada: resposta da escola, combinar o começo e nada de cancelar", () => {
    const html = screen({ status: "CONFIRMED", canCancel: false, reply: "Traga um caderno." });
    expect(html).toContain("Matrícula confirmada");
    expect(html).toContain("Traga um caderno.");
    expect(html).not.toContain("Cancelar pedido");
    expect(html).not.toContain("Suas aulas");
  });
  it("experimental: dia e hora em destaque, grátis e sem valores do curso", () => {
    const html = screen({ kind: "TRIAL", status: "CONFIRMED", slot: "2026-12-31|19:00", slotMinutes: 60, professionalName: "Bia" });
    expect(html).toContain("Experimental confirmada");
    expect(html).toContain("Quinta, 31/12, às 19:00 · com Bia · 1h");
    expect(html).toContain("Grátis");
    expect(html).not.toContain("R$ 250");
    expect(html).toContain("Cancelar aula");
  });
  it("experimental dada leva ao curso; recusada mostra o motivo e outra escola", () => {
    expect(screen({ kind: "TRIAL", status: "DONE", slot: "2026-12-20|19:00", canCancel: false })).toContain('href="/loja/escola?produto=c1"');
    const no = screen({ status: "DECLINED", canCancel: false, reply: "Turma fechada" });
    expect(no).toContain("Turma fechada");
    expect(no).toContain('href="/buscar"');
  });
  it("cancelada: diz quem cancelou; escola que saiu não promete resposta nem contato", () => {
    expect(screen({ status: "CANCELLED", cancelledBy: "CUSTOMER", canCancel: false })).toContain("Você cancelou");
    expect(screen({ status: "CANCELLED", cancelledBy: "STORE", canCancel: false })).toContain("A escola cancelou");
    const gone = screen({ status: "NEW" }, {}, { gone: true, href: null, whatsapp: null });
    expect(gone).toContain("saiu do Vitraa");
    expect(gone).not.toContain("já recebeu");
  });
  it("sem conta, pede para guardar o link", () => {
    expect(screen()).toContain("Guarde este link");
    expect(screen({}, { hasAccount: true })).toContain("na sua conta");
  });
});

const lesson = (id: string, slot: string, status: LessonRow["status"] = "BOOKED", can = false): LessonRow => ({ id, slot, status, canCancel: can, canMove: can, inClass: false, minutes: 60, professionalId: "p1", professionalName: "Bia" });
const plan = (p: Partial<Schedule> = {}): Schedule => ({
  whoBooks: "STUDENT", inClass: false, minutes: 60, trial: { total: 6, done: 2, booked: 2, missed: 0, left: 2 }, until: "2027-01-24", months: [], toBook: 2, text: "Ter e qui, 19:00",
  lessons: [lesson("x", "2026-12-22|19:00", "DONE"), lesson("y", "2026-12-24|19:00", "DONE"), lesson("a", "2026-12-29|19:00", "BOOKED", true), lesson("b", "2026-12-31|19:00", "BOOKED", true)],
  availability: [], perWeek: null, availabilityNote: "", askedAt: null, schoolReminded: false, offers: [], changeHours: 12, limits: DEFAULT_RULES, ...p,
});
const pack = (p: Partial<Schedule> = {}) => plan({ trial: null, until: null, months: [{ month: "2026-12", used: 3, left: 5 }], toBook: 5, lessons: [lesson("a", "2026-12-30|10:00", "BOOKED", true), lesson("b", "2026-12-20|10:00", "DONE")], ...p });
const trial = (p: Partial<Schedule> = {}, s: Partial<EnrollmentSnapshot> = {}) => screen({ kind: "TRIAL", status: "CONFIRMED", schedule: plan(p), ...s }, { classText: "" });

describe("experimentais", () => {
  it("quantas foram, prazo, próxima em destaque e o que falta marcar, antes da situação", () => {
    const html = trial();
    for (const t of ["2 de 6 aulas", "Use até 24/01", "Próxima aula", "Amanhã, às 19:00", "com Bia", "Trocar horário", "Desmarcar", "Marcar as 2 que faltam", "Quinta, 31/12, às 19:00", "Aulas que já passaram (2)"]) expect(html).toContain(t);
    expect(html.indexOf("2 de 6 aulas")).toBeLessThan(html.indexOf("Situação do pedido"));
    expect(html).toContain('aria-label="2 de 6 aulas feitas, 2 marcadas, 2 para marcar"');
  });
  it("esperando a escola: mostra quando pode e não oferece marcar de novo", () => {
    const html = trial({ lessons: [], text: "", askedAt: "2026-12-28T10:00:00.000Z", schoolReminded: true, availability: [{ day: 2, start: 1080, end: 1380 }], trial: { total: 6, done: 0, booked: 0, missed: 0, left: 6 }, toBook: 6 }, { status: "NEW" });
    for (const t of ["Esperando a escola", "A escola vai marcar", "Você pode: Ter à noite", "Já lembramos a escola", "Alterar"]) expect(html).toContain(t);
    expect(html).not.toContain("Montar minhas aulas");
  });
  it("a escola mandou horários: escolher vem antes de tudo", () => {
    const html = trial({ lessons: [], askedAt: "2026-12-28T10:00:00.000Z", offers: [{ slot: "2026-12-30|18:00", professionalId: "p1", professionalName: "Bia" }, { slot: "2026-12-31|18:00", professionalId: null, professionalName: null }] }, { status: "NEW" });
    for (const t of ["A escola mandou estes horários", "Escolha até 2.", "Quarta, 30/12, às 18:00", "Nenhum serve", "Escolha o horário"]) expect(html).toContain(t);
    expect(html.indexOf("A escola mandou")).toBeLessThan(html.indexOf("Situação do pedido"));
    expect(html).toContain("Escolha seu horário");
    for (const t of ["A escola vai marcar", "Esperando a escola"]) expect(html).not.toContain(t);
  });
  it("sem nenhuma marcada: montar, ou dizer quando pode se é a escola que marca", () => {
    const none = { lessons: [], trial: { total: 6, done: 0, booked: 0, missed: 0, left: 6 }, toBook: 6 };
    expect(trial(none)).toContain("Montar minhas aulas");
    expect(trial({ ...none, whoBooks: "SCHOOL" })).toContain("Dizer quando posso");
  });
  it("pedido que a escola ainda vai confirmar não oferece marcar mais", () => {
    const html = trial({}, { status: "NEW" });
    expect(html).toContain("vai confirmar as aulas");
    expect(html).not.toContain("Marcar as 2 que faltam");
  });
  it("depois da última, convida para a matrícula uma vez só", () => {
    const done = { trial: { total: 6, done: 6, booked: 0, missed: 0, left: 0 }, toBook: 0, lessons: [lesson("x", "2026-12-22|19:00", "DONE")] };
    for (const html of [trial(done), trial(done, { status: "DONE", canCancel: false })]) {
      expect(html).toContain("Gostou das aulas?");
      expect(html.split('href="/loja/escola?produto=c1"')).toHaveLength(2);
    }
    expect(trial()).not.toContain("Gostou das aulas?");
  });
  it("fora do prazo da escola, diz com quem falar", () => {
    const html = trial({ changeHours: null, lessons: [lesson("a", "2026-12-29|19:00")] });
    expect(html).toContain("Para desmarcar, fale com a escola.");
    expect(html).not.toContain(">Desmarcar<");
  });
});

describe("vaga guardada", () => {
  it("quem é da vez vê a vaga, o prazo no relógio da escola e quanto falta", () => {
    const html = screen({ status: "WAITLIST", waitPos: 1, holdUntil: "2026-12-29T14:00:00.000Z" });
    for (const t of ["Abriu uma vaga para você!", "amanhã, às 11:00", "23 h", "Quero a vaga", "Sair da lista de espera"]) expect(html).toContain(t);
  });
  it("prazo vencido volta a ser só a fila", () => {
    const html = screen({ status: "WAITLIST", waitPos: 1, holdUntil: "2026-12-28T14:00:00.000Z" });
    expect(html).not.toContain("Quero a vaga");
    expect(html).toContain("primeira pessoa da fila");
  });
});

describe("pacote do mês", () => {
  it("quantas restam, próxima aula com trocar e desmarcar, e montar as que faltam", () => {
    const html = screen({ status: "CONFIRMED", canCancel: false, schedule: pack() }, { classText: "", lessonsMonth: 8, lessonMin: 60 });
    for (const t of ["Suas aulas", "Restam 5 de 8 aulas em dezembro", "Quarta, 30/12, às 10:00", "com Bia", "Trocar horário", "Desmarcar", "Marcar as 5 que faltam"]) expect(html).toContain(t);
  });
  it("mês gasto não deixa marcar", () => {
    const html = screen({ status: "CONFIRMED", canCancel: false, schedule: pack({ toBook: 0, months: [{ month: "2026-12", used: 8, left: 0 }] }) });
    expect(html).toContain("Você já marcou as 8 aulas de dezembro");
    expect(html).not.toContain("que faltam");
  });
  it("separa o que vem do que passou; desmarcada some e a em andamento conta como passada", () => {
    const { next, past } = splitLessons([lesson("x", "2026-12-28|11:00"), lesson("a", "2026-12-30|10:00"), lesson("b", "2026-12-20|10:00", "MISSED"), lesson("c", "2026-12-29|10:00", "CANCELLED"), lesson("d", "2026-12-28|18:00")], NOW, "America/Sao_Paulo");
    expect(next.map((l) => l.id)).toEqual(["d", "a"]);
    expect(past.map((l) => l.id)).toEqual(["x", "b"]);
  });
});

describe("consulta ao vivo", () => {
  it("lê com o segredo; apagada só com o 404 da nossa rota", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "not_found" }, { status: 404 })));
    expect(await readEnrollment("e1", "a+b")).toBe("gone");
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/matricula/e1?t=a%2Bb");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 404 })));
    expect(await readEnrollment("e1", null)).toBeNull();
  });
  it("marcar aula não muda o updatedAt: no empate vale a consulta mais recente", () => {
    const now = snap();
    const next = snap({ schedule: pack() });
    expect(newestEnrollment(now, next)).toBe(next);
    expect(newestEnrollment(now, snap({ updatedAt: "2026-12-28T09:00:00.000Z" }))).toBe(now);
  });
});

describe("envio da aula experimental", () => {
  const target = { storeId: "s1", productId: "c1", classId: null, waitlist: false, trial: { lessons: [{ slot: "2026-12-30|10:00", professionalId: "p1" }], availability: [], perWeek: null, professionalId: null } };
  const values = { studentName: "Ana Exemplo", guardianName: "", minor: false, phone: "18990000000", note: "" };
  it("o que sai do aparelho passa na conferência do servidor", () => {
    const p = trialRequestSchema.parse(enrollPayload(target, values, "0123456789abcdef"));
    expect(p).toMatchObject({ lessons: [{ slot: "2026-12-30|10:00", professionalId: "p1" }], classId: null, studentName: "Ana Exemplo" });
  });
  it("matrícula e experimental do mesmo curso não dividem a chave; outro horário é outro pedido", () => {
    clearEnrollDrafts();
    const trial = enrollSendKey(target, values);
    const enroll = enrollSendKey({ ...target, trial: undefined }, values);
    expect(enroll).not.toBe(trial);
    expect(enrollSendKey(target, values)).toBe(trial);
    expect(enrollSendKey({ ...target, trial: { ...target.trial, lessons: [{ slot: "2026-12-30|11:00", professionalId: "p1" }] } }, values)).not.toBe(trial);
  });
});

describe("lista em Pedidos", () => {
  const row = (id: string, status?: EnrollRow["status"], more: Partial<EnrollRow> = {}): EnrollRow => ({ id, href: `/matricula/${id}`, storeName: `Escola ${id}`, courseName: "Inglês", kind: "ENROLL", createdAt: 1, status, ...more });
  it("em andamento primeiro, encerradas depois e o resto em Ver mais", () => {
    const html = renderToStaticMarkup(createElement(EnrollSection, { title: "Matrículas", rows: [row("a", "DONE"), row("b", "DECLINED"), row("c", "CANCELLED"), row("d", "DONE"), row("e", "CONFIRMED"), row("f", "NEW")] }));
    const at = (id: string) => html.indexOf(`/matricula/${id}"`);
    expect(at("e")).toBeLessThan(at("a"));
    expect(at("f")).toBeLessThan(at("a"));
    expect(html).toContain("Ver mais 1 matrícula");
  });
  it("experimental mostra o dia da aula", () => {
    const html = renderToStaticMarkup(createElement(EnrollSection, { title: "Matrículas", rows: [row("a", "CONFIRMED", { kind: "TRIAL", slot: "2026-12-31|19:00" })] }));
    expect(html).toContain("Aula experimental");
    expect(html).toContain("quinta, 31/12, às 19:00");
    expect(html).toContain("Experimental confirmada");
  });
  it("o que espera a pessoa aparece na linha; vaga vencida não", () => {
    const html = (e: Partial<EnrollRow>) => renderToStaticMarkup(createElement(EnrollSection, { title: "Matrículas", rows: [row("a", "CONFIRMED", { kind: "TRIAL", ...e })] }));
    expect(html({ offers: true })).toContain("Escolha seu horário");
    expect(html({ trial: { total: 6, done: 2, booked: 1, missed: 0, left: 3 } })).toContain("2 de 6 aulas");
    expect(html({ asked: true })).toContain("Esperando a escola");
    expect(html({ status: "WAITLIST", holdUntil: "2026-12-29T14:00:00.000Z" })).toContain("Abriu uma vaga para você");
    expect(html({ status: "WAITLIST", holdUntil: "2026-12-28T14:00:00.000Z" })).not.toContain("Abriu uma vaga");
  });
  it("num aparelho dividido, só aparece para quem pediu; sem repetir as da conta", () => {
    const e = (id: string, p: Partial<LocalEnrollment> = {}): LocalEnrollment => ({ id, token: "t", kind: "ENROLL", storeName: "Escola", courseName: "Inglês", createdAt: 1, ...p });
    const all = [e("solta"), e("daconta", { account: "u1" }), e("minha", { owner: "u1" }), e("dela", { owner: "u2" }), e("repetida")];
    expect(deviceEnrollments(all, ["repetida"], "u1").map((x) => x.id)).toEqual(["solta", "minha"]);
    expect(deviceEnrollments(all, [], null).map((x) => x.id)).toEqual(["solta", "repetida"]);
    local.list = [e("solta")];
    expect(renderToStaticMarkup(createElement(UnlessDeviceEnrollments, null, "vazio"))).toBe("");
    local.list = [];
    expect(renderToStaticMarkup(createElement(UnlessDeviceEnrollments, null, "vazio"))).toBe("vazio");
  });
});
