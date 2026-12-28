/** Escola no painel: formulário da turma, textos da lista e a mesa de matrículas (abas, fila, aulas e WhatsApp). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PanelClass } from "@/lib/courses-server";
import type { BoardEnrollment, StoreLesson } from "@/lib/enrollments";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/painel/pedidos", useSearchParams: () => new URLSearchParams() }));

import { checkClass, courseSummary, emptyClass, readClass, seatsUsed, waitingText } from "@/components/painel/courses/class-form";
import { deskTab, enrollValues, enrollWhatsapp, queuePlaces, splitLessons, startTab, studentGroups } from "@/components/painel/enrollments/desk";
import { OrdersHeader } from "@/components/painel/orders-tabs";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const turma = (o: Partial<PanelClass> = {}): PanelClass => ({ id: "t1", name: "Básico 1", days: [2, 4], start: 1140, end: 1200, when: "Ter e qui, 19:00 às 20:00", seatsLeft: 3, teacher: "", startsOn: null, open: true, seats: 15, taken: 12, waiting: 0, ...o });
const pedido = (o: Partial<BoardEnrollment> = {}): BoardEnrollment => ({
  id: "m1", kind: "ENROLL", status: "NEW", cancelledBy: null, productId: "p1", classId: "t1", courseName: "Inglês", classText: "Básico 1 · Ter e qui, 19:00 às 20:00",
  studentName: "Ana Exemplo", guardianName: "", customerPhone: "18990000000", note: "", monthly: 25000, enrollFee: 5000, material: 18000, lessonsMonth: null, lessonMin: 60,
  professionalName: null, availability: [], perWeek: null, availabilityNote: "", askedAt: null, offersAt: null, holdUntil: null, lessons: null, reply: "", answeredAt: null, createdAt: "2026-12-28T12:00:00.000Z", updatedAt: "2026-12-28T12:00:00.000Z", ...o,
});
const aula = (id: string, slot: string, status: StoreLesson["status"] = "BOOKED"): StoreLesson => ({ id, slot, minutes: 60, professionalName: "Bia", status, kind: "ENROLL", inClass: false, enrollmentId: "m1", courseName: "Conversação", studentName: "Ana Exemplo", customerPhone: "18990000000" });

describe("turma", () => {
  it("vazia aponta cada campo que falta", () => {
    const r = checkClass(emptyClass());
    expect(r.ok).toBe(false);
    expect(r.ok ? {} : r.errors).toMatchObject({ name: expect.any(String), days: expect.any(String), start: expect.any(String), end: expect.any(String), seats: expect.any(String) });
  });
  it("preenchida vira o que o servidor recebe, e a salva volta igual", () => {
    const f = { ...emptyClass(), name: " Básico 1 ", days: [4, 2], start: "19:00", end: "20:00", seats: "15", startsOn: "2027-02-01" };
    const r = checkClass(f);
    expect(r).toEqual({ ok: true, input: { name: "Básico 1", days: [2, 4], start: "19:00", end: "20:00", seats: 15, teacher: "", startsOn: "2027-02-01", open: true } });
    expect(readClass(turma({ startsOn: "2027-02-01" }))).toMatchObject({ id: "t1", name: "Básico 1", days: [2, 4], start: "19:00", end: "20:00", seats: "15", startsOn: "2027-02-01", open: true });
  });
  it("terminar antes de começar não passa", () => {
    const r = checkClass({ ...emptyClass(), name: "A", days: [1], start: "20:00", end: "19:00", seats: "5" });
    expect(r.ok ? {} : r.errors).toHaveProperty("end");
  });
  it("vagas e espera", () => {
    expect(seatsUsed(turma())).toBe("12 de 15 vagas");
    expect(seatsUsed(turma({ seats: 1, taken: 0 }))).toBe("0 de 1 vaga");
    expect([0, 1, 3].map((waiting) => waitingText(turma({ waiting })))).toEqual(["", "1 na espera", "3 na espera"]);
  });
  it("lista de produtos: quantas turmas, ou quantas aulas no horário flexível", () => {
    const c = { format: "CLASS" as const, enrollFee: null, material: null, months: null, trial: false, trialLessons: 1, trialDays: 30 as const, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL" as const, lessonMin: 60, lessonsMonth: null };
    expect([0, 1, 3].map((n) => courseSummary(c, n))).toEqual(["Sem turma", "1 turma", "3 turmas"]);
    expect(courseSummary({ ...c, format: "FLEX", lessonsMonth: 8 }, 0)).toBe("8 aulas por mês");
  });
});

describe("mesa de matrículas", () => {
  it("cada situação tem a sua aba", () => {
    expect(deskTab(pedido())).toBe("novas");
    expect(deskTab(pedido({ kind: "TRIAL" }))).toBe("novas");
    expect(deskTab(pedido({ status: "WAITLIST" }))).toBe("espera");
    expect(deskTab(pedido({ status: "CONFIRMED" }))).toBe("alunos");
    expect(deskTab(pedido({ kind: "TRIAL", status: "CONFIRMED" }))).toBe("experimentais");
    for (const status of ["DECLINED", "CANCELLED", "DONE"] as const) expect(deskTab(pedido({ status }))).toBe("encerradas");
  });
  it("abre na matrícula do aviso; sem aviso, no que espera resposta e depois nos alunos", () => {
    const novo = pedido({ id: "a" });
    const aluno = pedido({ id: "b", status: "CONFIRMED" });
    expect(startTab([novo, aluno], "b")).toBe("alunos");
    expect(startTab([novo, aluno], null)).toBe("novas");
    expect(startTab([aluno], null)).toBe("alunos");
    expect(startTab([], null)).toBe("novas");
    expect(startTab([aluno, pedido({ id: "c", status: "DONE" })], "c")).toBe("alunos");
  });
  it("valores do pedido", () => {
    expect(flat(enrollValues(pedido()))).toBe("R$ 250/mês · Matrícula R$ 50 · Material R$ 180");
    expect(flat(enrollValues(pedido({ enrollFee: null, material: null })))).toBe("R$ 250/mês");
    expect(enrollValues(pedido({ kind: "TRIAL" }))).toBe("Aula grátis");
  });
  it("lugar na fila é por turma, na ordem de chegada", () => {
    const w = (id: string, classId: string, min: number) => pedido({ id, classId, status: "WAITLIST", createdAt: `2026-12-28T12:0${min}:00.000Z` });
    expect([...queuePlaces([w("b", "t1", 2), w("a", "t1", 1), w("c", "t2", 3), pedido({ id: "z" })])]).toEqual([["a", 1], ["b", 2], ["c", 1]]);
  });
  it("alunos por turma, e a busca acha pelo responsável e sem acento", () => {
    const list = [
      pedido({ id: "1", status: "CONFIRMED", studentName: "Bruno Exemplo" }),
      pedido({ id: "2", status: "CONFIRMED", studentName: "Ana Exemplo" }),
      pedido({ id: "3", status: "CONFIRMED", studentName: "Gabi Exemplo", guardianName: "Cátia Exemplo", courseName: "Espanhol", classText: "Iniciante · Sábado" }),
    ];
    expect(studentGroups(list, "").map((g) => [g.title, g.items.map((e) => e.id)])).toEqual([["Espanhol", ["3"]], ["Inglês", ["2", "1"]]]);
    expect(studentGroups(list, "catia").flatMap((g) => g.items.map((e) => e.id))).toEqual(["3"]);
  });
  it("aulas: as que já começaram sem resposta primeiro, depois as próximas", () => {
    const now = new Date("2026-12-28T15:00:00.000Z"); // 12:00 em SP
    const r = splitLessons([aula("velha", "2026-12-26|19:00"), aula("dada", "2026-12-22|19:00", "DONE"), aula("hoje-cedo", "2026-12-28|09:00"), aula("hoje-tarde", "2026-12-28|19:00")], now, "America/Sao_Paulo");
    expect(r.toMark.map((l) => l.id)).toEqual(["velha", "hoje-cedo"]);
    expect(r.next.map((l) => l.id)).toEqual(["hoje-tarde"]);
  });
  it("WhatsApp fala com o responsável do menor e não leva link com segredo", () => {
    const o = { storeName: "Escola Exemplo", origin: "https://exemplo.test", now: new Date("2026-12-28T15:00:00.000Z"), tz: "America/Sao_Paulo" as const };
    const novo = enrollWhatsapp(pedido({ guardianName: "Cátia Exemplo" }), o);
    expect(novo).toContain("Oi, Cátia! Aqui é Escola Exemplo.");
    expect(novo).toContain("Ana Exemplo");
    expect(novo).not.toContain("Esperando");
    expect(enrollWhatsapp(pedido({ status: "CONFIRMED" }), o)).toContain("Matrícula confirmada");
    expect(`${novo}${enrollWhatsapp(pedido({ status: "CONFIRMED" }), o)}`).not.toMatch(/\?t=/);
  });
});

describe("abas de Pedidos", () => {
  const html = (enrollments: number | null, active: "ao-vivo" | "matriculas" = "ao-vivo") => renderToStaticMarkup(createElement(OrdersHeader, { active, newCount: 0, newQuotes: 0, enrollments }));
  it("Matrículas só para quem tem curso, com o contador", () => {
    expect(html(null)).not.toContain("Matrículas");
    expect(html(0)).toContain('href="/painel/pedidos/matriculas"');
    expect(html(3)).toMatch(/Matrículas<span[^>]*>3<\/span>/);
  });
});
