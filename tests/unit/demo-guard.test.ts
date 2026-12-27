import { describe, expect, it } from "vitest";
import { demoRefusal, guardDemo } from "../../scripts/demo-guard";

const LOCAL = "postgresql://alguem:segredo@localhost:5432/vitraa_moto_demo";
const NEON = "postgresql://alguem:segredo@ep-frio-123.sa-east-1.aws.neon.tech/vitraa_moto_demo?sslmode=require";
const env = (more: Record<string, string | undefined> = {}) => ({ DATABASE_URL: LOCAL, DIRECT_URL: LOCAL, ...more });

describe("demonstração só no computador de quem desenvolve", () => {
  it("aceita localhost e 127.0.0.1 com banco vitraa_moto_…", () => {
    expect(demoRefusal(env())).toBeNull();
    expect(demoRefusal(env({ DATABASE_URL: LOCAL.replace("localhost", "127.0.0.1") }))).toBeNull();
    expect(() => guardDemo(env())).not.toThrow();
    // um banco para cada cópia do app
    for (const copy of ["e1", "e2", "e3", "e4"]) {
      const url = LOCAL.replace("vitraa_moto_demo", `vitraa_moto_${copy}`);
      expect(demoRefusal(env({ DATABASE_URL: url, DIRECT_URL: url })), copy).toBeNull();
    }
  });

  it.each([
    ["endereço do Neon", { DATABASE_URL: NEON }],
    ["Neon só no DIRECT_URL", { DIRECT_URL: NEON }],
    ["sem DIRECT_URL", { DIRECT_URL: undefined }],
    ["DIRECT_URL vazio", { DIRECT_URL: "" }],
    ["sem DATABASE_URL", { DATABASE_URL: undefined }],
    ["outro nome de banco", { DATABASE_URL: LOCAL.replace("vitraa_moto_demo", "rinoshop") }],
    ["outro nome no DIRECT_URL", { DIRECT_URL: LOCAL.replace("vitraa_moto_demo", "neondb") }],
    ["só o começo do nome", { DATABASE_URL: LOCAL.replace("vitraa_moto_demo", "vitraa_moto_") }],
    ["nome parecido com localhost", { DATABASE_URL: LOCAL.replace("localhost", "localhost.exemplo.com") }],
    ["localhost antes do @", { DATABASE_URL: "postgresql://localhost:1@banco.exemplo.com/vitraa_moto_demo" }],
    ["outro endereço no parâmetro host", { DATABASE_URL: `${LOCAL}?host=banco.exemplo.com` }],
    ["outro endereço no parâmetro hostaddr", { DIRECT_URL: `${LOCAL}?hostaddr=10.0.0.1` }],
    ["dois endereços", { DATABASE_URL: "postgresql://a:b@localhost:5432,banco.exemplo.com:5432/vitraa_moto_demo" }],
    ["os dois não apontam para o mesmo banco", { DIRECT_URL: LOCAL.replace("vitraa_moto_demo", "vitraa_moto_a") }],
    ["não é Postgres", { DATABASE_URL: "http://localhost/vitraa_moto_demo" }],
    ["texto que não é endereço", { DATABASE_URL: "localhost" }],
    ["na Vercel", { VERCEL: "1" }],
    ["VERCEL_ENV de produção", { VERCEL_ENV: "production" }],
    ["VERCEL_ENV vazio também conta", { VERCEL_ENV: "" }],
  ])("recusa: %s", (_nome, more) => {
    expect(demoRefusal(env(more))).toEqual(expect.any(String));
    expect(() => guardDemo(env(more))).toThrow(/^Parado: /);
  });

  it("a recusa não mostra usuário, senha nem endereço", () => {
    for (const more of [{ DATABASE_URL: NEON }, { DIRECT_URL: NEON }]) expect(demoRefusal(env(more))).not.toMatch(/segredo|alguem|neon/);
  });
});
