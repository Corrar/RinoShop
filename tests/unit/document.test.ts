import { describe, expect, it } from "vitest";
import { documentError, documentKind, formatDocument, publicCnpj, validCnpj, validCpf } from "@/lib/document";

// números de exemplo com dígitos válidos (gerados, não são de ninguém)
const CNPJ_OK = "11222333000181";
const CPF_OK = "52998224725";

describe("CPF e CNPJ", () => {
  it("confere os dígitos verificadores", () => {
    expect(validCnpj(CNPJ_OK)).toBe(true);
    expect(validCnpj("11222333000182")).toBe(false);
    expect(validCnpj("11111111111111")).toBe(false);
    expect(validCpf(CPF_OK)).toBe(true);
    expect(validCpf("52998224726")).toBe(false);
    expect(validCpf("00000000000")).toBe(false);
  });

  it("mensagem certa para cada caso", () => {
    expect(documentError("")).toBeNull();
    expect(documentError(CNPJ_OK)).toBeNull();
    expect(documentError(CPF_OK)).toBeNull();
    expect(documentError("123")).toMatch(/11 dígitos/);
    expect(documentError("11222333000182")).toMatch(/CNPJ não existe/);
    expect(documentError("52998224726")).toMatch(/CPF não existe/);
  });

  it("no papel sai só CNPJ válido, formatado: CPF nunca", () => {
    expect(publicCnpj(CNPJ_OK)).toBe("11.222.333/0001-81");
    expect(publicCnpj("11.222.333/0001-81")).toBe("11.222.333/0001-81");
    for (const d of [CPF_OK, "529.982.247-25", `000${CPF_OK}`, "11222333000182", "11222333", "", null, undefined]) expect(publicCnpj(d)).toBeNull();
  });

  it("tipo e formato", () => {
    expect(documentKind(CNPJ_OK)).toBe("CNPJ");
    expect(documentKind(CPF_OK)).toBe("CPF");
    expect(formatDocument(CNPJ_OK)).toBe("11.222.333/0001-81");
    expect(formatDocument(CPF_OK)).toBe("529.982.247-25");
  });
});
