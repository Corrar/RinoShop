import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email-template";

const base = {
  title: "Trocar sua senha",
  intro: "Oi, Ana! Recebemos um pedido.",
  button: "Criar nova senha",
  url: "https://vitraa.com.br/redefinir?t=abc&x=1",
  outro: "O link vale por 2 horas.",
};

describe("renderEmail", () => {
  it("monta o HTML com avatar, logo, botão e link de reserva", () => {
    const { html } = renderEmail({ ...base, eyebrow: "Sua conta", support: "suporte@vitraa.com.br" });
    expect(html).toContain("/brand/email-avatar.png");
    expect(html).toContain("/brand/vitraa-logo-vermelho.png");
    expect(html).toContain('href="https://vitraa.com.br/redefinir?t=abc&#38;x=1"');
    expect(html).toContain("Sua conta");
    expect(html).toContain("mailto:suporte@vitraa.com.br");
    expect(html).toContain('lang="pt-BR"');
  });

  it("escapa o que vem do usuário", () => {
    const { html } = renderEmail({ ...base, title: 'Loja <b>"X"</b>', intro: "Oi, <script>alert(1)</script>" });
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&#60;script&#62;");
  });

  it("sem suporte, não mostra a linha de dúvidas", () => {
    const { html, text } = renderEmail(base);
    expect(html).not.toContain("mailto:");
    expect(text).not.toContain("Dúvidas?");
  });

  it("gera a versão em texto com o link inteiro", () => {
    const { text } = renderEmail({ ...base, support: "suporte@vitraa.com.br" });
    expect(text).toContain("Criar nova senha: https://vitraa.com.br/redefinir?t=abc&x=1");
    expect(text).toContain("suporte@vitraa.com.br");
  });

  it("lista opcional: itens no HTML (escapados, com link quando houver) e no texto", () => {
    const { html, text } = renderEmail({
      ...base,
      list: { title: "O que falta", items: [{ text: "Envie o logo", url: "https://vitraa.com.br/painel/loja?a=1&b=2" }, { text: "2× <b>Pastel</b>" }] },
    });
    expect(html).toContain("O que falta");
    expect(html).toContain('href="https://vitraa.com.br/painel/loja?a=1&#38;b=2"');
    expect(html).toContain("2× &#60;b&#62;Pastel&#60;/b&#62;");
    expect(html).not.toContain("<b>");
    expect(text).toContain("O que falta\n- Envie o logo: https://vitraa.com.br/painel/loja?a=1&b=2\n- 2× <b>Pastel</b>");
    expect(renderEmail(base).html).not.toContain("<ul");
  });

  it("link de rodapé opcional (não receber mais), nas duas versões", () => {
    const { html, text } = renderEmail({ ...base, footerLink: { text: "Não quero mais receber este e-mail", url: "https://vitraa.com.br/email/x?loja=a&t=b" } });
    expect(html).toContain('href="https://vitraa.com.br/email/x?loja=a&#38;t=b"');
    expect(html).toContain(">Não quero mais receber este e-mail</a>");
    expect(text).toContain("Não quero mais receber este e-mail: https://vitraa.com.br/email/x?loja=a&t=b");
  });
});
