import { describe, expect, it } from "vitest";
import { ipFromHeaders, memoryRateLimit } from "@/lib/rate-limit";

describe("memoryRateLimit", () => {
  it("libera até o limite e depois recusa, com tempo de espera", () => {
    const key = `t:${Math.random()}`;
    const r = Array.from({ length: 4 }, () => memoryRateLimit(key, 3, 60));
    expect(r.map((x) => x.ok)).toEqual([true, true, true, false]);
    expect(r[3].retryAfterSec).toBeGreaterThan(0);
    expect(memoryRateLimit(`outra:${Math.random()}`, 3, 60).ok).toBe(true);
  });
});

describe("ipFromHeaders", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it("prefere o cabeçalho da borda e ignora x-forwarded-for forjado em produção", () => {
    expect(ipFromHeaders(h({ "x-vercel-forwarded-for": "200.1.1.1", "x-forwarded-for": "6.6.6.6, 200.1.1.1" }), false, true)).toBe("200.1.1.1");
    expect(ipFromHeaders(h({ "cf-connecting-ip": "177.2.2.2", "x-forwarded-for": "6.6.6.6" }), false, false)).toBe("177.2.2.2");
    // o cabeçalho da outra plataforma é texto livre do cliente: não vale
    expect(ipFromHeaders(h({ "x-vercel-forwarded-for": "9.9.9.9", "cf-connecting-ip": "177.2.2.2" }), false, false)).toBe("177.2.2.2");
    expect(ipFromHeaders(h({ "cf-connecting-ip": "9.9.9.9", "x-vercel-forwarded-for": "200.1.1.1" }), false, true)).toBe("200.1.1.1");
    // sem cabeçalho confiável: usa o último salto, não o primeiro (que o cliente escreve)
    expect(ipFromHeaders(h({ "x-forwarded-for": "6.6.6.6, 10.0.0.9" }), false)).toBe("10.0.0.9");
    expect(ipFromHeaders(h({ "x-forwarded-for": "6.6.6.6, 10.0.0.9" }), true)).toBe("6.6.6.6");
    expect(ipFromHeaders(h({}), false)).toBe("local");
  });
});
