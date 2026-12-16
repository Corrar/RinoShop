import { describe, expect, it } from "vitest";
import { loginLimits, type LoginLimit } from "@/lib/login-limits";

/** Contadores de janela fixa, como o rateLimit do banco, com relógio de mentira */
function limiter() {
  const w = new Map<string, { count: number; resetAt: number }>();
  return (rules: LoginLimit[], now: number) => {
    let ok = true;
    for (const r of rules) {
      let c = w.get(r.key);
      if (!c || c.resetAt <= now) c = { count: 0, resetAt: now + r.windowSec * 1000 };
      c.count++;
      w.set(r.key, c);
      if (c.count > r.limit) ok = false;
    }
    return ok;
  };
}

const EMAIL = "dono@loja.com";
const MIN = 60_000;

describe("limites do login por senha", () => {
  it("quem erra a senha do mesmo lugar é travado depois de 8 tentativas", () => {
    const hit = limiter();
    const r = Array.from({ length: 9 }, () => hit(loginLimits(EMAIL, "1.1.1.1"), 0));
    expect(r.slice(0, 8).every(Boolean)).toBe(true);
    expect(r[8]).toBe(false);
  });

  it("errar de propósito de 8 IPs não tranca o dono da conta por 15 minutos", () => {
    const hit = limiter();
    // atacante: 8 senhas erradas de cada um de 8 IPs (o máximo sem estourar o limite por IP)
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) hit(loginLimits(EMAIL, `6.6.6.${i}`), 0);
    // o dono, de casa, alguns minutos depois
    expect(hit(loginLimits(EMAIL, "200.1.1.1"), 6 * MIN)).toBe(true);
  });

  it("ataque distribuído contínuo ainda tem teto por conta", () => {
    const hit = limiter();
    const ips = Array.from({ length: 50 }, (_, i) => `7.7.${i}.1`);
    let passed = 0;
    for (const ip of ips) for (let j = 0; j < 8; j++) if (hit(loginLimits(EMAIL, ip), 0)) passed++;
    expect(passed).toBeLessThan(ips.length * 8);
    expect(passed).toBeLessThanOrEqual(Math.max(...loginLimits(EMAIL, "x").map((r) => r.limit)));
  });
});
