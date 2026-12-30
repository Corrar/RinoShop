/** Retorno do paciente: os textos que a tela mostra, as mensagens prontas do WhatsApp e o prazo que já vem marcado. */
import { describe, expect, it } from "vitest";
import { backMessage, calledText, contactOf, markedMessage, shortSlot } from "@/lib/clients/return-text";
import { samePerson } from "@/lib/clients/same-person";
import { lastReturn } from "@/lib/nutrition/form";

const HEALTH = /consulta|retorno|nutri|avalia|peso|plano|sa[úu]de|paciente/i;

describe("textos", () => {
  it("a sugestão diz o dia da semana e o mês; hoje e amanhã têm nome", () => {
    expect(shortSlot("2026-01-29|09:00", "2026-01-10")).toBe("qui, 29 de jan às 09:00");
    expect(shortSlot("2026-01-10|09:00", "2026-01-10")).toBe("hoje às 09:00");
    expect(shortSlot("2026-01-11|14:30", "2026-01-10")).toBe("amanhã às 14:30");
  });
  it("chamado há quantos dias, só se foi por este retorno", () => {
    const row = { returnOn: "2026-12-20", calledOn: "2026-12-22" };
    expect(calledText(row, "2026-12-30")).toBe("Chamado há 8 dias");
    expect(calledText(row, "2026-12-23")).toBe("Chamado ontem");
    expect(calledText(row, "2026-12-22")).toBe("Chamado hoje");
    expect(calledText({ ...row, calledOn: "2026-11-01" }, "2026-12-30")).toBeNull();
    expect(calledText({ returnOn: "2026-12-20" }, "2026-12-30")).toBeNull();
  });
});

describe("mensagens prontas", () => {
  const lia = contactOf({ name: "Lia Prado", phone: "18990000000" }, null)!;
  const kid = contactOf({ name: "Davi Prado", phone: "" }, { name: "Rui Prado", phone: "18991112222" })!;
  it("sem telefone, fala com o responsável; sem nenhum dos dois, ninguém", () => {
    expect(kid).toEqual({ name: "Rui Prado", phone: "18991112222", of: "Davi Prado" });
    expect(contactOf({ name: "Lia", phone: "" }, { name: "Rui", phone: "" })).toBeNull();
    expect(contactOf({ name: "Lia", phone: "" }, null)).toBeNull();
  });
  it("chamar de volta leva o link; sem horário aberto no app, pergunta o dia", () => {
    expect(backMessage(lia, "https://exemplo.test/loja/x")).toBe("Oi, Lia! Já está na hora de marcar o próximo horário. Escolha o melhor dia aqui: https://exemplo.test/loja/x");
    expect(backMessage(kid, null)).toBe("Oi, Rui! Já está na hora de marcar o próximo horário de Davi. Qual dia fica bom?");
  });
  it("marcou: dia com data e hora, e nada do que se trata", () => {
    expect(markedMessage(lia, "2026-01-29|09:00")).toBe("Oi, Lia! Seu horário ficou marcado: quinta, 29/01, às 09:00. Se precisar mudar, é só avisar.");
    expect(markedMessage(kid, "2026-01-29|09:00")).toContain("O horário de Davi ficou marcado: quinta, 29/01");
    for (const t of [backMessage(lia, null), backMessage(kid, null), markedMessage(lia, "2026-01-29|09:00")]) expect(t).not.toMatch(HEALTH);
  });
});

it("mesma pessoa: telefone, primeiro nome e nenhum sobrenome que contradiga; mãe e filho dividem o número e não são a mesma", () => {
  const maria = { name: "Maria Souza", phone: "18991112222" };
  expect(samePerson(maria, { name: "maria s.", phone: "+55 18 9111-2222" })).toBe(true);
  expect(samePerson(maria, { name: "João Souza", phone: "18991112222" })).toBe(false);
  expect(samePerson({ name: "Maria", phone: "" }, { name: "Maria", phone: "" })).toBe(false);
  const same = (a: string, b: string) => [samePerson({ name: a, phone: maria.phone }, { name: b, phone: maria.phone }), samePerson({ name: b, phone: maria.phone }, { name: a, phone: maria.phone })];
  for (const [a, b] of [["Nina", "Nina Rocha"], ["Nina Rocha", "NÍNA da Rocha Lima"], ["João Reis Filho", "João Reis Filho"]]) expect(same(a, b), `${a} e ${b}`).toEqual([true, true]);
  for (const [a, b] of [["Maria Clara Modelo", "Maria Eduarda Modelo"], ["Ana Júlia", "Ana Laura"], ["João Reis", "João Reis Filho"], ["Rocha", "Nina Rocha"], ["", "Nina"]]) expect(same(a, b), `${a} e ${b}`).toEqual([false, false]);
});

describe("prazo que já vem marcado", () => {
  const rec = (day: string, back: { was: string | null; set: string | null } | null, voidedAt: string | null = null) => ({ day, data: { back, voidedAt } });
  it("o último usado para a pessoa; a anulada não conta; sem nenhum, não", () => {
    expect(lastReturn({ lastSeenOn: null, returnOn: null }, [])).toBe("0");
    const recs = [rec("2026-12-01", null), rec("2026-11-01", { was: null, set: "2026-12-16" }), rec("2026-10-01", { was: null, set: "2026-10-31" })];
    expect(lastReturn({ lastSeenOn: "2026-12-01", returnOn: null }, recs)).toBe("45");
    expect(lastReturn({ lastSeenOn: "2026-12-01", returnOn: null }, [rec("2026-12-01", { was: null, set: "2026-12-31" }, "2026-12-02T10:00:00Z"), ...recs])).toBe("45");
    expect(lastReturn({ lastSeenOn: "2026-12-01", returnOn: null }, [rec("2026-12-01", { was: null, set: null }), ...recs])).toBe("0");
  });
  it("o retorno que está valendo manda: ela corrigiu o prazo depois", () => {
    expect(lastReturn({ lastSeenOn: "2026-12-01", returnOn: "2026-12-16" }, [rec("2026-12-01", { was: null, set: "2026-12-31" })])).toBe("15");
    expect(lastReturn({ lastSeenOn: "2026-12-01", returnOn: "2026-12-21" }, [rec("2026-12-01", { was: null, set: "2026-12-31" })])).toBe("30");
  });
});
