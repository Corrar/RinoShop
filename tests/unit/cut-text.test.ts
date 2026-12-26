import { describe, expect, it } from "vitest";
import { cutText } from "@/lib/cut-text";

describe("cutText", () => {
  it("texto curto fica igual e o comprido para no limite", () => {
    expect(cutText("Pão de queijo", 160)).toBe("Pão de queijo");
    expect(cutText("a".repeat(200), 160)).toBe("a".repeat(160));
  });

  it("emoji na divisa sai inteiro: meio emoji vira um quadrado na prévia do link", () => {
    expect(cutText(`${"a".repeat(159)}🍕 pizza`, 160)).toBe("a".repeat(159));
    // cabe inteiro
    expect(cutText(`${"a".repeat(158)}🍕 pizza`, 160)).toBe(`${"a".repeat(158)}🍕`);
  });
});
