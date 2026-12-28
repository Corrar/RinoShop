import { describe, expect, it } from "vitest";
import {
  canCustomerCancel,
  enrollHref,
  enrollInputSchema,
  enrollPanelUrl,
  enrollRequestMessage,
  enrollStatusText,
  feesText,
  isLiveEnrollment,
  lessonCancelable,
  monthUse,
  samePerson,
  takesSeat,
  trialRequestSchema,
} from "@/lib/enrollment";

const base = {
  storeId: "loja-1",
  productId: "curso-1",
  classId: "turma-1",
  idemKey: "a".repeat(20),
  studentName: "  Ana   Souza ",
  minor: false,
  guardianName: "",
  phone: "(18) 99000-0000",
  note: "",
};

describe("envio da matrícula", () => {
  it("limpa o nome e o telefone; a espera é só quando a pessoa pede", () => {
    const p = enrollInputSchema.parse(base);
    expect(p).toMatchObject({ studentName: "Ana Souza", phone: "18990000000", waitlist: false });
  });
  it("menor de idade exige o nome do responsável", () => {
    const r = enrollInputSchema.safeParse({ ...base, minor: true, guardianName: " " });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]).toMatchObject({ path: ["guardianName"], message: "Informe o nome do responsável." });
    expect(enrollInputSchema.safeParse({ ...base, minor: true, guardianName: "Maria Souza" }).success).toBe(true);
  });
  it("adulto não guarda responsável, mesmo que o campo venha preenchido", () => {
    expect(enrollInputSchema.parse({ ...base, guardianName: "Maria" }).guardianName).toBe("");
  });
  it("recusa nome vazio, telefone sem DDD e chave estranha", () => {
    expect(enrollInputSchema.safeParse({ ...base, studentName: " " }).success).toBe(false);
    expect(enrollInputSchema.safeParse({ ...base, phone: "99000" }).success).toBe(false);
    expect(enrollInputSchema.safeParse({ ...base, idemKey: "x" }).success).toBe(false);
  });
  it("experimental: as aulas escolhidas, ou quando a pessoa pode", () => {
    expect(trialRequestSchema.safeParse(base).error!.issues[0].message).toBe("Marque os dias em que você pode.");
    expect(trialRequestSchema.safeParse({ ...base, lessons: [{ slot: "2026-12-29|MORNING" }] }).success).toBe(false);
    expect(trialRequestSchema.safeParse({ ...base, lessons: [{ slot: "2026-12-29|19:00" }, { slot: "2026-12-29|19:00" }] }).success).toBe(false);
    expect(trialRequestSchema.safeParse({ ...base, lessons: [{ slot: "2026-12-29|19:00" }] }).success).toBe(true);
    expect(trialRequestSchema.safeParse({ ...base, availability: [{ day: 2, start: 1080, end: 1320 }] }).success).toBe(true);
  });
});

describe("situações", () => {
  it("espera não ocupa vaga; experimental nunca ocupa", () => {
    expect(takesSeat({ kind: "ENROLL", status: "NEW" })).toBe(true);
    expect(takesSeat({ kind: "ENROLL", status: "CONFIRMED" })).toBe(true);
    expect(takesSeat({ kind: "ENROLL", status: "WAITLIST" })).toBe(false);
    // vaga guardada para quem é da vez conta como ocupada até o prazo
    const now = new Date("2026-12-28T12:00:00Z");
    expect(takesSeat({ kind: "ENROLL", status: "WAITLIST", holdUntil: new Date("2026-12-28T12:00:01Z") }, now)).toBe(true);
    expect(takesSeat({ kind: "ENROLL", status: "WAITLIST", holdUntil: now }, now)).toBe(false);
    expect(takesSeat({ kind: "TRIAL", status: "CONFIRMED" })).toBe(false);
    expect(isLiveEnrollment("WAITLIST")).toBe(true);
    expect(isLiveEnrollment("DONE")).toBe(false);
  });
  it("o texto muda para o aluno, para a escola e para a aula experimental", () => {
    expect(enrollStatusText({ kind: "ENROLL", status: "CONFIRMED" })).toBe("Matrícula confirmada");
    expect(enrollStatusText({ kind: "TRIAL", status: "CONFIRMED" })).toBe("Experimental confirmada");
    expect(enrollStatusText({ kind: "ENROLL", status: "NEW" }, "STORE")).toBe("Esperando sua resposta");
    expect(enrollStatusText({ kind: "ENROLL", status: "CANCELLED", cancelledBy: "CUSTOMER" }, "STORE")).toBe("O aluno cancelou");
  });
  it("o aluno cancela antes da resposta; depois, só a experimental (lesson-choices.test.ts)", () => {
    expect(canCustomerCancel({ kind: "ENROLL", status: "NEW" })).toBe(true);
    expect(canCustomerCancel({ kind: "ENROLL", status: "WAITLIST" })).toBe(true);
    expect(canCustomerCancel({ kind: "ENROLL", status: "CONFIRMED" })).toBe(false);
  });
});

