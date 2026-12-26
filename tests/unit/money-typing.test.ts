import { describe, expect, it } from "vitest";
import { parseMoney, typeThousands } from "@/lib/format";

describe("typeThousands (preço alto enquanto a pessoa digita)", () => {
  it("põe os pontos de milhar", () => {
    expect(typeThousands("4")).toBe("4");
    expect(typeThousands("459")).toBe("459");
    expect(typeThousands("4590")).toBe("4.590");
    expect(typeThousands("45900")).toBe("45.900");
    expect(typeThousands("1245900")).toBe("1.245.900");
  });
  it("apagar e digitar no meio refaz os pontos", () => {
    expect(typeThousands("45.90")).toBe("4.590");
    expect(typeThousands("4.5900")).toBe("45.900");
  });
  it("mantém os centavos depois da vírgula, no máximo dois", () => {
    expect(typeThousands("45900,")).toBe("45.900,");
    expect(typeThousands("45900,5")).toBe("45.900,5");
    expect(typeThousands("45.900,509")).toBe("45.900,50");
    expect(typeThousands("1,2,3")).toBe("1,23");
  });
  it("limpa letras e zeros à esquerda", () => {
    expect(typeThousands("R$ 45.900,00")).toBe("45.900,00");
    expect(typeThousands("0045")).toBe("45");
    expect(typeThousands("0")).toBe("0");
    expect(typeThousands("")).toBe("");
    expect(typeThousands(",5")).toBe("0,5");
  });
  it("o que aparece na tela é o que é salvo", () => {
    for (const [typed, cents] of [["45900", 4_590_000], ["45900,5", 4_590_050], ["1245900", 124_590_000], ["850", 85_000]] as const)
      expect(parseMoney(typeThousands(typed))).toBe(cents);
  });
});
