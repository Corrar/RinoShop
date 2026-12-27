import { afterEach, describe, expect, it, vi } from "vitest";
import { markExpiry, markHashes } from "@/lib/erased-marks";

vi.mock("@/lib/db", () => ({ db: {} }));

afterEach(() => vi.unstubAllEnvs());

const one = (...a: Parameters<typeof markHashes>) => markHashes(...a)[0];

describe("marca de conta apagada", () => {
  it("guarda um código, nunca o dado", () => {
    vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
    const all = markHashes("CUSTOMER", "loja-1", { phones: ["18990001234"], emails: ["ana@exemplo.com"], documents: ["52998224725"] });
    expect(all).toHaveLength(3);
    for (const h of all) expect(h).toMatch(/^[\w-]{43}$/);
    expect(all.join()).not.toMatch(/90001234|ana|52998224725/);
  });

  it("o mesmo WhatsApp e o mesmo e-mail escritos de outro jeito dão o mesmo código", () => {
    vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
    const phone = one("CUSTOMER", "loja-1", { phones: ["18990001234"] });
    for (const p of ["(18) 99000-1234", "+55 18 99000-1234", "018 99000-1234", "1890001234"]) expect(one("CUSTOMER", "loja-1", { phones: [p] })).toBe(phone);
    expect(one("CUSTOMER", "loja-1", { phones: ["18990001235"] })).not.toBe(phone);
    expect(one("CUSTOMER", "loja-1", { emails: [" Ana@Exemplo.com "] })).toBe(one("CUSTOMER", "loja-1", { emails: ["ana@exemplo.com"] }));
    expect(markHashes("BANNED", "", { documents: ["529.982.247-25", "52998224725"] })).toHaveLength(1);
  });

  it("telefone fixo não é confundido com o celular que tem os mesmos números depois do 9", () => {
    vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
    for (const [mobile, landline] of [["11941234567", "1141234567"], ["18925551234", "1825551234"]])
      expect(one("CUSTOMER", "loja-1", { phones: [mobile] })).not.toBe(one("CUSTOMER", "loja-1", { phones: [landline] }));
  });

  it("motivo, alvo, tipo do dado e segredo mudam o código: as marcas não se ligam", () => {
    vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
    const who = { phones: ["18990001234"] };
    const codes = [one("CUSTOMER", "loja-1", who), one("CUSTOMER", "loja-2", who), one("COUPON", "loja-1", who), one("BANNED", "", who), one("BANNED", "", { documents: ["18990001234"] })];
    vi.stubEnv("AUTH_SECRET", "outro-segredo-do-teste");
    codes.push(one("CUSTOMER", "loja-1", who));
    expect(new Set(codes).size).toBe(6);
  });

  it("dado vazio ou incompleto não vira marca; sem segredo não calcula", () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(markHashes("CUSTOMER", "loja-1", { phones: [null, "", "9999"], emails: [undefined, " "], documents: ["123"] })).toEqual([]);
    expect(() => markHashes("CUSTOMER", "loja-1", { phones: ["18990001234"] })).toThrow("AUTH_SECRET");
  });

  it("some 12 meses depois, sem guardar a hora", () => {
    expect(markExpiry(new Date("2026-12-27T15:42:10Z")).toISOString()).toBe("2027-12-28T00:00:00.000Z");
  });
});
