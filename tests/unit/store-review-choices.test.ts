/** Revisão da loja: combo montado uma vez só, escolha repetida e combo escrito na descrição. */
import { describe, expect, it } from "vitest";
import type { OptionGroup } from "@/lib/cart";
import type { SaleRow } from "@/lib/combo";
import { choicePoints, repeatedChoices, writtenCombos, type ChoicePoints } from "@/lib/store-review/choices";
import { reviewStore, type ReviewFacts } from "@/lib/store-review/rules";

let n = 0;
const group = (name: string, over: Partial<OptionGroup> = {}): OptionGroup => ({ id: `g${++n}`, name, min: 0, max: 1, choices: [{ id: `a${n}`, name: "Um", price: 0 }, { id: `b${n}`, name: "Dois", price: 0 }], ...over });
const row = (name: string, over: Partial<SaleRow> = {}): SaleRow => ({
  id: `p${++n}`, name, description: "", price: 2000, promoPrice: null, priceType: "FIXED", available: true, stock: null, leadTimeDays: null, requiresPrescription: false, measure: null, options: [], questions: [], comboItems: [], build: null, saleHours: null, course: null, ...over,
});

describe("escolha repetida", () => {
  const names = (options: unknown, over: Partial<SaleRow> = {}) => repeatedChoices([row("Açaí", { options: options as never, ...over })]).map((r) => [r.group, r.times, r.both]);
  it("dois grupos com o mesmo nome, sem ligar para acento e letra grande", () => {
    expect(names([group("Sabor", { min: 1 }), group("sabor ", { min: 1 })])).toEqual([["Sabor", 2, true]]);
    expect(names([group("Opções"), group("Tamanho"), group("Opcoes"), group("opções")])).toEqual([["Opções", 3, false]]);
    // um obrigatório só não obriga a escolher duas vezes
    expect(names([group("Sabor", { min: 1 }), group("Sabor")])).toEqual([["Sabor", 2, false]]);
  });
  it("nomes diferentes, item fora da venda e opção ilegível ficam como estão", () => {
    expect(names([group("Sabor 1"), group("Sabor 2")])).toEqual([]);
    expect(names([group("Sabor do 1º açaí"), group("Sabor do 2º açaí")])).toEqual([]);
    expect(names([group("Sabor"), group("Sabor")], { available: false })).toEqual([]);
    expect(names("lixo")).toEqual([]);
  });
  it("o pior vem primeiro", () => {
    const rows = [row("A", { options: [group("Cor"), group("Cor")] as never }), row("B", { options: [group("Sabor", { min: 1 }), group("Sabor", { min: 1 })] as never })];
    expect(repeatedChoices(rows).map((r) => r.name)).toEqual(["B", "A"]);
  });
});

describe("combo escrito só na descrição", () => {
  const burger = row("X-Burguer", { options: [group("Ponto da carne", { min: 1 })] as never });
  const soda = row("Refrigerante lata", { description: "Sabores: cola, guaraná e uva" });
  const fries = row("Batata frita");
  const juice = row("Suco de laranja");
  const menu = [burger, soda, fries, juice];
  const found = (name: string, description: string, over: Partial<SaleRow> = {}) => writtenCombos([...menu, row(name, { description, ...over })], "food").map((c) => [c.name, c.items]);
  it.each([
    ["Combo da casa", "1x X-Burguer + 1x refri lata"], ["Combo da casa", "1 X-Burguer, 1 Refrigerante lata"], ["Combo da casa", "Vem com:\n1x X-Burguer\n1x Refrigerante lata"],
    ["Combo da casa", "X-burguer e refrigerante lata"], ["Combo X-Burguer + Refri lata", ""], ["Promo do dia", "2x X-Burguers + 1x refri lata"],
  ])("%s: %s", (name, description) => expect(found(name, description)).toEqual([[name, ["X-Burguer", "Refrigerante lata"]]]));
  it("dois do mesmo item também", () => expect(found("Combo dupla", "2x X-Burguer")).toEqual([["Combo dupla", ["X-Burguer"]]]));
  it.each<[string, string, string, Partial<SaleRow>]>([
    ["nenhum dos itens tem escolha", "Combo leve", "1x Batata frita + 1x Suco de laranja", {}],
    ["só um está no cardápio", "Combo da casa", "1x X-Burguer + 1x sorvete", {}],
    ["já é combo ligado", "Combo da casa", "1x X-Burguer + 1x refri lata", { comboItems: [{ productId: "x", qty: 2 }] as never }],
    ["a loja já colocou as escolhas", "Combo da casa", "1x X-Burguer + 1x refri lata", { options: [group("Bebida")] as never }],
    ["só fala dos outros itens", "Molho da casa", "Combina com X-Burguer e batata frita", {}],
    ["fora da venda", "Combo da casa", "1x X-Burguer + 1x refri lata", { available: false }],
    ["sob orçamento", "Combo festa", "1x X-Burguer + 1x refri lata", { priceType: "QUOTE" }],
  ])("nada quando %s", (_w, name, description, over) => expect(found(name, description, over)).toEqual([]));
  it("item que não entra em combo não é sugerido", () => {
    const heavy = [row("X-Burguer", { options: [group("Ponto")] as never, leadTimeDays: 2 }), soda, row("Combo da casa", { description: "1x X-Burguer + 1x refri lata" })];
    expect(writtenCombos(heavy, "food")).toEqual([]);
  });
  it("serviço não tem combo de produtos", () => expect(writtenCombos([...menu, row("Combo da casa", { description: "1x X-Burguer + 1x refri lata" })], "service")).toEqual([]));
});

