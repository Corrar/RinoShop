/** Nome digitado no cadastro dentro de um e-mail do Vitraa: só o primeiro nome, e só se parecer nome. */
import { describe, expect, it } from "vitest";
import { firstName, helloName } from "@/lib/first-name";
import { passwordOffEmail } from "@/lib/password-off-email";

describe("primeiro nome", () => {
  it("nome de gente", () => {
    expect(["Ana Souza", " João", "D'Ávila Lima", "Anne-Marie", "José"].map(firstName)).toEqual(["Ana", "João", "D'Ávila", "Anne-Marie", "José"]);
    expect(helloName("Ana Souza")).toBe("Oi, Ana!");
  });
  it("texto que não é nome fica fora do e-mail", () => {
    for (const n of ["https://x.y/z", "www.x.y", "a@b.c", "x.y/z agora", "", "A".repeat(21), "123"]) expect([n, helloName(n)]).toEqual([n, "Oi!"]);
    // espaço que não é o comum também separa
    for (const sp of ["\u00a0", "\u2003", "\u200b", "\t", "\n"]) expect(helloName(`Ana${sp}abra${sp}x.y/z`)).toBe("Oi, Ana!");
  });
  it("o e-mail de senha desligada não leva o endereço", () => {
    const m = passwordOffEmail({ name: "Conta\u00a0x.y/z", provider: "google", platformName: "Vitraa", support: "s@v.app", base: "https://v.app" });
    expect(m.html + m.text).not.toContain("x.y/z");
  });
});
