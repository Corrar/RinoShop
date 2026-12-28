import { describe, expect, it } from "vitest";
import type { ItemMeasure } from "@/lib/measure";
import { itemsSummary } from "@/lib/home-personal-rules";
import { orderPixView } from "@/lib/order-pix";
import { newOrderItemsText } from "@/lib/order-details";
import { orderStatusPush } from "@/lib/push";
import { DEFAULT_CONFIG } from "@/lib/printer/config";
import { orderTickets, type Row, type TicketOrder } from "@/lib/printer/ticket";
import { agreedOffValue, readAgreedOff, repriceOrder, soldByText, weighItem, weighedText } from "@/lib/weigh-order";

const nb = (s: string) => s.replace(/\u00a0/g, " ");
const m = (over: Partial<ItemMeasure> = {}): ItemMeasure => ({ unit: "kg", asked: 2000, amount: 2000, rate: 7500, weigh: true, ...over });
const kg = { id: "med_amount", group: "Peso", name: "2 kg", price: 0 };
const fill = { id: "r", group: "Recheio", name: "Ninho", price: 1500, per: true as const };
const top = { id: "t", group: "Topo", name: "Topo de bolo", price: 2500 };

describe("conta de pesar", () => {
  it("bolo das telas aprovadas: 2 kg = R$ 205,00 e 2,15 kg = R$ 218,50", () => {
    const item = { options: [kg, fill, top], measure: m() };
    expect(weighItem(item, 2000).unitPrice).toBe(20500);
    const w = weighItem(item, 2150);
    expect(w.unitPrice).toBe(21850);
    expect(w.options.map((o) => o.name)).toEqual(["2,15 kg (pediu 2 kg)", "Ninho", "Topo de bolo"]);
    expect(w.measure).toEqual(m({ amount: 2150, done: true }));
    // corrigir de novo parte do pedido, não do peso anterior
    expect(weighItem(w, 2000)).toMatchObject({ unitPrice: 20500, options: [{ name: "2 kg" }, fill, top], measure: { asked: 2000 } });
  });

  it("cupom de porcentagem acompanha o peso; de valor fixo volta ao valor cheio; frete fica", () => {
    const o = { subtotal: 20000, discount: 2000, loyaltyDiscount: 0, deliveryCharged: 700, total: 18700 };
    expect(repriceOrder(o, 22000, { pct: 10 })).toEqual({ subtotal: 22000, discount: 2200, loyaltyDiscount: 0, total: 20500 });
    // cupom de R$ 50 num pedido de R$ 40: descontou 40, e com R$ 60 desconta os 50
    expect(repriceOrder({ subtotal: 4000, discount: 4000, loyaltyDiscount: 0, deliveryCharged: null, total: 0 }, 6000, { pct: 100, max: 5000 })).toMatchObject({ discount: 5000, total: 1000 });
    // entrega grátis (cupom de frete): nada nos itens, o desconto do frete continua
    expect(repriceOrder({ subtotal: 20000, discount: 700, loyaltyDiscount: 0, deliveryCharged: 0, total: 20000 }, 21000, null)).toEqual({ subtotal: 21000, discount: 700, loyaltyDiscount: 0, total: 21000 });
  });

  it("prêmio de porcentagem respeita o teto e continua marcado como prêmio", () => {
    const o = { subtotal: 20000, discount: 3000, loyaltyDiscount: 3000, deliveryCharged: 0, total: 17000 };
    expect(repriceOrder(o, 10000, { pct: 20, max: 3000 })).toEqual({ subtotal: 10000, discount: 2000, loyaltyDiscount: 2000, total: 8000 });
    expect(agreedOffValue({ pct: 20, max: 3000 }, 50000)).toBe(3000);
    // promoção do dia em parte dos itens: o que não participa sai da conta
    expect(agreedOffValue({ pct: 10, except: 1000 }, 12000)).toBe(1100);
    expect(agreedOffValue({ pct: 10, except: 1000 }, 800)).toBe(0);
  });

  it("desconto sem a regra gravada fica como está, sem passar dos itens", () => {
    const o = { subtotal: 5000, discount: 1000, loyaltyDiscount: 0, deliveryCharged: null, total: 4000 };
    expect(repriceOrder(o, 6000, null)).toMatchObject({ discount: 1000, total: 5000 });
    expect(repriceOrder(o, 600, null)).toMatchObject({ discount: 600, total: 0 });
  });

  it("regra estragada no banco não vira desconto", () => {
    for (const v of [null, 3, {}, { pct: "10" }, { pct: 300 }, { pct: -1 }, { pct: NaN }]) expect(readAgreedOff(v)).toBeNull();
    expect(readAgreedOff({ pct: 10, max: -5 })).toEqual({ pct: 10 });
  });
});