describe("mesma pessoa", () => {
  it("nome curto é a mesma pessoa; irmãs com o primeiro nome igual não são", () => {
    expect(samePerson("Ana", "ana souza")).toBe(true);
    expect(samePerson("José  Lima", "Jose Lima")).toBe(true);
    expect(samePerson("Ana Clara Souza", "Ana Julia Souza")).toBe(false);
    expect(samePerson("Ana Souza", "Pedro Souza")).toBe(false);
  });
});

describe("pacote flexível", () => {
  const lessons = [
    { slot: "2026-12-02|10:00", status: "DONE" },
    { slot: "2026-12-09|10:00", status: "MISSED" },
    { slot: "2026-12-30|10:00", status: "BOOKED" },
    { slot: "2026-12-16|10:00", status: "CANCELLED" },
    { slot: "2027-01-05|10:00", status: "BOOKED" },
  ];
  it("conta marcada, dada e falta do mês da aula; cancelada não", () => {
    expect(monthUse(lessons, 4, "2026-12")).toEqual({ month: "2026-12", used: 3, left: 1 });
    expect(monthUse(lessons, 4, "2027-01")).toEqual({ month: "2027-01", used: 1, left: 3 });
    expect(monthUse(lessons, 2, "2026-12").left).toBe(0);
  });
  it("desmarca até o prazo da agenda; sem prazo, só falando com a escola", () => {
    const l = { slot: "2026-12-30|10:00", status: "BOOKED" };
    expect(lessonCancelable(l, 12, new Date("2026-12-29T20:00:00Z"))).toBe(true);
    expect(lessonCancelable(l, 12, new Date("2026-12-30T02:00:00Z"))).toBe(false);
    expect(lessonCancelable(l, null, new Date("2026-12-28T20:00:00Z"))).toBe(false);
    expect(lessonCancelable({ ...l, status: "DONE" }, 12, new Date("2026-12-28T20:00:00Z"))).toBe(false);
  });
});

describe("textos e links", () => {
  it("matrícula e material aparecem separados, só os que existem", () => {
    expect(feesText({ enrollFee: 5000, material: 18000 })).toBe("Matrícula R$\u00a050,00 · Material R$\u00a0180,00");
    expect(feesText({ enrollFee: null, material: null })).toBe("");
  });
  it("links do aluno e do painel", () => {
    expect(enrollHref("abc", "s+1")).toBe("/matricula/abc?t=s%2B1");
    expect(enrollPanelUrl("abc")).toBe("/painel/pedidos/matriculas?matricula=abc");
  });
  it("a mensagem para a escola não leva o link com segredo", () => {
    const m = enrollRequestMessage({ id: "abc", storeName: "Escola Exemplo", kind: "ENROLL", status: "NEW", courseName: "Inglês *A1*", classText: "Turma A", studentName: "Ana", guardianName: "", slotText: "", origin: "https://app.test" });
    expect(m).toContain("Escola Exemplo");
    expect(m).not.toContain("?t=");
    expect(m).not.toContain("*A1*");
  });
});
