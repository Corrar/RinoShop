import { afterEach, describe, expect, it, vi } from "vitest";
import { seasonAt } from "@/lib/season";

describe("tema da época", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("Natal de 1º de dezembro até o Dia de Reis, no horário de Brasília", () => {
    expect(seasonAt(new Date("2026-11-30T12:00:00-03:00"))).toBeNull();
    expect(seasonAt(new Date("2026-12-01T00:30:00-03:00"))).toBe("natal");
    expect(seasonAt(new Date("2026-12-25T12:00:00-03:00"))).toBe("natal");
    expect(seasonAt(new Date("2027-01-06T23:30:00-03:00"))).toBe("natal");
    expect(seasonAt(new Date("2027-01-07T00:30:00-03:00"))).toBeNull();
    // 02:00 UTC do dia 7 ainda é dia 6 em Brasília
    expect(seasonAt(new Date("2027-01-07T02:00:00Z"))).toBe("natal");
  });

  it("NEXT_PUBLIC_SEASON força ligado ou desligado", () => {
    vi.stubEnv("NEXT_PUBLIC_SEASON", "off");
    expect(seasonAt(new Date("2026-12-25T12:00:00-03:00"))).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_SEASON", "natal");
    expect(seasonAt(new Date("2026-07-10T12:00:00-03:00"))).toBe("natal");
  });
});