const line = (over: object = {}) => ({ name: "Bolo", qty: 1, unitPrice: 21850, note: "", options: [], measure: m({ amount: 2150, done: true }), ...over });

describe("textos", () => {
  it("como o item é vendido", () => expect([soldByText("kg"), soldByText("100g"), soldByText("hora")]).toEqual(["por kg", "por 100 g", "por hora"]));

  it("aviso ao cliente: o peso e o total", () => {
    expect(nb(weighedText({ items: [line()], total: 21850 })!)).toBe("2,15 kg, total R$ 218,50");
    expect(nb(weighedText({ items: [line(), line({ name: "Fita", measure: m({ unit: "m", weigh: true, asked: 1000, amount: 1200, done: true }) })], total: 3000, mode: "DELIVERY", deliveryCharged: null })!)).toBe(
      "Bolo 2,15 kg, Fita 1,2 metros, total R$ 30,00 + entrega a combinar",
    );
    // falta pesar, ou medida que não pesa: sem aviso de peso
    expect(weighedText({ items: [line(), line({ measure: m() })], total: 1 })).toBeNull();
    expect(weighedText({ items: [line({ measure: m({ unit: "l", weigh: false }) })], total: 1 })).toBeNull();
  });

  const base = { status: "READY", mode: "PICKUP", storeName: "Doceria", etaMinutes: null, cancelledBy: null, cancelReason: null } as const;
  it("Pronto com peso, com Pix liberado e corrigido", () => {
    expect(orderStatusPush({ ...base, weighed: "2,15 kg, total R$ 218,50" })).toEqual({ title: "Seu pedido ficou pronto", body: "2,15 kg, total R$ 218,50. Doceria: já pode retirar." });
    expect(orderStatusPush({ ...base, mode: "DELIVERY", weighed: "2,15 kg, total R$ 218,50", pixOpen: true })).toEqual({
      title: "Seu pedido saiu para entrega",
      body: "2,15 kg, total R$ 218,50. Doceria já mandou o seu pedido. Fique de olho na porta! O Pix já pode ser pago na tela do pedido.",
    });
    expect(orderStatusPush({ ...base, weighed: "2,1 kg, total R$ 214,00", corrected: true })?.title).toBe("A loja corrigiu o valor do seu pedido");
    // sem item por medida o texto é o de sempre
    expect(orderStatusPush(base)).toEqual({ title: "Seu pedido está pronto", body: "Doceria: já pode retirar." });
  });

  it("pedido novo e listas curtas dizem a quantidade", () => {
    expect(newOrderItemsText([{ name: "Bolo", qty: 1, options: [kg, fill] }])).toBe("1× Bolo (2 kg, Ninho)");
    expect(itemsSummary([{ name: "Bolo", qty: 1, measure: m() }, { name: "Coca", qty: 2 }])).toBe("1× Bolo (2 kg), 2× Coca");
  });
});

