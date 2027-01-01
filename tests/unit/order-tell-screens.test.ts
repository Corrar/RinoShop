/** No cartão e no pedido aberto: a loja vê se o cliente recebe sozinho, e só avisa pelo WhatsApp quem não recebe. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }));
vi.stubGlobal("document", { body: {} });
const { OrderDialog } = await import("@/components/painel/order-dialog");
const { OrderCard } = await import("@/components/painel/order-board");

const order = (over: object = {}) =>
  ({
    id: "o1", number: 7, status: "READY", items: [{ productId: "b", name: "Lasanha", qty: 1, unitPrice: 4000, note: "", options: [] }], itemCount: 1, subtotal: 4000, discount: 0, deliveryCharged: null, total: 4000, mode: "PICKUP",
    couponCode: null, loyaltyDiscount: 0, customerName: "Ana Souza", customerPhone: "18999990000", address: "", reference: "", payment: "PIX", changeFor: null, etaMinutes: null, leadTimeDays: null, preferredSlot: null, slotMinutes: null,
    professionalName: null, courierId: null, courier: null, cancelledBy: null, cancelReason: null, tz: "America/Sao_Paulo", off: null, pix: null, gift: null, hasAccount: false, reach: null, trackPath: "/pedido/o1?t=abc",
    createdAt: "2026-12-20T12:00:00.000Z", acceptedAt: "2026-12-20T12:00:00.000Z", readyAt: null, completedAt: null, cancelledAt: null, ...over,
  }) as unknown as BoardOrder;
const now = Date.parse("2026-12-20T13:00:00Z");
const dialog = (o: BoardOrder) =>
  renderToStaticMarkup(createElement(OrderDialog, { o, now, onClose() {}, onAdvance: async () => true, onCancel: async () => true, onPixPaid: async () => true, slug: "loja", storeName: "Doceria", storeCity: "Cidade", printHref: "/x" }));
const card = (o: BoardOrder) =>
  renderToStaticMarkup(createElement(OrderCard, { o, now, storeName: "Doceria", saving: false, onOpen() {}, onCancel() {}, onFail: async () => {}, onAdvance: async () => true }));
const TELL = "Avisar pelo WhatsApp";

describe("sinal de aviso", () => {
  it.each([["device", "Cliente recebe os avisos"], ["whatsapp", "Cliente recebe os avisos"], ["email", "Cliente avisado por e-mail"], [null, "Cliente sem avisos"]])("%s", (reach, text) => {
    for (const status of ["NEW", "ACCEPTED", "READY"]) {
      // no cartão, sino cortado em todo pedido parecia aviso desligado da loja: lá, só o botão na hora de avisar
      expect(card(order({ status, reach }))).not.toContain(text);
      expect(dialog(order({ status, reach }))).toContain(`${text}<`);
    }
  });
  it("pedido encerrado não mostra", () => {
    for (const status of ["COMPLETED", "CANCELLED"]) expect(dialog(order({ status }))).not.toContain("sem avisos");
  });
});

describe("Avisar pelo WhatsApp", () => {
  it("no Pronto de quem não recebe, no cartão e no pedido, com a mensagem pronta", () => {
    for (const html of [card(order()), dialog(order())]) {
      const href = /<a href="(https:\/\/wa\.me\/5518999990000\?text=[^"]*)"[^>]*>(?:(?!<\/a>).)*Avisar pelo WhatsApp/.exec(html)?.[1];
      expect(decodeURIComponent(href!.split("text=")[1])).toMatch(/^Olá, Ana! Aqui é Doceria\. Seu pedido #0007 está pronto\. Já pode retirar\.\n\nAcompanhe e ligue os avisos: .+\/pedido\/o1\?t=abc$/);
    }
    // um botão só: no pedido ele toma o lugar do WhatsApp comum
    expect(dialog(order()).match(/wa\.me/g)).toHaveLength(1);
  });
  it("quem recebe sozinho, quem não deixou telefone e quem ainda não está pronto não têm o botão", () => {
    for (const over of [{ reach: "device" }, { reach: "whatsapp" }, { reach: "email" }, { customerPhone: "" }, { status: "NEW" }, { status: "ACCEPTED" }])
      for (const html of [card(order(over)), dialog(order(over))]) expect(html).not.toContain(TELL);
  });
  it("entrega que não deu certo: 'saiu para entrega' já não é a notícia", () => {
    const fail = (state: string) => order({ mode: "DELIVERY", address: "Rua Um, 10", courier: { name: "Rui" }, courierId: "c1", fail: { state, reason: "NO_ANSWER", tries: 1, note: "" } });
    for (const state of ["WAITING", "RETURN"]) for (const html of [card(fail(state)), dialog(fail(state))]) expect(html).not.toContain(TELL);
    // quem entrega já está na porta, sem o código
    const door = order({ mode: "DELIVERY", address: "Rua Um, 10", courier: { name: "Rui" }, courierId: "c1", handoff: { waiting: true, asked: "NO_CODE", leftWith: null, via: null } });
    for (const html of [card(door), dialog(door)]) expect(html).not.toContain(TELL);
  });
});
