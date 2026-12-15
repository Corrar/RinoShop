import { describe, expect, it } from "vitest";
import { lastMonths, monthKey, resolvePeriod } from "@/lib/finance";

// 30/nov 22:30 em Rinópolis = 1/dez 01:30 UTC (o servidor roda em UTC)
const lateNov30 = new Date("2026-12-01T01:30:00Z");

describe("meses no fuso de Rinópolis", () => {
  it("'Este mês' às 22h30 do dia 30 ainda é novembro", () => {
    const p = resolvePeriod("mes", lateNov30);
    expect(p.current.start!.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(p.previous!.start!.toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });

  it("lançamento das 21h30 do dia 30 cai em novembro", () => {
    expect(monthKey(new Date("2026-12-01T00:30:00Z"))).toBe("2026-11");
    expect(monthKey(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12");
  });

  it("últimos meses com virada de ano", () => {
    const m = lastMonths(3, new Date("2027-01-10T12:00:00Z"));
    expect(m.map((b) => b.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(m[0].start.toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(m[2].end.toISOString()).toBe("2027-02-01T03:00:00.000Z");
    expect(m[0].label).toMatch(/^nov\/26$/);
    expect(m[2].label).toBe("jan");
  });
});

describe("prazo do cupom em dias de calendário", async () => {
  const { expiresLabel } = await import("@/components/site/coupon-stub");
  // cupons acabam às 23h59 do último dia em Rinópolis
  const ends = (day: string) => new Date(`${day}T23:59:59.000-03:00`);
  const now = new Date("2026-12-15T10:00:00-03:00").getTime();
  it("hoje, amanhã e em N dias", () => {
    expect(expiresLabel(ends("2026-12-15"), now)).toBe("Acaba hoje");
    expect(expiresLabel(ends("2026-12-16"), now)).toBe("Acaba amanhã");
    expect(expiresLabel(ends("2026-12-18"), now)).toBe("Acaba em 3 dias");
  });
});
