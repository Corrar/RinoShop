/** Métricas de visita não levam o código do pedido nem o "next" do login. */
import { describe, expect, it } from "vitest";
import { isPrivatePath, scrubUrl } from "@/lib/analytics-url";

describe("scrubUrl", () => {
  it("tira t e next da URL e mantém o resto", () => {
    expect(scrubUrl("https://vitraa.com.br/pedido/abc?t=segredo")).toBe("https://vitraa.com.br/pedido/abc");
    expect(scrubUrl("https://vitraa.com.br/entrar?next=%2Fpedido%2Fabc%3Ft%3Dsegredo")).toBe("https://vitraa.com.br/entrar");
    expect(scrubUrl("https://vitraa.com.br/pedido/abc/avaliar?t=s&nota=4")).toBe("https://vitraa.com.br/pedido/abc/avaliar?nota=4");
    expect(scrubUrl("https://vitraa.com.br/busca?q=bolo")).toBe("https://vitraa.com.br/busca?q=bolo");
  });

  it("o link de criar a senha (esqueci a senha e convite de loja nova) perde o segredo do caminho", () => {
    expect(scrubUrl("https://vitraa.com.br/redefinir-senha/abc123_-x")).toBe("https://vitraa.com.br/redefinir-senha/link");
    expect(scrubUrl("https://vitraa.com.br/esqueci-senha")).toBe("https://vitraa.com.br/esqueci-senha");
  });

  it("o convite da equipe perde o segredo do caminho", () => {
    expect(scrubUrl("https://vitraa.com.br/equipe/entrar/abc123_-x")).toBe("https://vitraa.com.br/equipe/entrar/convite");
    expect(scrubUrl("https://vitraa.com.br/equipe/loja")).toBe("https://vitraa.com.br/equipe/loja");
  });

  it("o código do QR code de avaliação da loja também sai", () => {
    expect(scrubUrl("https://vitraa.com.br/loja/x/avaliar?c=ab23cd45ef&mudar=1")).toBe("https://vitraa.com.br/loja/x/avaliar?mudar=1");
    expect(scrubUrl("https://vitraa.com.br/a/ab23cd45ef")).toBe("https://vitraa.com.br/a/codigo");
    expect(scrubUrl("https://vitraa.com.br/ajuda")).toBe("https://vitraa.com.br/ajuda");
  });

  it("o código do pedido e o da ficha saem do endereço do painel", () => {
    expect(scrubUrl("https://vitraa.com.br/painel/pedidos?pedido=abc&aba=1")).toBe("https://vitraa.com.br/painel/pedidos?aba=1");
    expect(scrubUrl("https://vitraa.com.br/painel/agenda?novo=1&paciente=abc")).toBe("https://vitraa.com.br/painel/agenda?novo=1");
  });

  it("área de pacientes e de clientes, relatório e ficha não são medidos", () => {
    for (const p of ["/painel/pacientes", "/painel/pacientes/abc/plano", "/painel/clientes", "/painel/clientes/abc", "/relatorio/abc", "/ficha/abc"]) expect(isPrivatePath(p), p).toBe(true);
    for (const p of ["/painel", "/painel/pacientes-novos", "/painel/clientes-novos", "/painel/pedidos/relatorio", "/loja/ficha"]) expect(isPrivatePath(p), p).toBe(false);
  });

  it("URL estranha passa sem quebrar", () => {
    expect(scrubUrl("não é url")).toBe("não é url");
  });
});
