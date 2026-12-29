/** Cliente muda a forma de pagamento na porta: o botão no cartão do entregador e a janela com as formas da loja. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Delivery } from "@/lib/staff";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/equipe/actions", () => ({ advanceDeliveryAction: null, askStoreAction: null }));
vi.mock("@/app/motoboy/offer-actions", () => ({ acceptDeliveryAction: null, refuseDeliveryAction: null }));
vi.mock("@/app/motoboy/pay-actions", () => ({ changeDoorPaymentAction: null }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
const { DeliveryCard } = await import("@/components/equipe/delivery-list");
const { PayWindow, changePreview, waysFor } = await import("@/components/equipe/door-pay");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
const plain = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/\u00a0/g, " ");
const d = (more: object = {}) =>
  ({ id: "p1", number: 12, status: "READY", customerName: "Ana", customerPhone: "18900000001", address: "Rua B, 2", neighborhood: "Centro", reference: "", payment: "CASH", changeFor: null, total: 7600, paid: false, openPrice: false, pays: ["PIX", "CARD", "CASH"], items: [], itemCount: 0, handoff: null, track: null, ask: null, ...more }) as unknown as Delivery;
const card = (more: object = {}) => plain(renderToStaticMarkup(createElement(DeliveryCard, { d: d(more), storeCity: "Rinópolis - SP", onChanged: async () => undefined })));
const pane = (more: object = {}, start?: "PIX" | "CARD" | "CASH") => renderToStaticMarkup(createElement(PayWindow, { d: d(more), start, onClose: () => undefined, onChanged: async () => undefined }));

describe("troca de pagamento na entrega", () => {
  const BUTTON = "Cliente vai pagar de outro jeito";
  it("o botão só aparece a caminho e quando dá para mudar", () => {
    expect(card()).toContain(BUTTON);
    for (const more of [{ status: "ACCEPTED" }, { pays: null }, { pays: [] }, { pays: undefined }, { payment: "PIX", pays: ["PIX"] }]) expect(card(more)).not.toContain(BUTTON);
  });

  it("o desconto só vale no Pix: em vez do botão, o cartão diz por quê, só a caminho", () => {
    const paysNote = "O desconto deste pedido só vale no Pix. Fale com a loja.";
    const pix = { payment: "PIX", pays: null, paysNote };
    expect(card(pix)).toContain(paysNote);
    expect(card(pix)).not.toContain(BUTTON);
    expect(card({ ...pix, status: "ACCEPTED" })).not.toContain(paysNote);
  });

  it("oferece só o que a loja aceita, sem a forma de agora; dinheiro continua, para mudar o troco", () => {
    expect(waysFor(d({ payment: "PIX" }))).toEqual(["CARD", "CASH"]);
    expect(waysFor(d({ payment: "PIX", pays: ["PIX", "CASH"] }))).toEqual(["CASH"]);
    expect(waysFor(d())).toEqual(["PIX", "CARD", "CASH"]);
    // com o total em aberto não há troco para acertar aqui: mandar de novo apagaria o que o cliente pediu
    expect(waysFor(d({ openPrice: true }))).toEqual(["PIX", "CARD"]);
    expect(plain(pane())).toContain("Dinheiro, com outro troco");
    expect(plain(pane({ payment: "PIX" }))).not.toContain("outro troco");
  });

  it("cada forma avisa o que importa, e nada diz que já foi pago", () => {
    expect(plain(pane({}, "PIX"))).toContain("A loja confirma se caiu.");
    expect(plain(pane({}, "CARD"))).toContain("Só se você estiver com a maquininha da loja.");
    const cash = pane({ payment: "PIX" }, "CASH");
    expect(plain(cash)).toContain("Troco para quanto?");
    expect(cash).toMatch(/inputMode="decimal"/i);
    for (const w of ["PIX", "CARD", "CASH"] as const) expect(plain(pane({}, w))).not.toMatch(/já está pago|foi pago/i);
    expect(plain(pane())).toContain("O valor não muda: R$ 76,00.");
  });

  it("diz quanto devolver ao cliente", () => {
    const back = changePreview("100", 7600);
    expect([back.cents, plain(back.text!)]).toEqual([10000, "Devolva R$ 24,00 ao cliente."]);
    expect(changePreview("", 7600)).toEqual({ cents: null, text: "Sem troco." });
    expect(changePreview("76", 7600)).toEqual({ cents: 7600, text: "Sem troco." });
    // valor que não serve: quem reclama é o botão, não enquanto a pessoa digita
    expect(changePreview("5", 7600)).toEqual({ cents: 500, text: null });
  });

  it("total ainda em aberto: não faz conta de troco", () => {
    const t = plain(pane({ openPrice: true, payment: "PIX" }, "CASH"));
    expect(t).not.toContain("Troco para quanto?");
    expect(t).not.toContain("O valor não muda");
    expect(t).toContain("Combine o valor e o troco com a loja.");
  });
});
