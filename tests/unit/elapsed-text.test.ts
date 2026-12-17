import { describe, expect, it } from "vitest";
import { elapsedText } from "@/lib/format";

describe("elapsedText", () => {
  it("minutos até 1 hora", () => {
    expect(elapsedText(0)).toBe("0 min");
    expect(elapsedText(45)).toBe("45 min");
  });
  it("horas (e minutos) até 1 dia", () => {
    expect(elapsedText(60)).toBe("1 h");
    expect(elapsedText(130)).toBe("2 h 10 min");
  });
  it("dias depois disso: nunca '2518 min'", () => {
    expect(elapsedText(1440)).toBe("1 dia");
    expect(elapsedText(2518)).toBe("1 dia");
    expect(elapsedText(3 * 1440 + 5)).toBe("3 dias");
  });
});
