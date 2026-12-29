/** Montagem em passos na ficha ("Açaí 1", "Açaí 2") e a sacola com uma linha por unidade. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addLine, resolveLines, type StoredLine } from "@/lib/cart";
import { saleView, type SaleRow } from "@/lib/combo";
import type { MenuProduct } from "@/components/site/store/types";

let ctx: Record<string, unknown> = {};
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children), SheetClose: () => null }));
vi.mock("@/components/site/report-button", () => ({ ReportButton: ({ label }: { label: string }) => createElement("button", null, label) }));

import { CartLineRow } from "@/components/site/cart/cart-ui";
import { oneTap } from "@/components/site/store/deal-view";
import { TopName } from "@/components/site/store/sheet-top";
import { ProductSheet } from "@/components/site/store/product-sheet";
import { dropDraft, readDraft, saveDraft } from "@/components/site/store/sheet-draft";
import { chosenRows, likeThis, pathOf, repeatAll, repeatPicks, twinOf, unitSteps, unitSummary } from "@/components/site/store/unit-path";

const row = (id: string, name: string, over: Partial<SaleRow> = {}): SaleRow => ({
  id, name, description: "", price: 3000, promoPrice: null, priceType: "FIXED", available: true, stock: null, leadTimeDays: null, requiresPrescription: false,
  options: [], questions: [], comboItems: null, build: null, saleHours: null, ...over,
});
const sabor = { id: "sab", name: "Sabor", min: 1, max: 1, choices: [{ id: "trad", name: "Tradicional", price: 0 }, { id: "zero", name: "Zero", price: 200 }] };
const extras = { id: "ext", name: "Adicionais", min: 0, max: 2, choices: [{ id: "gra", name: "Granola", price: 0 }, { id: "mor", name: "Morango", price: 300 }] };
const rows = [
  row("acai", "Combo 2 açaís", { options: [sabor, extras], build: { units: 2, name: "Açaí" } }),
  row("tres", "Kit 3 pastéis", { options: [extras], build: { units: 3, name: "Pastel" } }),
  row("comum", "Açaí 500 ml", { options: [sabor, extras] }),
  row("burg", "X-Burguer", { options: [extras] }),
  row("refri", "Refrigerante", { options: [sabor] }),
  row("suco", "Suco", {}),
  row("casal", "Combo casal", { comboItems: [{ productId: "burg", qty: 1 }, { productId: "refri", qty: 2 }], options: [{ id: "cx", name: "Embalagem", min: 1, max: 1, choices: [{ id: "cx1", name: "Junto", price: 0 }, { id: "cx2", name: "Separado", price: 0 }] }] }),
  row("um", "Combo lanche", { comboItems: [{ productId: "refri", qty: 1 }, { productId: "suco", qty: 1 }] }),
];
const byId = new Map(rows.map((r) => [r.id, r]));
const all = new Map<string, MenuProduct>(
  rows.map((r) => {
    const v = saleView(r, byId, "food");
    return [r.id, {
      id: r.id, name: r.name, description: "", price: r.price, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "", available: v.available, stock: null, leadTimeDays: null, featured: false,
      topRank: null, emoji: "🍧", options: v.options, combo: v.parts.map(({ name, qty }) => ({ name, qty })), apart: v.apart, windows: [], offHours: false, durationMin: null, questions: [], asks: v.asks, requiresPrescription: false,
    }];
  }),
);
const steps = (id: string) => unitSteps(all.get(id)!.options);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const open = (productId: string, stored: StoredLine[] = [], editKey: string | null = null) => {
  const lines = resolveLines(stored, all);
  ctx = {
    productId, productsById: all, closeProduct: vi.fn(), editKey, enabled: true, add: vi.fn(), openInfo: vi.fn(), qtyByProduct: new Map(lines.map((l) => [l.productId, l.qty])), toast: vi.fn(), saveEdit: vi.fn(), cart: { lines: stored }, lines,
    mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: 700, feeRange: { min: 700, max: 700 },
    store: { id: "s", name: "Loja", slug: "loja", logoUrl: null, brandColor: "#c8371f", ratingAvg: null, ratingCount: 0, neighborhood: "Centro", deliveryAvailable: true, pickupAvailable: true, deliveryZones: [], deliveryTimeMin: 40, deliveryTimeMax: 50, kind: "food", acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: null, tz: "America/Sao_Paulo" },
  };
  return renderToStaticMarkup(createElement(ProductSheet));
};
beforeEach(() => {
  ctx = {};
  dropDraft("s");
});

describe("passos", () => {
  it("item que vem 2 e combo ligado abrem um passo por unidade, sem repetir o nome dela no grupo", () => {
    expect(steps("acai").map((s) => [s.name, s.groups.map((g) => g.name)])).toEqual([["Açaí 1", ["Sabor", "Adicionais"]], ["Açaí 2", ["Sabor", "Adicionais"]]]);
    expect(steps("casal").map((s) => s.name)).toEqual(["X-Burguer", "Refrigerante 1", "Refrigerante 2"]);
  });
  it("item comum e combo com uma unidade só com escolha: sem passos", () => {
    expect(steps("comum")).toEqual([]);
    expect(steps("um")).toEqual([]);
  });
  it("o caminho: falta o obrigatório, próximo, e só no fim termina", () => {
    const s = steps("acai");
    expect(pathOf(s, {}, 0, [0])).toEqual({ go: "missing", at: 0, group: "m1-sab" });
    expect(pathOf(s, { "m1-sab": ["m1-trad"] }, 0, [0])).toEqual({ go: "next", at: 1 });
    expect(pathOf(s, { "m1-sab": ["m1-trad"] }, 1, [0, 1])).toEqual({ go: "missing", at: 1, group: "m2-sab" });
    expect(pathOf(s, { "m1-sab": ["m1-trad"], "m2-sab": ["m2-zero"] }, 1, [0, 1])).toEqual({ go: "end" });
    // a última está certa, mas a primeira ficou sem o obrigatório
    expect(pathOf(s, { "m2-sab": ["m2-zero"] }, 1, [0, 1])).toEqual({ go: "missing", at: 0, group: "m1-sab" });
  });
  it("tudo opcional: cada unidade é vista antes de terminar, mesmo pulando pela faixa", () => {
    const s = steps("tres");
    expect(pathOf(s, {}, 0, [0])).toEqual({ go: "next", at: 1 });
    expect(pathOf(s, {}, 2, [0, 2])).toEqual({ go: "next", at: 1 });
    expect(pathOf(s, {}, 1, [0, 1, 2])).toEqual({ go: "end" });
  });
  it("repetir copia a unidade com os mesmos grupos, só o que ainda existe", () => {
    const s = steps("acai");
    expect(twinOf(s, 0)).toBe(-1);
    expect(twinOf(s, 1)).toBe(0);
    expect(repeatPicks(s[0], s[1], { "m1-sab": ["m1-zero"], "m1-ext": ["m1-gra", "m1-mor"] })).toEqual({ "m2-sab": ["m2-zero"], "m2-ext": ["m2-gra", "m2-mor"] });
    const less = { ...s[1], groups: s[1].groups.map((g) => ({ ...g, choices: g.choices.filter((c) => c.id !== "m2-mor") })) };
    expect(repeatPicks(s[0], less, { "m1-ext": ["m1-gra", "m1-mor"] })).toEqual({ "m2-sab": [], "m2-ext": ["m2-gra"] });
    // no combo, só entre os que têm as mesmas escolhas
    const c = steps("casal");
    expect([twinOf(c, 1), twinOf(c, 2)]).toEqual([-1, 1]);
    expect(repeatPicks(c[1], c[2], { [c[1].groups[0].id]: [c[1].groups[0].choices[1].id] })).toEqual({ [c[2].groups[0].id]: [c[2].groups[0].choices[1].id] });
  });
  it("com 3 ou mais iguais, a primeira pronta vale para todas de uma vez", () => {
    const s = steps("tres");
    expect(likeThis(s, 0)).toEqual([1, 2]);
    expect(likeThis(s, 1)).toEqual([]);
    expect(likeThis(steps("acai"), 0)).toEqual([]); // com 2, o "Repetir" da segunda já resolve
    expect(likeThis(steps("casal"), 1)).toEqual([]);
    expect(repeatAll(s, 0, { "m1-ext": ["m1-gra"], "m3-ext": ["m3-mor"] })).toEqual({ "m2-ext": ["m2-gra"], "m3-ext": ["m3-gra"] });
  });
  it("resumo na ordem do cardápio", () => expect(unitSummary(steps("acai")[0], { "m1-ext": ["m1-mor", "m1-gra"], "m1-sab": ["m1-trad"] })).toBe("Tradicional, Granola, Morango"));
  it("montar cada um nunca entra direto na sacola", () => {
    expect(oneTap(all.get("tres")!)).toBe(false);
    expect(oneTap(all.get("suco")!)).toBe(true);
  });
});

describe("ficha em passos", () => {
  it("abre na primeira: só as escolhas dela, o próximo passo no botão e nada de quantidade", () => {
    const h = open("acai");
    const t = text(h);
    for (const s of ["Vem 2. Você monta cada um.", "Açaí 1", "Açaí 2", "1 de 2", "Sabor", "Adicionais", "Próximo: Açaí 2"]) expect(t).toContain(s);
    // o valor acompanha a montagem, sem esperar a última
    expect(t).toMatch(/Próximo: Açaí 2 R\$\s30,00/);
    expect(h.match(/data-group=/g)).toHaveLength(2);
    expect(h).toMatch(/aria-current="step"[^>]*aria-label="Açaí 1|aria-label="Açaí 1[^"]*"[^>]*aria-current="step"/);
    for (const s of ["Açaí 1: Sabor", "Adicionar R$", "Alguma observação?", "Repetir"]) expect(t).not.toContain(s);
    expect(h).not.toContain('aria-label="Aumentar"');
  });
  it("tudo opcional: a que não foi vista não diz que falta", () => {
    const t = text(open("tres"));
    expect(t).toContain("Escolha se quiser");
    expect(t).not.toContain("Falta escolher");
  });
  it("no topo, o número da unidade não some com o nome comprido", () => {
    const h = renderToStaticMarkup(createElement(TopName, { name: "Combo família grande", unit: "Refrigerante lata 2" }));
    expect(h).toMatch(/truncate[^>]*>Refrigerante lata<\/span><span class="shrink-0[^>]*>\u00a02<\/span>/);
    expect(text(h)).toMatch(/Refrigerante lata\s2\s·\sCombo família grande/);
  });
  it("combo ligado: o que é do combo todo fica para o fim", () => {
    const t = text(open("casal"));
    for (const s of ["Vem no combo", "Você monta um de cada vez.", "X-Burguer", "Próximo: Refrigerante 1"]) expect(t).toContain(s);
    expect(t).not.toContain("Embalagem");
  });
  it("editar abre com as escolhas de cada unidade e já pode salvar", () => {
    const stored = addLine([], "acai", 2, "gelado", ["m1-trad", "m2-zero", "m2-mor"]);
    const h = open("acai", stored, stored[0].key);
    const t = text(h);
    for (const s of ["Salvar", "gelado", "Zero, Morango", "Vão 2 combos iguais. Para montar diferente, adicione separado."]) expect(t).toContain(s);
    expect(h.match(/checked=""/g)).toHaveLength(1);
    expect(t).not.toContain("Próximo");
  });
  it("a loja ligou depois: o que estava na sacola vira a unidade 1, e falta montar a 2", () => {
    const stored = addLine([], "acai", 1, "", ["zero", "gra"]);
    const h = open("acai", stored, stored[0].key);
    expect(h.match(/checked=""/g)).toHaveLength(2);
    expect(text(h)).toContain("Próximo: Açaí 2");
  });
  it("combo com uma só unidade com escolha e item comum: a ficha de sempre", () => {
    const um = text(open("um"));
    expect(um).toContain("Refrigerante: Sabor");
    expect(um).toContain("Adicionar");
    expect(um).not.toContain("1 de");
    const h = open("comum");
    expect(h).toContain('aria-label="Aumentar"');
    expect(text(h)).not.toContain("iguais");
  });
  it("item comum com escolhas: 2 ou mais avisa que vão iguais; sem escolha, não", () => {
    const at = (id: string, options: string[]) => {
      const stored = addLine([], id, 2, "", options);
      return text(open(id, stored, stored[0].key));
    };
    expect(at("comum", ["trad"])).toContain("Vão 2 iguais. Para escolhas diferentes, adicione separado.");
    expect(at("suco", [])).not.toContain("iguais");
  });
});

describe("sair no meio da montagem", () => {
  const draft = (over = {}) => ({ picked: { "m1-sab": ["m1-zero"], "m1-ext": ["m1-gra", "sumiu"] }, at: 1, seen: [0, 1], qty: 1, note: "", choices: {}, answers: {}, amount: 1000, ...over });
  it("reabrir continua de onde parou, com a saída para começar de novo; outro item não muda", () => {
    saveDraft("s", "acai", null, draft());
    const t = text(open("acai"));
    for (const s of ["Continuamos de onde você parou.", "Começar de novo", "Zero, Granola", "2 de 2"]) expect(t).toContain(s);
    expect(text(open("tres"))).not.toContain("Continuamos");
  });
  it("editando pela sacola também, e a ficha nova do mesmo item não se mistura", () => {
    const stored = addLine([], "acai", 1, "", ["m1-trad", "m2-trad"]);
    saveDraft("s", "acai", stored[0].key, draft());
    expect(text(open("acai", stored, stored[0].key))).toMatch(/Continuamos.*Desfazer mudanças.*Zero, Granola/);
    expect(text(open("acai"))).not.toContain("Continuamos");
  });
  it("a loja diminuiu quantos vêm: abre no que existe", () => {
    saveDraft("s", "acai", null, draft({ at: 5, seen: [0, 5], picked: {} }));
    expect(text(open("acai"))).toContain("2 de 2");
  });
  it("entrou na sacola: o rascunho daquele item sai", () => {
    saveDraft("s", "acai", null, draft());
    saveDraft("s", "tres", null, draft());
    dropDraft("s", "acai");
    expect([readDraft("s", "acai", null), readDraft("s", "tres", null)?.at]).toEqual([null, 1]);
  });
});

describe("sacola", () => {
  const line = (stored: StoredLine[]) => {
    const l = resolveLines(stored, all)[0];
    return renderToStaticMarkup(createElement(CartLineRow, { line: l, product: all.get(l.productId), onQty: vi.fn(), onEdit: vi.fn(), onNote: vi.fn() }));
  };
  it("uma linha por unidade, até a que ficou sem escolha, e Editar no lugar da observação", () => {
    const h = line(addLine([], "tres", 1, "", ["m1-gra", "m1-mor", "m3-mor"]));
    expect(text(h)).toMatch(/Pastel 1: Granola, Morango\s+Pastel 2: sem escolhas\s+Pastel 3: Morango/);
    expect(h).toContain('aria-label="Editar Kit 3 pastéis"');
  });
  it("combo ligado: o que vem, cada um e o resto", () => {
    const c = steps("casal");
    const pick = (i: number, k: number) => c[i].groups[0].choices[k].id;
    const { units, before, after } = chosenRows(resolveLines(addLine([], "casal", 1, "", [pick(0, 0), pick(1, 0), pick(2, 1), "cx2"]), all)[0].chosen, all.get("casal")!.options)!;
    expect(before).toBe("1× X-Burguer, 2× Refrigerante");
    expect(units).toEqual([{ name: "X-Burguer", text: "Granola" }, { name: "Refrigerante 1", text: "Tradicional" }, { name: "Refrigerante 2", text: "Zero" }]);
    expect(after).toBe("Separado");
  });
  it("o jeito de montar mudou: pede para escolher de novo, sem dizer que ficou sem escolha", () => {
    const t = text(line(addLine([], "acai", 1, "", ["zero"])));
    expect(t).toContain("O jeito de montar mudou.");
    expect(t).toContain("Escolher de novo");
    expect(t).not.toContain("sem escolhas");
    expect(t).not.toContain("outra opção");
  });
  it("item comum: a linha de sempre", () => {
    const t = text(line(addLine([], "comum", 1, "", ["trad", "gra"])));
    expect(t).toContain("Tradicional, Granola");
    expect(t).toContain("Observação");
  });
});