const store: ReviewFacts["store"] = {
  status: "ACTIVE", offersServices: false, serviceKind: null, name: "Açaí da Praça", tagline: "", description: "Açaí feito na hora, todos os dias.", tags: "", categoryOther: null,
  logoUrl: "/l.jpg", coverUrl: "/c.jpg", whatsapp: "18999990000", phone: null, openingHours: JSON.stringify({ "1": [["08:00", "18:00"]] }), catalogOnRequest: false, sellsVehicles: false,
  acceptingOrders: true, pausedUntil: null, deliveryAvailable: false, pickupAvailable: true, deliveryFee: null, deliveryZones: [], deliveryZonesOnly: false, payments: "PIX,CARD,CASH", pixKey: null, category: { slug: "acai-e-doces" },
};
const NOW = new Date("2026-12-29T15:00:00Z");
const facts = (choices?: Partial<ChoicePoints>, problems = 0): ReviewFacts => ({
  store, problems, vehicles: 0, works: 0, extraCategory: null, now: NOW,
  items: [{ name: "Item", section: "Açaí", description: "", image: "/f.jpg", available: true, stuck: false, receipt: false, course: false, quote: false, updatedAt: NOW }],
  ...(choices ? { choices: { once: [], repeated: [], written: [], ...choices } } : {}),
});
const run = (...a: Parameters<typeof facts>) => reviewStore(facts(...a)).findings;

describe("os pontos da revisão", () => {
  it("combo montado uma vez só: diz o nome e abre o item", () => {
    expect(run({ once: [{ id: "x1", name: "Combo 2 açaís", units: 2 }] })).toEqual([
      { id: "combo-uma-vez", weight: "hurts", title: "“Combo 2 açaís” é montado uma vez só", why: "Vêm 2, mas o cliente escolhe uma vez, e você não sabe o que vai em cada um.", label: "Abrir o item", href: "/painel/produtos/x1#opcoes" },
    ]);
  });
  it("vários viram um ponto só, e o botão leva para arrumar todos", () => {
    const [f, ...rest] = run({ once: [{ id: "x1", name: "Combo 2 açaís", units: 2 }, { id: "x2", name: "Kit 3 pizzas", units: 3 }, { id: "x3", name: "Dupla de pastel", units: 2 }] });
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ title: "3 combos são montados uma vez só", href: "/painel/produtos/conferir" });
    expect(f.why).toContain("Combo 2 açaís, Kit 3 pizzas e mais 1");
  });
  it("escolha repetida: obrigatória duas vezes é dita", () => {
    const one = { id: "x1", name: "Açaí 500 ml", group: "Sabor", times: 2, both: true };
    expect(run({ repeated: [one] })[0]).toEqual({ id: "escolha-repetida", weight: "hurts", title: "“Sabor” aparece 2 vezes em Açaí 500 ml", why: "O cliente é obrigado a escolher a mesma coisa de novo para conseguir pedir. Deixe uma só.", label: "Abrir o item", href: "/painel/produtos/x1#opcoes" });
    expect(run({ repeated: [{ ...one, both: false }] })[0].why).toBe("O cliente não sabe em qual delas escolher. Deixe uma só.");
    const [f] = run({ repeated: [one, { ...one, id: "x2", name: "Açaí 300 ml", both: false }] });
    expect(f).toMatchObject({ title: "2 itens com escolha repetida", label: "Abrir o primeiro", href: "/painel/produtos/x1#opcoes" });
    expect(f.why).toContain("Açaí 500 ml e Açaí 300 ml");
  });
  it("combo só na descrição é sugestão, e vem depois", () => {
    const list = run({ written: [{ id: "x9", name: "Combo da casa", items: ["X-Burguer", "Refrigerante lata"] }], repeated: [{ id: "x1", name: "Açaí", group: "Cor", times: 2, both: false }] });
    expect(list.map((f) => [f.id, f.weight])).toEqual([["escolha-repetida", "hurts"], ["combo-escrito", "better"]]);
    expect(list[1]).toMatchObject({ title: "“Combo da casa” está só escrito", href: "/painel/produtos/x9" });
    expect(list[1].why).toContain("X-Burguer e Refrigerante lata");
  });
  it("nada a dizer: conta os pontos olhados e não acusa; sem os dados, nem conta", () => {
    expect(run({})).toEqual([]);
    expect(reviewStore(facts({})).checked).toBe(reviewStore(facts()).checked + 3);
  });
  it("nome comprido é cortado", () => expect(run({ once: [{ id: "x", name: "Combo ".repeat(12), units: 2 }] })[0].title.length).toBeLessThan(70));
});

describe("choicePoints", () => {
  it("junta os três, e o repetido não aparece também como combo", () => {
    const twice = row("Combo 2 açaís", { options: [group("Sabor"), group("Sabor")] as never });
    const got = choicePoints([twice], "food", [{ id: twice.id, name: twice.name, units: 2 }, { id: "z", name: "Combo 2 pizzas", units: 2 }]);
    expect(got.repeated.map((r) => r.id)).toEqual([twice.id]);
    expect(got.once.map((r) => r.id)).toEqual(["z"]);
  });
});
