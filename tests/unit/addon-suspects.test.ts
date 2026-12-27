import { describe, expect, it } from "vitest";
import { addonSuspects, looksLikeAddon, looseAddons, plainAddonName, type SuspectProduct } from "@/lib/addon-suspects";

let n = 0;
const p = (name: string, section: string, price: number, over: Partial<SuspectProduct> = {}): SuspectProduct => ({ id: `p${n++}`, name, section, price, ...over });

describe("plainAddonName", () => {
  it.each([
    ["Adicional frango desfiado", "Frango desfiado"],
    ["ADICIONAL DE bacon", "Bacon"],
    ["Adicional: ovo", "Ovo"],
    ["Acréscimo de queijo", "Queijo"],
    ["Bacon (adicional)", "Bacon"],
    ["Bacon adicional", "Bacon"],
    ["Extra de cheddar", "Cheddar"],
    ["+ Requeijão", "Requeijão"],
    ["Extra forte", "Extra forte"],
    ["Adicional", "Adicional"],
    ["dobro", "Dobro"],
  ])("%s -> %s", (a, b) => expect(plainAddonName(a)).toBe(b));
});

describe("looksLikeAddon", () => {
  it("só com a palavra na seção ou no nome", () => {
    expect(looksLikeAddon({ name: "Bacon", section: "Adicionais" })).toBe(true);
    expect(looksLikeAddon({ name: "Adicional de bacon", section: "Lanches" })).toBe(true);
    expect(looksLikeAddon({ name: "Requeijão", section: "Bordas recheadas" })).toBe(true);
    expect(looksLikeAddon({ name: "Bacon", section: "Porções" })).toBe(false);
    expect(looksLikeAddon({ name: "Azeite extra virgem", section: "Mercearia" })).toBe(false);
    expect(looksLikeAddon({ name: "Refrigerante", section: "Adicionais e bebidas" })).toBe(false);
  });
  it("fora da comida, extras e bordas são produto", () => {
    expect(looksLikeAddon({ name: "Fita", section: "Bordas" }, "retail")).toBe(false);
    expect(looksLikeAddon({ name: "Camisa", section: "Extras" }, "fashion")).toBe(false);
    expect(looksLikeAddon({ name: "Hora adicional", section: "Serviços" }, "service")).toBe(true);
  });
});

describe("borda e turbine", () => {
  it.each(["Bordas", "Borda recheada", "Turbine seu lanche", "Para turbinar", "Escolha a sua borda", "Sabores de borda", "Extras"])("%s é título de adicionais", (section) => expect(looksLikeAddon({ name: "Cheddar", section })).toBe(true));
  it.each(["Pizzas com borda recheada", "Pizzas de borda", "Pizzas sem borda", "Hambúrgueres turbinados", "Pizzas com extras"])("%s é seção de prato", (section) => expect(looksLikeAddon({ name: "Calabresa", section })).toBe(false));
  it("com preço de prato não é adicional, e o prato da seção não é o único a receber", () => {
    const dish = p("X-Um", "Lanches", 3000);
    expect(addonSuspects([dish, p("Calabresa", "Borda recheada", 6000)], "food")).toBeNull();
    const s = addonSuspects([dish, p("Cheddar", "Bordas", 800), p("Pizza de borda", "Bordas", 5000)], "food")!;
    expect(s.sets).toMatchObject([{ items: [{ name: "Cheddar" }], targets: [dish.id] }]);
  });
  it("muitos complementos baratos não fazem o Turbine parecer caro", () => {
    const list = [p("Açaí 300 ml", "Açaí", 1800), p("Açaí 500 ml", "Açaí", 2200), ...["Granola", "Banana", "Paçoca", "Mel"].map((x) => p(x, "Complementos", 200)), p("Creme de avelã", "Turbine", 500)];
    expect(addonSuspects(list, "food")).toMatchObject({ total: 1, sets: [{ name: "Turbine" }, { name: "Complementos", strong: false }] });
  });
  it("adicional com preço “a partir de” entra com os irmãos, com o preço que tem", () => {
    const list = [p("X-Um", "Lanches", 3000), p("Adicional bacon", "Adicionais", 400, { priceType: "FROM" }), p("Adicional ovo", "Adicionais", 250)];
    expect(addonSuspects(list, "food")!.sets).toMatchObject([{ items: [{ name: "Bacon", price: 400 }, { name: "Ovo", price: 250 }] }]);
  });
});

