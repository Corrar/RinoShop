/** Primeira entrada com Google/Apple numa conta que tinha senha: a pessoa fica sabendo na tela, no e-mail e no erro de login. */
import { describe, expect, it } from "vitest";
import { wrongPasswordText } from "@/app/(auth)/reason";
import { PASSWORD_OFF_COOKIE, takePasswordOff } from "@/lib/password-off";
import { passwordOffEmail } from "@/lib/password-off-email";

describe("aviso na tela", () => {
  const page = (cookie: string) => ({ cookie });
  it("aparece uma vez, com o nome do provedor, e apaga o cookie", () => {
    const doc = page(`outro=1; ${PASSWORD_OFF_COOKIE}=google; mais=2`);
    expect(takePasswordOff(doc)).toBe("Agora você entra com o Google. A senha antiga foi desligada e os outros aparelhos saíram da conta.");
    expect(doc.cookie).toBe(`${PASSWORD_OFF_COOKIE}=; path=/; max-age=0`);
    expect(takePasswordOff(page(`${PASSWORD_OFF_COOKIE}=apple`))).toMatch(/^Agora você entra com a Apple\./);
  });
  it("sem o cookie, ou com valor estranho, não diz nada", () => {
    for (const c of ["", "outro=google", `x${PASSWORD_OFF_COOKIE}=google`, `${PASSWORD_OFF_COOKIE}=constructor`]) expect(takePasswordOff(page(c)), c).toBeNull();
  });
});

describe("e-mail", () => {
  const mail = passwordOffEmail({ name: "Ana Souza", provider: "google", platformName: "Vitraa", support: "ajuda@vitraa.com.br", base: "https://vitraa.com.br" });
  it("conta o que mudou, o que fazer nos outros aparelhos e como criar uma senha", () => {
    expect(mail.subject).toBe("Sua senha antiga foi desligada · Vitraa");
    for (const t of ["Oi, Ana!", "com o Google", "senha antiga", "outros aparelhos", "Criar uma senha", "https://vitraa.com.br/esqueci-senha"]) expect(mail.text, t).toContain(t);
  });
});

describe("senha errada na tela de entrar", () => {
  it("com Google ou Apple ligados, aponta o caminho para todo mundo (não revela quem tem conta)", () => {
    expect(wrongPasswordText(["google"])).toBe("E-mail ou senha incorretos. Se você já entrou com o Google, use o mesmo botão ou crie uma senha em “Esqueci minha senha”.");
    expect(wrongPasswordText(["apple", "google"])).toContain("Se você já entrou com Google ou Apple,");
  });
  it("sem eles, o texto de antes", () => {
    expect(wrongPasswordText([])).toBe("E-mail ou senha incorretos.");
  });
});
