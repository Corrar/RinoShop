import { describe, expect, it } from "vitest";
import { maskPhone } from "@/components/painel/phone-mask";

/** como quem digita: cada tecla entra no fim do que já está no campo */
const type = (keys: string) => [...keys].reduce((field, k) => maskPhone(field + k), "");

describe("telefone do cadastro de empresa", () => {
  it("o 55 do Brasil e o zero do DDD saem: colado, preenchido pelo celular ou vindo da conta", () => {
    for (const v of ["+55 18 99876-5432", "5518998765432", "055 18 99876-5432", "(018) 99876-5432", "18998765432"])
      expect(maskPhone(v), v).toBe("(18) 99876-5432");
    expect(maskPhone("551835841234")).toBe("(18) 3584-1234");
  });

  it("55 também é DDD: número do Rio Grande do Sul fica", () => {
    expect(maskPhone("55998765432")).toBe("(55) 99876-5432");
  });

  it("digitando tecla por tecla, com ou sem o 55", () => {
    expect(type("18998765432")).toBe("(18) 99876-5432");
    expect(type("+5518998765432")).toBe("(18) 99876-5432");
    expect(type("55998765432")).toBe("(55) 99876-5432");
    expect(type("189")).toBe("(18) 9");
    expect(maskPhone("")).toBe("");
  });

  it("dígito a mais não muda o número", () => {
    expect(maskPhone("(18) 99876-54321")).toBe("(18) 99876-5432");
  });
});