describe("Pix do pedido a pesar", () => {
  const o = {
    pixKey: "loja@ex.com", status: "ACCEPTED" as const, number: 7, total: 20500, mode: "PICKUP", deliveryCharged: null,
    items: [{ priceType: "ABOUT" }], pixClaimedAt: null, paidAt: null, acceptedAt: new Date(), store: { name: "Doceria", city: "Cidade" },
  };
  it("aceito mas sem pesar: nem código, nem valor", () => expect(orderPixView(o)).toEqual({ state: "WAITING", payload: null, amount: null, storeName: "Doceria", weighing: true }));
  it("pesado: o código com o valor certo", () => {
    const v = orderPixView({ ...o, status: "READY", total: 21850, items: [{ priceType: null }] });
    expect(v).toMatchObject({ state: "PAY", amount: 21850 });
    expect(v).not.toHaveProperty("weighing");
  });
  it("cancelado antes de pesar não fala em devolver um Pix que nunca apareceu", () => {
    expect(orderPixView({ ...o, status: "CANCELLED" })).toBeNull();
    expect(orderPixView({ ...o, status: "CANCELLED", items: [{ priceType: null }] })?.state).toBe("CANCELLED");
  });
});

describe("papel da impressora", () => {
  const words = (rows: readonly Row[]) => nb(rows.map((r) => (r.k === "pair" ? `${r.l}|${r.r}` : r.k === "item" ? `${r.q} ${r.t}${r.r ? `|${r.r}` : ""}` : "t" in r ? r.t : `<${r.k}>`)).join("\n"));
  const order = (item: object, over: object = {}) =>
    ({
      number: 3, status: "ACCEPTED", items: [{ productId: "p", name: "Bolo", qty: 1, unitPrice: 20500, note: "", options: [kg, fill, top], ...item }],
      subtotal: 20500, discount: 0, deliveryCharged: 700, total: 21200, mode: "DELIVERY", couponCode: null, gift: null, loyaltyDiscount: 0, customerName: "Ana", customerPhone: "",
      address: "Rua A, 1", reference: "", payment: "CARD", changeFor: null, pix: null, preferredSlot: null, slotMinutes: null, professionalName: null, createdAt: "2026-12-25T22:53:00.000Z", tz: "America/Sao_Paulo", ...over,
    }) as TicketOrder;
  const print = (o: TicketOrder, k: "full" | "kitchen" | "delivery") => words(orderTickets(o, DEFAULT_CONFIG, { name: "Doceria", service: false }, k)[0].rows);

  it("antes de pesar: peso pedido em destaque, valor aproximado e nada de cobrar", () => {
    const o = order({ priceType: "ABOUT", measure: m() });
    expect(print(o, "kitchen")).toContain("1x Bolo\nPeso: 2 kg\n+ Recheio: Ninho");
    const full = print(o, "full");
    expect(full).toContain("1x Bolo|aprox. 205,00");
    expect(full).toContain("Total aproximado|212,00");
    expect(full).toContain("VALOR APROXIMADO\nO total certo sai ao pesar.");
    expect(full).not.toMatch(/Cobrar:|^TOTAL/m);
    expect(print(o, "delivery")).toContain("VALOR APROXIMADO\nConfirme o valor com a loja antes de cobrar.");
    expect(print(o, "delivery")).not.toContain("Cobrar:");
  });
  it("com a entrega também a combinar, continua pedindo para combinar", () =>
    expect(print(order({ priceType: "ABOUT", measure: m() }, { deliveryCharged: null, total: 20500 }), "full")).toContain("VALOR A CONFIRMAR\nCombine o valor com o cliente."));
  it("pesado: valor fechado", () => {
    const o = order({ measure: m({ amount: 2150, done: true }), unitPrice: 21850, options: [{ ...kg, name: "2,15 kg (pediu 2 kg)" }] }, { subtotal: 21850, total: 22550 });
    expect(print(o, "delivery")).toContain("COBRAR NA ENTREGA\nCobrar: 225,50");
    expect(print(o, "full")).toContain("Peso: 2,15 kg (pediu 2 kg)");
  });
});
