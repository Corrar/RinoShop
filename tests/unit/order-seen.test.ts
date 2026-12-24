import { describe, expect, it } from "vitest";
import { raiseSeen, seedSeen, seenNumber } from "@/components/painel/order-seen";

describe("maior número de pedido já visto", () => {
  it("a troca de pedidos não esconde o novo: vale o número, não a quantidade", () => {
    seedSeen("loja-a", 10);
    // aceitou o 9 e o 10 no quadro; chegou o 11
    expect(11 > seenNumber("loja-a")).toBe(true);
    raiseSeen("loja-a", [11]);
    // aceitou o 11 em outro aparelho: o mais novo volta a ser um antigo, e não toca
    expect(9 > seenNumber("loja-a")).toBe(false);
  });

  it("a semente do servidor não passa por cima do que o quadro mostrou", () => {
    raiseSeen("loja-b", [4, null, 6]);
    seedSeen("loja-b", 8);
    expect(seenNumber("loja-b")).toBe(6);
  });

  it("quadro vazio também conta como visto: o pedido que ele não mostrou toca na outra tela", () => {
    raiseSeen("loja-e", []);
    // o pedido 41 chegou antes de a tela Produtos abrir, e o servidor já mandou 41
    seedSeen("loja-e", 41);
    expect(41 > seenNumber("loja-e")).toBe(true);
  });

  it("nunca diminui e é de cada loja", () => {
    raiseSeen("loja-c", [30]);
    raiseSeen("loja-c", [2]);
    expect(seenNumber("loja-c")).toBe(30);
    seedSeen("loja-d", 1);
    expect(seenNumber("loja-d")).toBe(1);
  });
});
