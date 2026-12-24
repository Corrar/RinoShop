import { describe, expect, it } from "vitest";
import { cleanMultiline, multilineText, oneLine, PRODUCT_DESCRIPTION_MAX } from "@/lib/multiline";

describe("textos com linhas", () => {
  it("guarda as linhas e tira o exagero", () => {
    expect(cleanMultiline("  Lavagem externa\r\nAspiração  \r\n\r\n\r\n\r\nCera\n ")).toBe("Lavagem externa\nAspiração\n\nCera");
  });

  it("limite conta o texto como a pessoa vê na tela", () => {
    const s = multilineText(5);
    expect(s.parse("ab\r\ncd")).toBe("ab\ncd");
    expect(s.safeParse("ab\r\ncde").error?.issues[0].message).toBe("Use no máximo 5 caracteres.");
  });

  it("prévia do link sai em uma linha", () => {
    expect(oneLine("Lavagem externa\nAspiração\n\nCera")).toBe("Lavagem externa · Aspiração · Cera");
  });

  it("descrição do serviço cabe a lista do que está incluso", () => {
    expect(PRODUCT_DESCRIPTION_MAX).toBe(1000);
  });
});
