/** "Vem mais de um?" no cadastro: o que a tela guarda, a sugestão, o aviso quando não vale e o grupo repetido. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";
import type { OptionGroup } from "@/lib/cart";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));

import { repeatedGroups, toDraft, toggleLink, type LibraryGroup } from "@/components/painel/addon-draft";
import { NO_CHOICE, buildWire, dearest, readBuild, turnBuild, whyNoBuild } from "@/components/painel/charge/build";
import { twinOf, type BoardItem } from "@/components/painel/addons/items-sheet";
import { applyFix, checkHere, checkInput, itemKey, type FormItem } from "@/components/painel/charge/check";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
import { ComboEditor } from "@/components/painel/product-combo";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import type { StoreKind } from "@/lib/verticals";

const sabor: OptionGroup = { id: "g1", name: "Sabor", min: 1, max: 1, choices: [{ id: "a", name: "Morango", price: 0 }, { id: "b", name: "Banana", price: 0 }] };
const item = { name: "Combo 2 açaís", description: "", options: [sabor], measure: null, priceType: "FIXED", comboItems: [], course: null, requiresPrescription: false };

describe("o que a tela guarda", () => {
  it("abre o que está gravado e manda só quando está ligado", () => {
    expect(readBuild(null)).toEqual({ on: false, units: 2, name: "" });
    expect(readBuild({ units: 3, name: "Pizza" })).toEqual({ on: true, units: 3, name: "Pizza" });
    expect(readBuild({ units: 40 }).on).toBe(false);
    expect(buildWire({ on: true, units: 3, name: "  Mini   pizza " })).toEqual({ units: 3, name: "Mini pizza" });
    expect(buildWire({ on: false, units: 3, name: "Pizza" })).toBeNull();
  });
  it("ligar já preenche a quantidade e o nome; o que a loja escreveu fica", () => {
    expect(turnBuild(readBuild(null), item)).toEqual({ on: true, units: 2, name: "Açaí" });
    expect(turnBuild(readBuild(null), { ...item, name: "Dupla de pastel" })).toMatchObject({ units: 2, name: "Pastel" });
    expect(turnBuild(readBuild(null), { ...item, name: "Açaí família" })).toMatchObject({ units: 2, name: "Açaí" });
    // sem nada para ler, o campo fica em branco para a loja escrever
    expect(turnBuild(readBuild(null), { ...item, name: "Promoção de verão" })).toMatchObject({ units: 2, name: "" });
    expect(turnBuild({ on: false, units: 4, name: "Copo" }, item)).toEqual({ on: true, units: 4, name: "Copo" });
  });
});

describe("por que não vale", () => {
  it("diz o motivo de cada caso, e nada quando vale", () => {
    expect(whyNoBuild(item, "food")).toBeNull();
    expect(whyNoBuild({ ...item, options: [] }, "food")).toBe(NO_CHOICE);
    expect(whyNoBuild({ ...item, measure: { unit: "kg" } }, "food")).toContain("quantidade");
    expect(whyNoBuild({ ...item, options: [{ ...sabor, role: "pack" }] }, "food")).toContain("quantidade");
    expect(whyNoBuild({ ...item, priceType: "QUOTE" }, "food")).toContain("orçamento");
    expect(whyNoBuild({ ...item, comboItems: [{ productId: "x", qty: 2 }] }, "food")).toContain("combo");
    expect(whyNoBuild({ ...item, requiresPrescription: true }, "retail")).toContain("receita");
    expect(whyNoBuild(item, "service")).toContain("Serviço");
    expect(whyNoBuild({ ...item, course: {} }, "food")).toContain("Curso");
  });
  it("sabor com preço próprio: o conjunto mais caro soma a diferença em cada um", () => {
    const flavor: OptionGroup = { ...sabor, role: "flavor", choices: [{ id: "a", name: "Morango", price: 0 }, { id: "b", name: "Nutella", price: 500 }] };
    expect(dearest(2500, [flavor], 2)).toEqual({ name: "Nutella", low: 2500, total: 3500 });
    expect(dearest(2500, [sabor], 2)).toBeNull();
    expect(dearest(0, [flavor], 2)).toEqual({ name: "Nutella", low: 0, total: 1000 });
  });
});

const NEW: ProductFormData = { id: "p1", name: "Combo 2 açaís", description: "", price: 2500, promoPrice: null, imageUrl: null, section: "Açaí", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [sabor] };
const render = (product: Partial<ProductFormData> = {}, kind: StoreKind = "food", slug = "acai-e-doces", more: object = {}) =>
  renderToStaticMarkup(
    createElement(ProductForm, { product: { ...NEW, ...product }, sections: ["Açaí"], category: { slug, icon: "" }, kind, trade: chargeTrade({ categorySlug: slug, offersServices: kind === "service" }), live: true, action: async () => null, ...more }),
  );
const plain = (html: string) => html.replace(/<!-- -->/g, "").replaceAll("\u00a0", " ");
const sent = (html: string) => /name="build" value="([^"]*)"/.exec(html)?.[1].replaceAll("&quot;", '"');

describe("no formulário", () => {
  it("pelo nome, pergunta se liga; nunca liga sozinho", () => {
    const html = plain(render());
    expect(html).toContain("Vêm 2 açaís? Deixe o cliente montar cada um.");
    expect(html).toContain("Agora não");
    expect(sent(html)).toBe("");
  });
  it("sem palpite, a chave fica desligada; sem escolhas, nem aparece", () => {
    const html = plain(render({ name: "Açaí 500 ml" }));
    expect(html).toContain("Vem mais de um?");
    expect(html).not.toContain("Deixe o cliente montar");
    expect(plain(render({ name: "Açaí 500 ml", options: [] }))).not.toContain("Vem mais de um?");
    expect(plain(render({}, "service", "beleza"))).not.toContain("Vem mais de um?");
  });
  it("ligado: quantos vêm, o nome, o que o cliente vê e o preço do conjunto", () => {
    const html = plain(render({ build: { units: 3, name: "Açaí" } }));
    for (const t of ["Quantos vêm", "Nome de cada um", 'value="Açaí"', "Açaí 1, Açaí 2, Açaí 3", "R$ 25,00"]) expect(html, t).toContain(t);
    expect(html).not.toContain("Deixe o cliente montar");
    expect(JSON.parse(sent(html)!)).toEqual({ units: 3, name: "Açaí" });
  });
  it("gravado num item que deixou de aceitar: explica e não manda", () => {
    const build = { units: 2, name: "Açaí" };
    const kg = plain(render({ build, measure: { unit: "kg", min: 1000, step: 500, weigh: true } }));
    expect(kg).toContain("“Vem mais de um” sai deste item ao salvar");
    expect(sent(kg)).toBe("");
    const none = plain(render({ build, options: [] }));
    expect(none).toContain(NO_CHOICE);
    expect(sent(none)).toBe("");
    const combo = plain(render({ build, comboItems: [{ productId: "x", qty: 2 }] }, "food", "acai-e-doces", { comboChoices: [{ id: "x", name: "Açaí 300 ml", price: 1500, section: "Açaí", picks: true }] }));
    expect(combo.match(/sai deste item ao salvar/g)).toHaveLength(1);
    expect(sent(combo)).toBe("");
  });
});

describe("conferente", () => {
  const form = { ...emptyCharge("sweets", "fixed") };
  form.fixed = { ...form.fixed, price: "25,00" };
  const now: FormItem = { name: "Combo 2 açaís", description: "", wire: chargeWire(form, "sweets"), rest: [sabor], questions: [] };
  it("ligado, ou depois do “Agora não”, não pergunta de novo", () => {
    expect(checkHere(now, "sweets")?.verdict).toMatchObject({ ok: false, fix: { build: { units: 2 } } });
    expect(checkHere({ ...now, single: true }, "sweets")?.verdict.ok).toBe(true);
    expect(checkHere({ ...now, build: { units: 2, name: "Açaí" } }, "sweets")?.verdict.ok).toBe(true);
    expect(itemKey({ ...now, build: { units: 2, name: "Açaí" } })).not.toBe(itemKey(now));
    expect(JSON.parse(checkInput({ ...now, build: { units: 2, name: "Açaí" } }).build!)).toEqual({ units: 2, name: "Açaí" });
  });
  it("“Arrumar para mim” liga; o conserto para outro jeito de cobrar desliga", () => {
    const screen = { form, rest: [sabor], options: [sabor], questions: [] };
    expect(applyFix(screen, { mode: "fixed", build: { units: 2, name: "Açaí" } }, "sweets", now.name).build).toEqual({ units: 2, name: "Açaí" });
    expect(applyFix({ ...screen, build: { units: 2, name: "Açaí" } }, { mode: "quote" }, "sweets", now.name).build).toBeNull();
  });
});

describe("combo de itens ligados", () => {
  const choices = [{ id: "x", name: "Açaí 300 ml", price: 1500, section: "Açaí", picks: true }, { id: "y", name: "Água", price: 300, section: "Bebidas" }];
  const editor = (value: { productId: string; qty: number }[]) => plain(renderToStaticMarkup(createElement(ComboEditor, { choices, value, onChange: () => {}, price: 2500 })));
  it("diz que o cliente monta cada um quando o produto tem escolhas", () => {
    expect(editor([{ productId: "x", qty: 2 }, { productId: "y", qty: 1 }]).match(/O cliente monta cada um/g)).toHaveLength(1);
    expect(editor([{ productId: "x", qty: 1 }, { productId: "y", qty: 1 }])).toContain("O cliente monta este");
    expect(editor([{ productId: "y", qty: 2 }])).not.toContain("O cliente monta");
  });
});

describe("grupo repetido", () => {
  const lib = (id: string, name: string): LibraryGroup => ({ id, name, min: 0, max: 1, rev: 1, productIds: [], choices: [{ id: `${id}1`, name: "Bacon", price: 0 }] });
  const draft = (list: OptionGroup[]) => toDraft(list, list);
  const more: OptionGroup = { ...sabor, id: "g2", name: " SABOR ", choices: ["Morango", "Banana", "Uva"].map((name, i) => ({ id: `m${i}`, name, price: 0 })) };
  it("acha sem ligar para acento e maiúscula, e diz qual sai", () => {
    expect(repeatedGroups(draft([sabor]), [])).toEqual([]);
    expect(repeatedGroups(draft([sabor, more]), [])).toEqual([{ name: "Sabor", times: 2, price: false, drop: "g1", label: "Tirar o de 2 opções" }]);
    expect(repeatedGroups(draft([sabor, { ...sabor, id: "g3" }]), [])).toMatchObject([{ drop: "g3", label: "Tirar o segundo" }]);
    // o que está vazio não é salvo: não conta
    expect(repeatedGroups([...draft([sabor]), { id: "n", name: "Sabor", min: 0, max: 1, choices: [] }], [])).toEqual([]);
  });
  it("com o da loja, sai o que é só do item; dois da loja, desmarca um", () => {
    const L = [lib("l1", "Sabor"), lib("l2", "sabor")];
    const both = toggleLink(draft([more]), "l1", true);
    expect(repeatedGroups(both, L)).toMatchObject([{ drop: "g2", label: "Tirar o que é só deste item" }]);
    expect(repeatedGroups(toggleLink(toggleLink([], "l1", true), "l2", true), L)).toMatchObject([{ times: 2, drop: "l2" }]);
    expect(repeatedGroups(toggleLink(both, "l1", false), L)).toEqual([]);
  });
  it("conta também a pergunta do preço por sabor", () => {
    expect(repeatedGroups(draft([sabor]), [], "sabor")).toMatchObject([{ times: 2, price: true, drop: "g1" }]);
  });
  it("aparece no formulário e não impede salvar", () => {
    const html = plain(render({ options: [sabor, { ...more, name: "Sabor" }] }));
    expect(html.replace(/<[^>]+>/g, "")).toContain("Sabor aparece 2 vezes. O cliente responde duas vezes.");
    expect(html).toContain("Tirar o de 2 opções");
  });
  it("nos Adicionais, diz o que o item já tem com o mesmo nome", () => {
    const view = (id: string, name: string, productIds: string[] = []) => ({ ...lib(id, name), productIds, short: false });
    const p = (over: Partial<BoardItem>): BoardItem => ({ id: "p", name: "Açaí", section: "", available: true, imageUrl: null, full: false, own: [], priced: [], emoji: "", sortOrder: 0, ...over });
    const g = view("l1", "Sabor");
    expect(twinOf(p({}), g, [g, view("l2", "Molhos", ["p"])])).toBeNull();
    expect(twinOf(p({}), g, [g, view("l2", "sabor", ["p"])])).toBe("shared");
    expect(twinOf(p({ own: [{ id: "m", name: "SABOR", choices: [] }] }), g, [g])).toBe("own");
    expect(twinOf(p({ priced: ["Sabor"] }), g, [g])).toBe("priced");
  });
});
