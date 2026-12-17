import { describe, expect, it } from "vitest";
import { weakPassword } from "@/lib/password-strength";

describe("weakPassword", () => {
  it.each(["12345678", "87654321", "abcdefgh", "11111111", "12121212", "senha123", "Password", "qwerty123", "123456789"])(
    "recusa %s",
    (pw) => expect(weakPassword(pw)).toMatch(/fácil de adivinhar/),
  );
  it.each(["casa-azul-27", "Rino2026!", "pao de queijo", "minhaloja2024", "abc12def"])("aceita %s", (pw) =>
    expect(weakPassword(pw)).toBeNull(),
  );
});
