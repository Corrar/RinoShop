/** Linha "Falta: …" acima do botão de enviar: vem da mesma validação do envio. */
import { describe, expect, it } from "vitest";
import { CHECKOUT_FIELDS, checkoutDataTag, checkoutGapText, timeSlotGap, validateCheckout } from "@/lib/cart";

const err = (...k: string[]) => Object.fromEntries(k.map((x) => [x, "erro"]));

describe("checkoutGapText", () => {
  it("nada faltando: não há linha", () => {
    expect(checkoutGapText({})).toBeNull();
    // sacola vazia tem a tela dela
    expect(checkoutGapText(err("items"))).toBeNull();
  });

  it("junta nome e WhatsApp numa frase só", () => {
    expect(checkoutGapText(err("name", "phone"))).toBe("Falta: seu nome e WhatsApp");
    expect(checkoutGapText(err("name"))).toBe("Falta: seu nome");
    expect(checkoutGapText(err("phone"))).toBe("Falta: seu WhatsApp");
  });

  it("segue a ordem nome, WhatsApp, rua, bairro, recebimento, horário e pagamento", () => {
    expect(checkoutGapText(err("payment", "neighborhood", "address", "phone", "name"))).toBe("Falta: seu nome, WhatsApp, rua, bairro e forma de pagamento");
    expect(checkoutGapText(err("mode", "name", "slot"))).toBe("Falta: seu nome, como receber e horário");
    expect(checkoutGapText(err("mode"), {}, true)).toBe("Falta: local do atendimento");
  });

  it("campo preenchido e inválido pede para conferir, sem dizer que falta", () => {
    expect(checkoutGapText(err("phone"), { phone: true })).toBe("Confira: seu WhatsApp");
    expect(checkoutGapText(err("name", "phone"), { phone: true })).toBe("Falta: seu nome · Confira: seu WhatsApp");
    expect(checkoutGapText(err("neighborhood"), { neighborhood: true })).toBe("Confira: bairro");
    // o troco só dá erro com um valor digitado
    expect(checkoutGapText(err("changeFor"))).toBe("Confira: troco");
  });

  it("todo erro da validação (menos sacola vazia) aparece na linha e na ordem do foco", () => {
    const e = validateCheckout({ lines: [], modes: ["DELIVERY"], mode: "DELIVERY", name: "", phone: "", address: "", neighborhood: "", neighborhoods: ["Centro"], payment: null, changeFor: null, total: 0 });
    for (const k of Object.keys(e)) expect(CHECKOUT_FIELDS).toContain(k);
    for (const k of CHECKOUT_FIELDS) if (k !== "items") expect(checkoutGapText({ [k]: "erro" }), k).toBeTruthy();
  });
});

describe("checkoutDataTag (etiqueta de Seus dados)", () => {
  it("dados certos: sem etiqueta, mesmo com outra coisa faltando", () => {
    expect(checkoutDataTag({}, {})).toBeNull();
    expect(checkoutDataTag(err("payment", "mode", "slot"), {})).toBeNull();
  });
  it("na entrega, rua e bairro também contam", () => {
    const filled = { name: true, phone: true };
    expect(checkoutDataTag(err("address", "neighborhood"), filled)).toBe("Falta preencher");
    expect(checkoutDataTag(err("neighborhood"), { ...filled, address: true })).toBe("Falta preencher");
  });
  it("tudo preenchido e algo inválido: Confira, igual à linha do rodapé", () => {
    expect(checkoutDataTag(err("phone"), { name: true, phone: true })).toBe("Confira");
    expect(checkoutDataTag(err("neighborhood"), { neighborhood: true })).toBe("Confira");
    // um falta e outro está errado: ainda falta preencher
    expect(checkoutDataTag(err("name", "phone"), { phone: true })).toBe("Falta preencher");
  });
});

describe("timeSlotGap (horário marcado)", () => {
  const base = { noTime: true, full: false, tooLong: false, canSwitch: false };
  it("sem horário escolhido, falta; escolhido, não", () => {
    expect(timeSlotGap(base)).toBe(true);
    expect(timeSlotGap({ ...base, noTime: false, canSwitch: true })).toBe(false);
  });
  it("loja toda lotada ou atendimento longo demais: não há o que escolher", () => {
    expect(timeSlotGap({ ...base, full: true })).toBe(false);
    expect(timeSlotGap({ ...base, tooLong: true })).toBe(false);
    expect(timeSlotGap({ ...base, full: true, tooLong: true, canSwitch: true })).toBe(false);
  });
  it("só a profissional escolhida está lotada: ainda dá para trocar, então falta", () => {
    expect(timeSlotGap({ ...base, full: true, canSwitch: true })).toBe(true);
  });
});
