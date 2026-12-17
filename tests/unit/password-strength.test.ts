import { describe, expect, it } from "vitest";
import { newPasswordSchema, weakPassword } from "@/lib/password-strength";

describe("weakPassword", () => {
  it.each(["12345678", "87654321", "abcdefgh", "11111111", "12121212", "senha123", "Password", "qwerty123", "123456789"])(
    "recusa %s",
    (pw) => expect(weakPassword(pw)).toMatch(/fácil de adivinhar/),
  );
  it.each(["casa-azul-27", "Rino2026!", "pao de queijo", "minhaloja2024", "abc12def"])("aceita %s", (pw) =>
    expect(weakPassword(pw)).toBeNull(),
  );
});

describe("newPasswordSchema (cadastro de cliente e de lojista, troca e redefinição)", () => {
  it("recusa senha fácil, curta ou longa demais", () => {
    expect(newPasswordSchema.safeParse("12345678").success).toBe(false);
    expect(newPasswordSchema.safeParse("abc").success).toBe(false);
    expect(newPasswordSchema.safeParse("x".repeat(73)).success).toBe(false);
  });
  it("aceita senha razoável", () => {
    expect(newPasswordSchema.safeParse("casa-azul-27").success).toBe(true);
  });
});
