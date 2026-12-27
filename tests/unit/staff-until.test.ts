/** Texto e conta do "Até quando?" da equipe, sempre no relógio da loja. */
import { describe, expect, it } from "vitest";
import { untilEnd, untilText } from "@/lib/staff-until";

const SP = "America/Sao_Paulo";
const MS = "America/Campo_Grande";

describe("fim do acesso escrito para o dono", () => {
  const now = new Date("2027-01-08T20:00:00-03:00"); // sexta
  it("convite até um dia: hoje, amanhã ou o dia da semana, sem hora", () => {
    expect(untilText(untilEnd("2027-01-08", now, SP)!, now, SP)).toBe("hoje");
    expect(untilText(untilEnd("2027-01-09", now, SP)!, now, SP)).toBe("amanhã");
    expect(untilText(untilEnd("2027-01-10", now, SP)!, now, SP)).toBe("domingo, 10/01");
    expect(untilText(untilEnd("2027-01-10", now, MS)!, now, MS)).toBe("domingo, 10/01");
  });
  it("contratado por dia: com a hora", () => {
    const end = new Date("2027-01-09T01:00:00-03:00");
    expect(untilText(end, now, SP)).toBe("amanhã, 1h");
    expect(untilText(end, new Date("2027-01-09T00:10:00-03:00"), SP)).toBe("hoje, 1h");
    // o mesmo instante em Três Lagoas ainda é meia-noite
    expect(untilText(end, now, MS)).toBe("amanhã, 0h");
    expect(untilText(new Date("2027-01-10T23:30:00-03:00"), now, SP)).toBe("domingo, 10/01, 23h30");
  });
});

describe("dia escolhido no convite", () => {
  it("vale até o último instante do dia da loja, de hoje até 90 dias", () => {
    // 23h30 em Três Lagoas já é o dia seguinte em São Paulo
    const late = new Date("2027-01-08T23:30:00-04:00");
    expect(untilEnd("2027-01-08", late, MS)).toEqual(new Date("2027-01-08T23:59:59.999-04:00"));
    expect(untilEnd("2027-01-08", late, SP)).toBeNull();
    expect(untilEnd("2027-04-08", late, MS)).not.toBeNull();
    expect(untilEnd("2027-04-09", late, MS)).toBeNull();
  });
  it("texto que não é um dia de verdade é recusado", () => {
    for (const bad of ["", "2027-02-31", "2027-13-01", "10/01/2027", "2027-01-10T10:00"]) expect(untilEnd(bad, new Date("2027-01-08T12:00:00Z"), SP)).toBeNull();
  });
});