describe("addonSuspects", () => {
  const menu = () => [
    p("X-Um", "Lanches", 3000), p("X-Dois", "Lanches", 2800), p("Pastel", "Pastéis", 1200), p("Suco de uva", "Bebidas", 900), p("Vitamina", "Sucos e vitaminas", 900),
    ...["Bacon", "Ovo", "Milho"].map((x) => p(`Adicional ${x.toLowerCase()}`, "Adicionais", 300)),
    p("Cheddar", "Cremes e molhos", 350), p("Barbecue", "Cremes e molhos", 200),
  ];
  it("um conjunto por seção, com nome limpo e os itens de comida; o que pode ser fica à parte", () => {
    const list = menu();
    const s = addonSuspects(list, "food")!;
    expect(s.total).toBe(3);
    expect(s.sets.map((x) => [x.name, x.strong, x.items.map((i) => i.name)])).toEqual([["Adicionais", true, ["Bacon", "Ovo", "Milho"]], ["Cremes e molhos", false, ["Cheddar", "Barbecue"]]]);
    expect(s.sets[0].targets).toEqual(list.slice(0, 3).map((x) => x.id));
    expect(addonSuspects([...list].reverse(), "food")!.key).toBe(s.key);
    expect(addonSuspects(list.slice(0, -3), "food")!.key).not.toBe(s.key);
  });
  it("adicional no meio dos lanches vale nos lanches", () => {
    const list = [p("X-Um", "Lanches", 3000), p("Adicional de bacon", "Lanches", 400), p("Pastel", "Pastéis", 1200)];
    expect(addonSuspects(list, "food")!.sets).toMatchObject([{ name: "Adicionais", targets: [list[0].id] }]);
  });
  it("sem sinal forte não diz nada, nem quando não sobra item", () => {
    expect(addonSuspects([p("X-Um", "Lanches", 3000), p("Cheddar", "Molhos", 300)], "food")).toBeNull();
    expect(addonSuspects([p("Bacon", "Adicionais", 300)], "food")).toBeNull();
    expect(addonSuspects([p("Corte", "Cabelo", 5000), p("Escova", "Extras", 4000)], "service")).toBeNull();
  });
  it("prato na seção Extras é prato; por kg, combo e sob orçamento não viram escolha", () => {
    expect(addonSuspects([p("X-Um", "Lanches", 3000), p("Costela inteira", "Extras", 6000)], "food")).toBeNull();
    const odd = [p("Bacon", "Adicionais", 300, { priceType: "QUOTE" }), p("Queijo", "Adicionais", 300, { measure: { unit: "kg", min: 100, step: 100, weigh: false } }), p("Kit", "Adicionais", 300, { comboItems: [{ productId: "x", qty: 2 }] })];
    expect(addonSuspects([p("X-Um", "Lanches", 3000), ...odd], "food")).toBeNull();
  });
  it("mais de 20 vira outro grupo; serviço leva o tempo e a promoção é o preço de hoje", () => {
    const many = Array.from({ length: 23 }, (_, i) => p(`Item ${i}`, "Adicionais", 300));
    expect(addonSuspects([p("X-Um", "Lanches", 3000), ...many], "food")!.sets.map((s) => [s.name, s.items.length])).toEqual([["Adicionais", 20], ["Adicionais 2", 3]]);
    expect(addonSuspects([p("Banho", "Banho", 5000), p("Hidratação", "Adicionais", 3000, { promoPrice: 2500, durationMin: 30 })], "service")!.sets[0].items).toMatchObject([{ name: "Hidratação", price: 2500, minutes: 30 }]);
  });
});

describe("looseAddons", () => {
  const groups = [{ name: "Carnes", choices: [{ name: "Bacon", price: 400 }, { name: "Ovo", price: 250 }] }, { name: "Molhos", choices: [{ name: "Alho", price: 200 }] }, { name: "Bebida", choices: [{ name: "Cola lata", price: 600 }] }];
  it("acha pelo nome com seção de adicionais, seção com o nome do grupo ou mesmo preço (esses dois vêm desmarcados: podem se vender sozinhos)", () => {
    const list = [p("Adicional bacon", "Adicionais", 999), p("Alho", "Molhos", 150), p("Cola lata", "Bebidas", 600), p("Ovo", "Porções", 900), p("Pastel", "Adicionais", 400)];
    expect(looseAddons(list, groups, new Set()).map((x) => [x.name, x.group, x.marked])).toEqual([["Adicional bacon", "Carnes", true], ["Alho", "Molhos", false], ["Cola lata", "Bebida", false]]);
  });
  it("o que a própria lista atualiza continua produto", () => {
    const cola = p("Cola lata", "Bebidas", 600);
    expect(looseAddons([cola], groups, new Set([cola.id]))).toEqual([]);
  });
});
