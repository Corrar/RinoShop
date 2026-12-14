import { describe, expect, it } from "vitest";
import { normalizePixKey } from "@/lib/pix-key";

const key = (v: string) => {
  const r = normalizePixKey(v);
  return r.ok ? r.key : `ERR:${r.error}`;
};

describe("normalizePixKey", () => {
  it("CPF com pontuação vira só números", () => expect(key("529.982.247-25")).toBe("52998224725"));
  it("CPF inválido formatado é recusado", () => expect(key("123.456.789-00")).toMatch(/^ERR/));
  it("celular com DDD vira +55", () => expect(key("(18) 99999-9999")).toBe("+5518999999999"));
  it("celular só números (não é CPF) vira +55", () => expect(key("18999999999")).toBe("+5518999999999"));
  it("telefone com +55", () => expect(key("+55 18 99999-9999")).toBe("+5518999999999"));
  it("CNPJ formatado", () => expect(key("11.222.333/0001-81")).toBe("11222333000181"));
  it("e-mail em minúsculas", () => expect(key(" Financeiro@Vitraa.com.br ")).toBe("financeiro@vitraa.com.br"));
  it("chave aleatória", () => expect(key("123E4567-E89B-12D3-A456-426614174000")).toBe("123e4567-e89b-12d3-a456-426614174000"));
  it("lixo é recusado", () => expect(key("minha chave")).toMatch(/^ERR/));
  it("e-mail longo demais é recusado", () => expect(key(`${"a".repeat(80)}@x.com`)).toMatch(/^ERR/));
});
