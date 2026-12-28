/** Relógio da promoção do dia no aparelho: tem de bater com o do servidor, senão todo pedido é recusado. */
import { describe, expect, it } from "vitest";
import { noteSkew, serverNow } from "@/components/site/cart/server-clock";

const MIN = 60_000;
const HOUR = 60 * MIN;
/** hora de verdade em que o servidor montou a página */
const T = Date.parse("2026-12-29T02:30:00Z");

describe("relógio do servidor no aparelho", () => {
  it("primeira pintura: a hora da página", () => {
    expect(serverNow(null, T, null)).toBe(T);
  });
  it("aparelho certo: anda com ele", () => {
    const skew = noteSkew(null, T + 800, T);
    expect(Math.abs(serverNow(T + 5 * MIN, T, skew) - (T + 5 * MIN))).toBeLessThan(1000);
  });
  it("aparelho uma hora adiantado ou atrasado: continua a hora do servidor", () => {
    for (const off of [HOUR, -HOUR]) {
      const skew = noteSkew(null, T + off + 500, T);
      expect(Math.abs(serverNow(T + off + 10 * MIN, T, skew) - (T + 10 * MIN))).toBeLessThan(1000);
    }
  });
  it("página que ficou no cache não atrasa o relógio de quem já viu uma nova", () => {
    const fresh = noteSkew(null, T + 500, T);
    // voltou meia hora depois para a mesma página guardada
    const skew = noteSkew(fresh, T + 30 * MIN, T);
    expect(Math.abs(serverNow(T + 31 * MIN, T, skew) - (T + 31 * MIN))).toBeLessThan(1000);
  });
  it("página atualizada depois da última volta do relógio: vale a hora mais nova", () => {
    const skew = noteSkew(null, T, T);
    expect(serverNow(T - 40_000, T, skew)).toBe(T);
  });
});
