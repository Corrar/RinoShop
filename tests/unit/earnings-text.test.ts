import { describe, expect, it } from "vitest";
import { ENTRY_KINDS, isEntryKind, isPeriod, periodRange, STORE_SAYS_PAID } from "@/lib/courier/earnings-text";
import { bannedIn } from "@/lib/courier/rules";

describe("período dos ganhos", () => {
  it("dia", () => {
    expect(periodRange("dia", "2027-01-01")).toEqual({ from: "2027-01-01", to: "2027-01-01", prev: "2026-12-31", next: "2027-01-02", label: "sexta, 01/01/2027" });
  });
  it("a semana vai de segunda a domingo, também quando o dia é a ponta", () => {
    const week = { from: "2027-01-04", to: "2027-01-10", prev: "2026-12-28", next: "2027-01-11", label: "04/01 a 10/01/2027" };
    for (const ref of ["2027-01-04", "2027-01-07", "2027-01-10"]) expect(periodRange("semana", ref)).toEqual(week);
  });
  it("a semana que atravessa o ano mostra os dois anos", () => {
    expect(periodRange("semana", "2027-01-01")).toMatchObject({ from: "2026-12-28", to: "2027-01-03", label: "28/12/2026 a 03/01/2027" });
  });
  it("mês, com fevereiro bissexto e virada de ano", () => {
    expect(periodRange("mes", "2028-02-29")).toEqual({ from: "2028-02-01", to: "2028-02-29", prev: "2028-01-01", next: "2028-03-01", label: "fevereiro de 2028" });
    expect(periodRange("mes", "2026-12-31")).toMatchObject({ to: "2026-12-31", prev: "2026-11-01", next: "2027-01-01", label: "dezembro de 2026" });
    expect(periodRange("mes", "2027-04-30")).toMatchObject({ from: "2027-04-01", to: "2027-04-30", next: "2027-05-01" });
  });
  it("data que não existe não vira período", () => {
    for (const ref of ["2027-02-30", "", "ontem"]) expect(() => periodRange("mes", ref)).toThrow("Data inválida.");
  });
});

describe("tipos e textos", () => {
  it("só aceita os tipos da lista", () => {
    expect(Object.keys(ENTRY_KINDS)).toEqual(["FUEL", "MAINTENANCE", "OTHER", "INCOME"]);
    expect([isEntryKind("FUEL"), isEntryKind("toString"), isEntryKind(null), isPeriod("mes"), isPeriod("ano")]).toEqual([true, false, false, true, false]);
  });
  it("sem palavra proibida", () => {
    expect(bannedIn([...Object.values(ENTRY_KINDS), STORE_SAYS_PAID].join(" "))).toEqual([]);
  });
});
