/** Formulários de pacientes: o que entra na ficha e no registro da profissional. */
import { describe, expect, it } from "vitest";
import { clientFormSchema, councilParts, matchesClient, startSchema, whenText } from "@/lib/clients/forms";

const today = "2026-12-30";
const form = (over: Record<string, string> = {}) => clientFormSchema(today).safeParse({ name: "  Lia   Prado ", ...over });
const firstError = (r: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) => r.error?.issues[0]?.path[0];

describe("ficha", () => {
  it("só o nome basta; o resto fica vazio", () => {
    const r = form();
    expect(r.data).toMatchObject({ name: "Lia Prado", phone: "", data: { birth: null, sex: null, goal: "", pregnant: false, guardian: null } });
  });

  it("sem nome, com telefone pela metade, data que não existe ou no futuro: recusa no campo certo", () => {
    expect(firstError(form({ name: "  " }))).toBe("name");
    expect(firstError(form({ phone: "99000" }))).toBe("phone");
    expect(firstError(form({ birth: "2025-02-30" }))).toBe("birth");
    expect(firstError(form({ birth: "2027-01-01" }))).toBe("birth");
    expect(firstError(form({ birth: "1850-01-01" }))).toBe("birth");
    expect(firstError(form({ guardianPhone: "123" }))).toBe("guardianPhone");
  });

  it("gestante não vale para homem; responsável só existe com nome ou telefone", () => {
    expect(form({ sex: "M", pregnant: "on" }).data?.data.pregnant).toBe(false);
    expect(form({ sex: "F", pregnant: "on" }).data?.data.pregnant).toBe(true);
    expect(form({ guardianName: "Rui Prado", guardianPhone: "(18) 99000-0000" }).data?.data.guardian).toEqual({ name: "Rui Prado", phone: "18990000000" });
    expect(form({ guardianName: " " }).data?.data.guardian).toBeNull();
  });

  it("caractere invisível não derruba o banco, e as linhas do texto continuam", () => {
    const r = form({ name: "Lia\u0000 Prado", routine: "acorda às 6\r\ncafé às 7" });
    expect(r.data?.name).toBe("Lia Prado");
    expect(r.data?.data.about.routine).toBe("acorda às 6\ncafé às 7");
  });

  it("texto maior que o limite é recusado, não cortado", () => {
    expect(firstError(form({ goal: "x".repeat(201) }))).toBe("goal");
  });
});

describe("começar", () => {
  const start = (over: Record<string, string> = {}) => startSchema(true).safeParse({ proName: "Lia Prado", region: "3", number: "12.345", terms: "on", ...over });

  it("monta o registro como sai no relatório", () => {
    expect(start().data).toEqual({ proName: "Lia Prado", councilId: "CRN-3 12345" });
    expect(councilParts("CRN-3 12345")).toEqual({ region: "3", number: "12345" });
    expect(councilParts(null)).toEqual({ region: "", number: "" });
  });

  it("região de 1 a 11, número só com algarismos e aceite obrigatório", () => {
    expect(firstError(start({ region: "12" }))).toBe("region");
    expect(firstError(start({ region: "0" }))).toBe("region");
    expect(start({ region: "11" }).success).toBe(true);
    expect(firstError(start({ number: "abc" }))).toBe("number");
    expect(firstError(start({ terms: "" }))).toBe("terms");
    expect(firstError(startSchema(true).safeParse({ proName: "Lia Prado", region: "3", number: "1" }))).toBe("terms");
    // quem já aceitou só corrige os dados
    expect(startSchema(false).safeParse({ proName: "Lia Prado", region: "3", number: "1" }).success).toBe(true);
  });
});

describe("lista", () => {
  const row = { name: "Conceição Árvore", phone: "18990000000" };
  it("acha por parte do nome, sem acento, e pelo telefone com máscara", () => {
    expect(matchesClient(row, "arvore conc")).toBe(true);
    expect(matchesClient(row, "(18) 9900")).toBe(true);
    expect(matchesClient(row, "bruna")).toBe(false);
    expect(matchesClient(row, " ")).toBe(true);
  });

  it("diz o dia sem contas de cabeça", () => {
    expect(whenText("2026-12-30", today)).toBe("hoje");
    expect(whenText("2026-12-29", today)).toBe("ontem");
    expect(whenText("2026-12-31", today)).toBe("amanhã");
    expect(whenText("2026-11-05", today)).toBe("05/11");
    expect(whenText("2027-01-20", today)).toBe("20/01");
    expect(whenText("2025-11-05", today)).toBe("05/11/2025");
  });
});
