/** Textos da sacola que dependem de quem pede e de onde a loja fica. */
import { describe, expect, it } from "vitest";
import { deliveryCityNote, keptDataText, payHint, sentCity } from "@/components/site/cart/checkout-texts";

describe("keptDataText: o que fica guardado", () => {
  const device = "Guardamos esses dados só neste aparelho para o próximo pedido.";

  it("sem conta, ou com conta retirando na loja: só neste aparelho", () => {
    expect(keptDataText(false, "DELIVERY")).toBe(device);
    expect(keptDataText(false, "PICKUP")).toBe(device);
    expect(keptDataText(true, "PICKUP")).toBe(device);
    expect(keptDataText(true, null)).toBe(device);
  });

  it("com conta, o endereço da entrega vai para a conta: o texto diz", () => {
    const t = keptDataText(true, "DELIVERY");
    expect(t).not.toContain("só neste aparelho");
    expect(t).toContain("o endereço fica guardado na sua conta");
    expect(t).toContain("Você apaga quando quiser no Perfil");
  });
});

describe("deliveryCityNote: em que cidade a loja entrega", () => {
  const piacatu = { name: "Piacatu", uf: "SP" };

  it("a cidade que a pessoa está vendo: só informa", () => {
    expect(deliveryCityNote({ city: "Piacatu", state: "SP", kind: "food" }, piacatu)).toEqual({ text: "Entrega em Piacatu, SP", warn: false });
  });

  it("acento, maiúscula e espaço não fazem outra cidade", () => {
    const parapua = { name: "Parapuã", uf: "SP" };
    for (const city of ["Parapuã", "Parapua", "PARAPUÃ", " parapuã "])
      expect(deliveryCityNote({ city, state: "sp", kind: "retail" }, parapua).warn, city).toBe(false);
  });

  it("outra cidade: avisa que o endereço guardado pode não ser de lá", () => {
    const n = deliveryCityNote({ city: "Rinópolis", state: "SP", kind: "food" }, piacatu);
    expect(n).toEqual({ text: "Esta loja entrega em Rinópolis. Confira se o endereço é de lá.", warn: true });
    // mesmo nome em outro estado é outra cidade
    expect(deliveryCityNote({ city: "Piacatu", state: "MS", kind: "food" }, piacatu).warn).toBe(true);
  });

  it("serviço em casa não fala em entrega", () => {
    expect(deliveryCityNote({ city: "Piacatu", state: "SP", kind: "service" }, piacatu).text).toBe("Atendimento em Piacatu, SP");
    expect(deliveryCityNote({ city: "Rinópolis", state: "SP", kind: "service" }, piacatu).text).toBe("Esta loja atende em Rinópolis. Confira se o endereço é de lá.");
  });

  const rinopolis = { name: "Rinópolis", uf: "SP" };

  it("o endereço guardado é de outra cidade, mesmo com a vitrine na cidade da loja: avisa de onde ele é", () => {
    expect(deliveryCityNote({ city: "Piacatu", state: "SP", kind: "food" }, piacatu, rinopolis)).toEqual({
      text: "Esta loja entrega em Piacatu, e o endereço abaixo é de Rinópolis. Troque a rua se a entrega for em Piacatu.",
      warn: true,
    });
    expect(deliveryCityNote({ city: "Piacatu", state: "SP", kind: "service" }, piacatu, rinopolis).text).toBe(
      "Esta loja atende em Piacatu, e o endereço abaixo é de Rinópolis. Troque a rua se o atendimento for em Piacatu.",
    );
  });

  it("o endereço já é da cidade da loja: não pede para conferir de novo, seja qual for a vitrine", () => {
    expect(deliveryCityNote({ city: "Rinópolis", state: "SP", kind: "food" }, piacatu, rinopolis)).toEqual({ text: "Entrega em Rinópolis, SP", warn: false });
  });
});

describe("sentCity: a cidade que a loja lê no WhatsApp", () => {
  const store = { city: "Piacatu", state: "SP" };
  const piacatu = { name: "Piacatu", uf: "SP" };
  const rinopolis = { name: "Rinópolis", uf: "SP" };

  it("a do endereço, quando se sabe: a loja vê na hora que não é a dela", () => {
    expect(sentCity(store, piacatu, rinopolis)).toBe("Rinópolis, SP");
    expect(sentCity(store, rinopolis, piacatu)).toBe("Piacatu, SP");
  });
  it("sem saber de onde é, vale a da loja só se a pessoa está vendo essa cidade; senão não afirma nada", () => {
    expect(sentCity(store, piacatu, null)).toBe("Piacatu, SP");
    expect(sentCity(store, rinopolis, null)).toBe("");
  });
});

describe("payHint: quando se paga", () => {
  it("Pix pelo app não promete pagar na entrega nem no atendimento", () => {
    for (const kind of ["food", "service"] as const) expect(payHint({ kind, pixEnabled: true }, "PIX")).toBe("Pago direto para a loja, pelo app.");
  });
  it("nas outras formas, sem escolha, ou com Pix fora do app: como antes", () => {
    for (const [pixEnabled, payment] of [[true, "CASH"], [true, "CARD"], [true, null], [false, "PIX"]] as const) {
      expect(payHint({ kind: "food", pixEnabled }, payment)).toBe("Pago direto para a loja, na entrega ou retirada.");
      expect(payHint({ kind: "service", pixEnabled }, payment)).toBe("Pago direto para a loja, no atendimento.");
    }
  });
});
