/** Pedido por mês: a comanda e o WhatsApp dizem a duração; e a tela do cadastro do serviço. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import { itemTimeText } from "@/components/painel/order-format";
import { bagSlotText } from "@/components/site/cart/booking-texts";
import { buildOrderMessage, resolveLines, type CartProduct, type OrderMessageInput } from "@/lib/cart";
import { chargeTrade } from "@/lib/charge-mode";
import { buildMonthly } from "@/lib/monthly";
import { DEFAULT_CONFIG } from "@/lib/printer/config";
import { orderTickets, type TicketOrder } from "@/lib/printer/ticket";
import { monthWays, professionOf } from "@/lib/trade-fill";

vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push() {}, refresh() {}, replace() {}, back() {} }) }));

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const BUILT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
const [line] = resolveLines([{ key: "k", productId: "p1", qty: 2, note: "", options: ["mes_3"] }], new Map([["p1", { id: "p1", name: "Acompanhamento", promoPrice: null, available: true, ...BUILT, monthly: { visits: 1 } } as CartProduct]]));

describe("pedido", () => {
  it("WhatsApp: uma vez, com a duração e o preço do período", () => {
    const text = flat(buildOrderMessage({ storeName: "Nutri Aurora", lines: [line], totals: { subtotal: 60_000, discount: 0, deliveryFee: null, deliveryCharged: null, deliveryDiscount: 0, loyaltyDiscount: 0, total: 60_000, coupon: null, estimate: null } as unknown as OrderMessageInput["totals"], mode: "PICKUP", customer: { name: "Bia" } as OrderMessageInput["customer"], payment: null, kind: "service" }));
    expect(text).toMatch(/1\s?[x×]\s?Acompanhamento/);
    expect(text).toContain("3 meses");
    expect(text).toContain("R$ 600,00");
    expect(text).not.toMatch(/2\s?[x×]|1 mês/);
  });
  it("comanda: a duração em destaque, sem parecer adicional", () => {
    const order = {
      id: "o1", number: 7, status: "ACCEPTED", items: [{ productId: "p1", name: "Acompanhamento", qty: 1, unitPrice: 60_000, note: "", options: line.chosen }], subtotal: 60_000, discount: 0, deliveryCharged: null, total: 60_000, mode: "PICKUP", couponCode: null, loyaltyDiscount: 0,
      customerName: "Bia", customerPhone: "18999990000", address: "", reference: "", payment: "CARD", changeFor: null, preferredSlot: null, professionalName: null, tz: "America/Sao_Paulo", off: null, pix: null, gift: null, createdAt: "2026-12-20T12:00:00.000Z",
    } as unknown as TicketOrder;
    const rows = JSON.stringify(orderTickets(order, DEFAULT_CONFIG, { name: "Nutri Aurora", service: true }));
    expect(rows).toContain("3 meses");
    expect(rows).not.toContain("+ Duração");
    expect(rows).not.toContain("+ 3 meses");
  });
});

describe("cadastro", () => {
  const NEW: ProductFormData = { name: "", description: "", price: null, promoPrice: null, imageUrl: null, section: "", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
  const store = (name: string, categorySlug = "servicos") => ({ name, tagline: null, categoryOther: null, serviceKind: null, categorySlug, offersServices: categorySlug === "servicos" });
  const render = (name: string, product: Partial<ProductFormData> = {}, slug = "servicos") => {
    const about = store(name, slug);
    return flat(renderToStaticMarkup(createElement(ProductForm, { product: { ...NEW, ...product }, sections: [], category: { slug, icon: "" }, kind: slug === "servicos" ? "service" : "food", trade: chargeTrade(about), ways: monthWays(about), profession: professionOf(about, []), live: true, action: async () => null })));
  };
  it("serviço pergunta o que você faz e oferece Por mês; curso, só para quem ensina", () => {
    const nutri = render("Nutricionista Lia Prado");
    expect(nutri).toContain("O que você faz?");
    expect(nutri).not.toContain("vende");
    expect(nutri).toContain("Por mês");
    expect(nutri).not.toContain("Por mês (curso)");
    const school = render("Escola Aurora de Inglês");
    expect(school).toContain("Por mês (curso)");
    expect(school).toContain("O que você faz?");
  });
  it("escola que o app não reconhece pelo nome chega no curso, ao lado do Por mês", () => {
    const html = render("Judô Kids");
    expect(html).toMatch(/>Por mês<\/span>.*>Por mês \(curso\)<\/span>/s);
  });
  it("sem palavra própria, o leitor de tela fala “Atendimentos por mês”", () => {
    const html = render("Ana Silva", { id: "p1", name: "Visita do mês", price: BUILT.price, options: BUILT.options, monthly: { visits: null } } as never);
    expect(html).toContain('aria-label="Atendimentos por mês"');
    expect(html).not.toContain("Quantas atendimentos");
  });
  it("loja de produto continua igual", () => {
    const food = render("Lanches da Praça", {}, "lanches");
    expect(food).toContain("O que você vende?");
    expect(food).not.toContain("Por mês");
  });
  it("salvo abre com 1 e 3 meses, quantas por mês e a prévia; promoção, tempo e estoque ficam certos", () => {
    const html = render("Nutricionista Lia Prado", { id: "p1", name: "Acompanhamento", price: BUILT.price, options: BUILT.options, monthly: { visits: 1 } } as never);
    for (const t of ["1 mês", "3 meses", "250,00", "600,00", "Mais durações", "1 consulta por mês", "R$ 600,00", "Nada é cobrado sozinho depois."]) expect(html, t).toContain(t);
    // o nome que o leitor de tela fala serve para qualquer palavra: "consultas" ou "atendimentos"
    expect(html).toContain('aria-label="Consultas por mês"');
    expect(html).toMatch(/name="monthly" value="\{&quot;visits&quot;:1\}"/);
    expect(html).not.toContain('name="stock"');
    expect(html).not.toContain('name="comboOn"');
  });
  it("o tempo é de cada consulta, na palavra do ramo, e o lembrete de voltar some", () => {
    const month = { id: "p1", name: "Plano", price: BUILT.price, options: BUILT.options, monthly: { visits: 1 }, durationMin: 60, returnDays: 30 } as never;
    const nutri = render("Nutricionista Lia Prado", month);
    expect(nutri).toContain("Quanto tempo leva cada consulta?");
    expect(nutri).not.toContain("Quanto tempo leva?");
    // são meses de consultas marcadas: "costuma voltar" não vale, e o que estava gravado sai ao salvar
    expect(nutri).not.toContain("costuma voltar");
    expect(nutri).toContain('name="returnDays" value=""');
    expect(render("Barbearia do Centro", month)).toContain("Quanto tempo leva cada corte?");
  });
  it("serviço comum continua com as duas perguntas de sempre", () => {
    const html = render("Nutricionista Lia Prado", { id: "p1", name: "Consulta", price: 15_000, durationMin: 60, returnDays: 30 });
    expect(html).toContain("Quanto tempo leva?");
    expect(html).toContain("Quando o cliente costuma voltar?");
    expect(html).toContain('name="returnDays" value="30"');
  });
});

describe("o tempo no pedido aberto da loja", () => {
  const item = { qty: 1, durationMin: 60, options: line.chosen };
  it("por mês: cada consulta, na palavra do ramo", () => {
    expect(itemTimeText(item, "consulta")).toBe("Cada consulta: 1h");
    expect(itemTimeText(item, "corte")).toBe("Cada corte: 1h");
  });
  it("serviço comum continua com Duração; sem tempo, nada", () => {
    expect(itemTimeText({ ...item, options: [] }, "consulta")).toBe("Duração: 1h");
    expect(itemTimeText({ ...item, durationMin: undefined }, "consulta")).toBeNull();
  });
});

describe("o título do horário na sacola", () => {
  it("por mês pede o dia da primeira", () => {
    expect(bagSlotText([line], true)).toBe("Escolha o dia da primeira consulta");
    expect(bagSlotText([{ monthly: undefined }, { monthly: { visits: 4, word: ["corte", "cortes"] } }], true)).toBe("Escolha o dia do primeiro corte");
    expect(bagSlotText([line], false)).toBe("Quando você prefere a primeira consulta?");
  });
  it("loja comum não muda", () => {
    expect(bagSlotText([{ monthly: undefined }], true)).toBe("Quando você quer ser atendido?");
    expect(bagSlotText([], false)).toBe("Quando você prefere?");
  });
});
