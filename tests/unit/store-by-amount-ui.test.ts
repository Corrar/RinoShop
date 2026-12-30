/** Ficha e sacola do item por quantidade e por medida, renderizadas: o que o cliente lê e o que o leitor de tela diz. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addLine, computeTotals, parseOptionGroups, resolveLines, type StoredLine } from "@/lib/cart";
import { defaultMeasure } from "@/lib/measure";
import { money } from "@/lib/format";
import { MONTHLY_ONCE, buildMonthly } from "@/lib/monthly";
import type { MenuProduct } from "@/components/site/store/types";

let ctx: Record<string, unknown> = {};
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SheetClose: () => null,
}));
vi.mock("@/components/site/report-button", () => ({ ReportButton: ({ label }: { label: string }) => createElement("button", null, label) }));

import { ProductSheet } from "@/components/site/store/product-sheet";
import { CartLineRow, TotalsList } from "@/components/site/cart/cart-ui";
import { weighVerb } from "@/components/site/store/by-amount";

const m = (reais: number) => money(Math.round(reais * 100)).replace(/\u00a0/g, " ");
const base: MenuProduct = {
  id: "p", name: "Item", description: "", price: 1000, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "", available: true,
  stock: null, leadTimeDays: null, featured: false, topRank: null, emoji: "🍰", options: [], combo: [], apart: 0, windows: [], offHours: false,
  durationMin: null, questions: [], asks: [], requiresPrescription: false,
};
const bolo: MenuProduct = {
  ...base, id: "bolo", name: "Bolo de festa", price: 6000, measure: { ...defaultMeasure("kg"), serves: 10 },
  options: parseOptionGroups([
    { id: "sab", name: "Sabor", role: "flavor", choices: [{ id: "bri", name: "Brigadeiro", price: 0, per: true }, { id: "lei", name: "Leitinho com morango", price: 1500, per: true }] },
    { id: "aca", name: "Acabamento", min: 1, max: 1, choices: [{ id: "cha", name: "Chantilly", price: 0 }, { id: "pas", name: "Pasta americana", price: 1500, per: true }] },
    { id: "mais", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "top", name: "Topo personalizado", price: 2500 }] },
  ]),
};
const simples: MenuProduct = { ...base, id: "cenoura", name: "Bolo de cenoura", price: 6000, measure: { ...defaultMeasure("kg"), serves: 10 } };
const doce: MenuProduct = {
  ...base, id: "doce", name: "Docinhos de festa", price: 7500,
  options: parseOptionGroups([
    { id: "qtd", name: "Quantidade", role: "pack", choices: [{ id: "meio", name: "Meio cento", price: 0 }, { id: "cento", name: "Cento", price: 0 }] },
    { id: "sab", name: "Sabor", role: "flavor", choices: [{ id: "bri", name: "Brigadeiro", price: 0, tier: "Tradicional", by: { meio: 0, cento: 5500 } }, { id: "chu", name: "Churros", price: 0, tier: "Especial", by: { meio: 1500, cento: 8000 } }] },
  ]),
};
const lanche: MenuProduct = { ...base, id: "lanche", name: "Lanche", price: 2000, options: parseOptionGroups([{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "g1", name: "Grande", price: 500 }] }]) };
const MES = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
const mes: MenuProduct = { ...base, id: "mes", name: "Acompanhamento", price: MES.price, options: MES.options, monthly: { ...MES.monthly, word: ["consulta", "consultas"] } };
const all = new Map([bolo, simples, doce, lanche, mes].map((p) => [p.id, p]));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const setup = (productId: string, stored: StoredLine[] = [], editKey: string | null = null) => {
  const lines = resolveLines(stored, all);
  const qtyByProduct = new Map<string, number>();
  for (const l of lines) qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.qty);
  ctx = {
    productId, productsById: all, closeProduct: vi.fn(), editKey, enabled: true, add: vi.fn(), openInfo: vi.fn(), qtyByProduct, toast: vi.fn(), saveEdit: vi.fn(),
    cart: { lines: stored }, lines, mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: 700, feeRange: { min: 700, max: 700 },
    store: { id: "s", name: "Loja", slug: "loja", logoUrl: null, brandColor: "#c8371f", ratingAvg: 4.8, ratingCount: 111, neighborhood: "Centro", deliveryAvailable: true, pickupAvailable: true, deliveryZones: [], deliveryTimeMin: 40, deliveryTimeMax: 50, kind: "food", acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: null, tz: "America/Sao_Paulo" },
  };
  return renderToStaticMarkup(createElement(ProductSheet));
};
const boloNaSacola = () => addLine([], "bolo", 1, "sem nozes", ["lei", "pas", "top"], undefined, 2000);

beforeEach(() => void (ctx = {}));

describe("ficha por kg", () => {
  it("abre com o mínimo, o preço por kg de cada sabor e o menor valor no botão", () => {
    const t = text(setup("bolo"));
    for (const s of ["Qual sabor?", `Leitinho com morango ${m(75)} /kg`, "Escolha 1 opção", "Escolha até 1 opção", `+ ${m(15)} /kg`, `+ ${m(25)}`, "Quantos quilos?", "Mínimo de 1 kg", "Serve cerca de 10 pessoas", `Adicionar ${m(60)}+`]) expect(t).toContain(s);
    // o preço de cada escolha fica dentro do rótulo dela
    expect(setup("bolo")).toMatch(/<label[^>]*>(?:(?!<\/label>).)*Leitinho com morango(?:(?!<\/label>).)*75,00(?:(?!<\/label>).)*type="radio"/);
  });
  it("o que é opcional é caixa; o que tem de escolher é bolinha", () => {
    const h = setup("bolo");
    const label = (name: string) => h.match(new RegExp(`<label[^>]*>(?:(?!</label>).)*${name}(?:(?!</label>).)*</label>`))![0];
    expect(label("Topo personalizado")).toContain('type="checkbox"');
    expect(label("Chantilly")).toContain('type="radio"');
    // o preço do sabor é o que decide a escolha: inteiro, logo abaixo do nome
    expect(label("Leitinho com morango")).toMatch(/text-fg[^>]*>[^<]*75,00/);
  });
  it("o número encosta na unidade", () => expect(setup("bolo")).toMatch(/<input type="text"[^>]*style="width:calc\(1ch \+ 2px\)"[^>]*text-right/));
  it("a lista segura o que é sr-only: sem isso o foco rolava a folha e o X saía da tela", () => expect(setup("bolo")).toMatch(/class="[^"]*\brelative\b[^"]*overflow-y-auto/));
  it("editar abre com as escolhas da sacola e a conta aberta", () => {
    const stored = boloNaSacola();
    const h = setup("bolo", stored, stored[0].key);
    const t = text(h);
    expect(h.match(/checked=""/g)).toHaveLength(3);
    for (const s of [`2 kg × ${m(90)} ${m(180)}`, `Topo personalizado ${m(25)}`, `Valor aproximado ${m(205)}`, "quando o bolo for pesado", "sem nozes", `Salvar ≈ ${m(205)}`, "Serve cerca de 20 pessoas"]) expect(t).toContain(s);
    expect(t).not.toContain("na sacola");
  });
  it("sem sabor nem adicional: só avisa que é aproximado", () => {
    const t = text(setup("cenoura"));
    expect(t).toContain("Valor aproximado. O bolo é pesado quando fica pronto.");
    expect(t).toContain("Adicionar ≈");
    expect(t).not.toContain("1 kg ×");
  });
  it("o que já está na sacola aparece no peso", () => expect(text(setup("cenoura", addLine([], "cenoura", 1, "", [], undefined, 2500)))).toContain("Você já tem 2,5 kg na sacola"));
});

describe("ficha por quantidade", () => {
  it("com sabor: unidades embaixo da quantidade e o preço embaixo de cada sabor, por grupo de preço", () => {
    const h = setup("doce");
    const t = text(h);
    for (const s of ["Quantos você quer?", "50 unidades", "O preço muda com a quantidade", `Tradicional Brigadeiro a partir de ${m(75)}`, `Especial Churros a partir de ${m(90)}`, `Adicionar ${m(75)}+`]) expect(t).toContain(s);
    expect(h).toMatch(/<label[^>]*>(?:(?!<\/label>).)*Churros(?:(?!<\/label>).)*90,00(?:(?!<\/label>).)*type="radio"/);
    expect(h).not.toContain('aria-label="Aumentar"');
  });
  it("editar: preço do cento escolhido", () => {
    const stored = addLine([], "doce", 1, "", ["cento", "chu"]);
    const t = text(setup("doce", stored, stored[0].key));
    for (const s of ["Preço do cento", `Brigadeiro ${m(130)}`, `Churros ${m(155)}`, `Salvar ${m(155)}`]) expect(t).toContain(s);
  });
});

it("item antigo: a mesma ficha de antes, sem escolha marcada sozinha", () => {
  const h = setup("lanche");
  const t = text(h);
  expect(t).toContain("Obrigatório");
  expect(t).toContain(`Grande + ${m(5)}`);
  expect(t).toContain(`Adicionar ${m(20)}`);
  expect(h).not.toContain('checked=""');
  expect(h).toContain('aria-label="Aumentar"');
});

describe("sacola", () => {
  const row = (stored: StoredLine[]) => {
    const line = resolveLines(stored, all)[0];
    return renderToStaticMarkup(createElement(CartLineRow, { line, product: all.get(line.productId), onQty: vi.fn(), onAmount: vi.fn(), onEdit: vi.fn(), onNote: vi.fn() }));
  };
  it("por medida: peso entre o − e o +, valor aproximado e Editar", () => {
    const h = row(boloNaSacola());
    const t = text(h);
    expect(t).toContain("2 kg");
    expect(t).toContain(`≈ ${m(205)}`);
    expect(t).toContain("Leitinho com morango, Pasta americana, Topo personalizado");
    expect(t).not.toContain("2 kg,");
    expect(h).toContain('aria-label="Editar Bolo de festa"');
    expect(t).not.toContain("Observação");
  });
  it("a loja trocou o jeito de vender: pede para conferir, e 'Está certa' vale como escolha", () => {
    const [l] = addLine([], "cenoura", 3, "", []);
    const h = row([l]);
    expect(h).toContain("data-amount");
    expect(text(h)).toContain("Este item mudou, confira a quantidade.");
    expect(text(h)).toContain("1 kg");
    expect(row(boloNaSacola())).not.toContain("data-amount");
    expect(row([{ ...addLine([], "lanche", 1, "", ["g1"])[0], amount: 2000, unit: "kg" }])).toContain("data-amount");
  });
  it("no mínimo, o − vira remover", () => expect(row(addLine([], "cenoura", 1, "", [], undefined, 1000))).toContain('aria-label="Remover item"'));
  it("item antigo segue com quantidade e observação", () => {
    const t = text(row(addLine([], "lanche", 2, "", ["g1"])));
    expect(t).toContain("Observação");
    expect(t).not.toContain("Editar");
  });
  it("total com ≈ e o motivo", () => {
    const lines = resolveLines(boloNaSacola(), all);
    const totals = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null } as unknown as Parameters<typeof computeTotals>[0]);
    const html = renderToStaticMarkup(createElement(TotalsList, { totals, mode: "PICKUP", weigh: weighVerb(lines) }));
    expect(html.match(/<dl.*<\/dl>/)![0]).not.toContain("<p");
    const t = text(html);
    expect(t).toContain(`Total ≈ ${m(205)}`);
    expect(t).toContain("O total certo sai quando a loja pesar. Ela confirma com você antes de cobrar.");
  });
});

describe("ficha do serviço por mês", () => {
  it("nova: as durações com o preço do período, o aviso curto e sem quantidade", () => {
    const t = text(setup("mes")).replace(/\u00a0/g, " ");
    for (const s of ["Duração", `1 mês ${m(250)}`, `3 meses ${m(600)}`, "1 consulta por mês", MONTHLY_ONCE]) expect(t, s).toContain(s);
    expect(t.split(MONTHLY_ONCE)).toHaveLength(2);
    expect(setup("mes")).not.toContain('aria-label="Aumentar');
  });
  it("editando: a duração escolhida e o preço dela", () => {
    const bag = addLine([], "mes", 1, "", ["mes_3"]);
    const t = text(setup("mes", bag, bag[0].key)).replace(/\u00a0/g, " ");
    expect(t).toContain(`${m(600)} pelos 3 meses`);
    expect(t).toContain("3 meses, 1 consulta por mês");
  });
});
