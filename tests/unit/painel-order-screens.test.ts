/** O pedido como a loja lê: troco, acréscimos, encomenda, peso e o HTML das listas de valores. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";
import { resolveOptions, type OptionGroup } from "@/lib/cart";
import { changePair, changeText } from "@/lib/change-for";
import type { ItemMeasure } from "@/lib/measure";
import { farFromAsked, optionPriceText, totalLabel } from "@/lib/weigh-view";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
// a janela abre por portal, que o servidor não desenha
vi.mock("react-dom", async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }));
vi.stubGlobal("document", { body: {} });
const { OrderDialog } = await import("@/components/painel/order-dialog");
const { OrderWeighDialog } = await import("@/components/painel/order-weigh-dialog");
const { OrderTicket } = await import("@/components/painel/order-ticket");
const { charge } = await import("@/components/equipe/delivery-list");

const kg: ItemMeasure = { unit: "kg", asked: 2000, amount: 2000, rate: 6000, weigh: true };
const cake = { productId: "b", name: "Bolo", qty: 1, unitPrice: 12000, priceType: "ABOUT", note: "", options: [{ id: "med_amount", group: "Peso", name: "2 kg", price: 0 }], measure: kg };
const quote = { productId: "q", name: "Decoração", qty: 1, unitPrice: 0, priceType: "QUOTE", note: "", options: [] };
const order = (over: object = {}) =>
  ({
    id: "o1", number: 7, status: "ACCEPTED", items: [cake], itemCount: 1, subtotal: 12000, discount: 0, deliveryCharged: null, total: 12000, mode: "PICKUP", couponCode: null, loyaltyDiscount: 0,
    customerName: "Cliente", customerPhone: "18999990000", address: "", reference: "", payment: "CASH", changeFor: null, etaMinutes: null, leadTimeDays: null, preferredSlot: null, slotMinutes: null,
    professionalName: null, courierId: null, courier: null, cancelledBy: null, cancelReason: null, tz: "America/Sao_Paulo", off: null, pix: null, gift: null, hasAccount: false, reach: true,
    createdAt: "2026-12-20T12:00:00.000Z", acceptedAt: "2026-12-20T12:00:00.000Z", readyAt: null, completedAt: null, cancelledAt: null, ...over,
  }) as unknown as BoardOrder;
const nb = (s: string) => s.replace(/\u00a0/g, " ").replace(/&nbsp;/g, " ");
const words = (html: string) => nb(html).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const dialog = (o: BoardOrder) =>
  renderToStaticMarkup(createElement(OrderDialog, { o, now: Date.parse("2026-12-20T13:00:00Z"), onClose() {}, onAdvance: async () => true, onCancel: async () => true, onPixPaid: async () => true, slug: "loja", storeName: "Loja", storeCity: "Cidade", printHref: "/x" }));
const weigh = (o: BoardOrder) => renderToStaticMarkup(createElement(OrderWeighDialog, { o, onClose() {}, onConfirm: async () => ({ ok: true as const }) }));
const ticket = (o: BoardOrder) => renderToStaticMarkup(createElement(OrderTicket, { o, slug: "loja", at: "2026-12-20T13:00:00.000Z", storeName: "Loja", service: false }));

describe("botão do Google Agenda", () => {
  const link = (over: object) => decodeURIComponent(dialog(order({ preferredSlot: "2026-12-21|09:00", slotMinutes: 60, items: [{ productId: "c", name: "Consulta", qty: 1, unitPrice: 9000, note: "tenho diabetes", options: [], answers: [{ q: "Remédio?", a: "insulina" }] }], ...over })).match(/https:\/\/calendar\.google\.com[^"]+/)![0]);
  it("loja de saúde: sem respostas, observação nem WhatsApp do cliente; nas outras, como sempre", () => {
    expect(link({ discreet: true })).not.toMatch(/diabetes|insulina|WhatsApp/);
    for (const part of ["diabetes", "insulina", "WhatsApp"]) expect(link({ discreet: false })).toContain(part);
  });
});

describe("troco", () => {
  const short = { payment: "CASH", changeFor: 21000, total: 21850 };
  it("o que deixou de cobrir o total não vira 'sem troco'", () => {
    expect(nb(changeText(short)!)).toBe("troco a combinar (pediu para R$ 210,00)");
    expect(nb(changeText({ ...short, total: 20500 })!)).toBe("troco para R$ 210,00");
    expect(changeText({ ...short, changeFor: null })).toBe("sem troco");
    expect(changeText({ ...short, payment: "PIX" })).toBeNull();
    expect(changePair(short).map(nb)).toEqual(["Troco", "a combinar (pediu para R$ 210,00)"]);
    expect(changePair({ ...short, total: 20500 }).map(nb)).toEqual(["Troco para", "R$ 210,00"]);
  });
  it("no pedido, na comanda e na entrega", () => {
    const o = order({ status: "READY", ...short, subtotal: 21850, items: [{ ...cake, priceType: undefined, unitPrice: 21850, measure: { ...kg, amount: 2150, done: true } }] });
    expect(words(dialog(o))).toContain("Dinheiro · troco a combinar (pediu para R$ 210,00)");
    expect(words(ticket(o))).toContain("Troco:|a combinar (pediu para 210,00)");
    const door = charge({ ...short, paid: false, openPrice: false } as unknown as Parameters<typeof charge>[0]);
    expect(nb(door.hint!)).toBe("O troco é a combinar: o cliente ia pagar com R$ 210,00, menos que o total.");
  });
});

describe("acréscimo das escolhas", () => {
  const groups: OptionGroup[] = [
    { id: "q", name: "Quantidade", min: 1, max: 1, role: "pack", choices: [{ id: "cento", name: "Cento", price: 5000, units: 100 }] },
    { id: "s", name: "Sabor", min: 1, max: 1, role: "flavor", choices: [{ id: "leite", name: "Ao leite", price: 5500 }] },
    { id: "a", name: "Adicionais", min: 0, max: 1, choices: [{ id: "x", name: "Caixa", price: 700 }] },
  ];
  it("quantidade e sabor já são o preço: só o adicional mostra o que soma", () => {
    const { chosen } = resolveOptions(groups, ["cento", "leite", "x"]);
    expect(chosen.map((c) => c.role)).toEqual(["pack", "flavor", undefined]);
    expect(chosen.map((c) => optionPriceText(c) && nb(optionPriceText(c)!))).toEqual([null, null, "+R$ 7,00"]);
    const html = words(dialog(order({ items: [{ productId: "c", name: "Coxinha", qty: 1, unitPrice: 11200, note: "", options: chosen }] })));
    expect(html).toContain("Ao leite");
    expect(html).not.toContain("55,00");
    expect(html).toContain("(+R$ 7,00)");
    // pedido antigo, sem o papel gravado, continua como era
    expect(nb(optionPriceText({ price: 5500 })!)).toBe("+R$ 55,00");
  });
});

describe("encomenda", () => {
  it("vale para quem faz o próprio bolo: nada de fornecedor", () => {
    const html = words(dialog(order({ leadTimeDays: 2, items: [{ ...cake, leadDays: 2 }] })));
    expect(html).toContain("Sob encomenda · até 2 dias|");
    expect(html).not.toMatch(/fornecedor|encomendar/i);
  });
});

describe("quanto pesou", () => {
  it("falta orçamento ou entrega: não chama de total final", () => {
    const o = (over: object) => ({ mode: "PICKUP", deliveryCharged: null, items: [cake], ...over });
    expect(totalLabel(o({}))).toBe("Total final");
    expect(totalLabel(o({ mode: "DELIVERY" }))).toBe("Total sem a entrega");
    expect(totalLabel(o({ items: [cake, quote] }))).toBe("Total até agora");
    expect(totalLabel(o({ mode: "DELIVERY", items: [cake, quote] }))).toBe("Total até agora, sem a entrega");
    const html = words(weigh(order({ items: [cake, quote] })));
    expect(html).toContain("Total até agora|R$ 120,00 + orçamento");
    expect(html).not.toContain("Total final");
  });
  it("o botão só promete avisar quando há por onde", () => {
    expect(words(weigh(order()))).toContain("|Confirmar e avisar o cliente|");
    expect(words(weigh(order({ reach: false })))).toMatch(/\|Confirmar\|$/);
  });
  it("muito mais ou muito menos que o pedido pede o segundo toque, com o nome certo", () => {
    expect(farFromAsked([cake], { 0: 2100 })).toBeNull();
    expect(farFromAsked([cake], { 0: 2500 })).toEqual({ title: "Passou bastante do pedido", lines: ["Bolo: pediu 2 kg, pesou 2,5 kg"] });
    expect(farFromAsked([cake], { 0: 200 })).toEqual({ title: "Deu bem menos que o pedido", lines: ["Bolo: pediu 2 kg, pesou 0,2 kg"] });
  });
});

describe("listas de valores", () => {
  // <dl> só aceita dt, dd e div: um <p> solto confunde o leitor de tela
  const loose = (html: string) => [...html.matchAll(/<dl[\s\S]*?<\/dl>/g)].filter((m) => m[0].includes("<p")).length;
  it("não têm parágrafo solto", () => {
    const options = [...cake.options, { id: "s", group: "Sabor", name: "Ninho", price: 1500, per: true as const }];
    const item = { ...cake, unitPrice: 15000, options };
    const list = [order(), order({ items: [item] }), order({ items: [item, { ...quote, priceType: undefined, unitPrice: 800 }], subtotal: 15800, total: 14220, discount: 1580, couponCode: "DEZ", off: undefined })];
    for (const o of list) for (const html of [dialog(o), weigh(o), ticket(o)]) expect(loose(html)).toBe(0);
    expect(words(ticket(order()))).toContain("VALOR APROXIMADO|O total certo sai ao pesar.");
    expect(words(dialog(order()))).toContain("Valor aproximado: ao marcar pronto");
    expect(words(weigh(list[2]))).toContain("O desconto do cupom DEZ é refeito");
    expect(words(weigh(list[1]))).toContain("O cliente viu cerca de");
  });
});
