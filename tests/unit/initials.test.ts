import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { initials } from "@/lib/utils";

describe("inicial do nome no círculo", () => {
  it("nome que começa com emoji ou símbolo: usa a primeira letra de verdade", () => {
    expect(initials("🌻 Ana")[0]).toBe("A");
    expect(initials("🌻Ana")[0]).toBe("A");
    expect(initials("@maria")[0]).toBe("M");
    expect(initials("élton souza")[0]).toBe("É");
  });

  it("letras enfeitadas viram letras comuns, e não meio caractere", () => {
    expect(initials("𝓑𝓸𝓵𝓸𝓼 da Ana")).toBe("BA");
  });

  it("nome sem nenhuma letra vira ?, e não meio emoji", () => {
    for (const name of ["🌻🌻", "  ", ""]) expect(initials(name)[0], JSON.stringify(name)).toBe("?");
  });

  it("nenhuma tela do painel pega o primeiro pedaço do nome na mão (corta o emoji no meio)", () => {
    const files = ["src/app/painel", "src/components/painel", "src/components/shell"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => join(dir, f)),
    );
    const bad = files.filter((f) => /name(?:\[0\]|\.slice\(0, 1\)|\.charAt\(0\))\??\.toUpperCase\(\)/i.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
