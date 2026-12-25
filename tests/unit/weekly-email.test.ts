/** Link "Não quero mais receber" do lembrete semanal: assinado, por loja, e não serve para outra coisa. */
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validWeeklyEmailToken, weeklyEmailToken, weeklyEmailUrl } from "@/lib/weekly-email";

const SECRET = "x".repeat(40);
beforeEach(() => void vi.stubEnv("AUTH_SECRET", SECRET));
afterEach(() => void vi.unstubAllEnvs());

describe("código do link do e-mail semanal", () => {
  it("vale só para a loja dele", () => {
    const t = weeklyEmailToken("loja1");
    expect(validWeeklyEmailToken("loja1", t)).toBe(true);
    expect(validWeeklyEmailToken("loja2", t)).toBe(false);
  });
  it("recusa código adulterado, vazio, com outro tamanho ou de outro tipo", () => {
    const t = weeklyEmailToken("loja1");
    for (const bad of [`${t.slice(0, -1)}${t.endsWith("A") ? "B" : "A"}`, "", `${t}a`, "ção", undefined, null, ["a"]]) expect(validWeeklyEmailToken("loja1", bad)).toBe(false);
    expect(validWeeklyEmailToken("", weeklyEmailToken(""))).toBe(false);
  });
  it("não é o HMAC puro do id: outro uso do mesmo segredo não gera este código", () => {
    expect(weeklyEmailToken("loja1")).not.toBe(createHmac("sha256", SECRET).update("loja1").digest("base64url"));
  });
  it("trocar o segredo invalida; sem segredo, nada vale", () => {
    const t = weeklyEmailToken("loja1");
    vi.stubEnv("AUTH_SECRET", "y".repeat(40));
    expect(validWeeklyEmailToken("loja1", t)).toBe(false);
    vi.stubEnv("AUTH_SECRET", "");
    expect(validWeeklyEmailToken("loja1", weeklyEmailToken("loja1"))).toBe(false);
  });
  it("monta o endereço absoluto", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
    expect(weeklyEmailUrl("loja1")).toBe(`https://vitraa.com.br/email/lembrete-semanal?loja=loja1&t=${weeklyEmailToken("loja1")}`);
  });
});
