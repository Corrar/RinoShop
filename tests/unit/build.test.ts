/** Item que vem mais de um: o que é gravado, onde vale e o palpite pelo nome. */
import { describe, expect, it } from "vitest";
import { BUILD_MAX, buildFits, buildOf, guessBuild, parseBuild, suggestBuild, unitName, unitNames, type BuildItem } from "@/lib/build";

const group = (name: string, min = 0, max = 3, id = name.toLowerCase().replace(/\W/g, "")) => ({ id, name, min, max, choices: [1, 2, 3].map((n) => ({ id: `${id}${n}`, name: `Opção ${n}`, price: 0 })) });
const item = (over: Partial<BuildItem> = {}): BuildItem => ({ name: "Combo 2 açaís", description: "", options: [group("Adicionais")], measure: null, priceType: "FIXED", comboItems: [], course: null, requiresPrescription: false, ...over });

describe("parseBuild", () => {
  it("lê o que está certo e limpa o nome", () => {
    expect(parseBuild({ units: 2, name: "  Açaí \n tradicional " })).toEqual({ units: 2, name: "Açaí tradicional" });
    expect(parseBuild({ units: BUILD_MAX })).toEqual({ units: 6, name: "" });
    expect(parseBuild({ units: 3, name: "x".repeat(50) })!.name).toHaveLength(30);
    expect(parseBuild({ units: 3, name: 7 })).toEqual({ units: 3, name: "" });
  });
  it("o resto é item comum", () => {
    for (const raw of [null, undefined, "2", 2, [], {}, { units: 1 }, { units: 7 }, { units: 2.5 }, { units: "2" }, [{ units: 2 }]]) expect(parseBuild(raw)).toBeNull();
  });
});

describe("buildFits", () => {
  it("vale com grupo de escolha ou com sabores escritos na descrição", () => {
    expect(buildFits(item(), "food")).toBe(true);
    expect(buildFits(item({ options: [] }), "food")).toBe(false);
    expect(buildFits(item({ options: [], description: "Sabores: morango, uva e banana" }), "food")).toBe(true);
    // sem lista a pergunta é uma só: não há o que montar
    expect(buildFits(item({ options: [], description: "Consulte os sabores" }), "food")).toBe(false);
  });
  it("não vale com o que já se vende de outro jeito", () => {
    const pack = { id: "q", name: "Quantidade", role: "pack", choices: [{ id: "c", name: "Cento", price: 0 }] };
    for (const over of [
      { comboItems: [{ productId: "a", qty: 2 }] }, { measure: { unit: "kg", min: 1000, step: 500, weigh: true } }, { options: [pack, group("Sabor")] },
      { priceType: "QUOTE" }, { course: { format: "CLASS" } }, { requiresPrescription: true },
    ] as Partial<BuildItem>[]) {
      expect(buildFits(item(over), "food"), JSON.stringify(over)).toBe(false);
      expect(buildOf({ ...item(over), build: { units: 2, name: "Açaí" } }, "food")).toBeNull();
    }
    expect(buildFits(item(), "service")).toBe(false);
    expect(buildFits(item({ priceType: "FROM" }), "food")).toBe(true);
    expect(buildOf({ ...item(), build: { units: 2, name: "Açaí" } }, "food")).toEqual({ units: 2, name: "Açaí" });
  });
});

describe("guessBuild", () => {
  const yes: [string, number, string][] = [
    ["Combo 2 açaís", 2, "Açaí"],
    ["COMBO 2 AÇAÍS", 2, "Açaí"],
    ["Combo 2 acais", 2, "Açaí"],
    ["Combo 2 açaí 500 ml", 2, "Açaí"],
    ["combo de dois açaís 330 ml", 2, "Açaí"],
    ["2 açaís 500ml", 2, "Açaí"],
    ["500 ml: 2 açaís", 2, "Açaí"],
    ["dupla de açaí", 2, "Açaí"],
    ["Trio de pastéis", 3, "Pastel"],
    ["kit 3 pizzas", 3, "Pizza"],
    ["casal: 2 lanches", 2, "Lanche"],
    ["Combo casal - 2 lanches + batata", 2, "Lanche"],
    ["leve 2 açaís", 2, "Açaí"],
    ["Leve 3 e pague 2 pizzas", 3, "Pizza"],
    ["açaí em dobro", 2, "Açaí"],
    ["Açaí 500 ml em dobro", 2, "Açaí"],
    ["2x açaí", 2, "Açaí"],
    ["2 x açaí 300ml", 2, "Açaí"],
    ["2x X-Tudo", 2, "X-tudo"],
    ["2 X-Burguers", 2, "X-burguer"],
    ["Combo 4 pastéis", 4, "Pastel"],
    ["Combo 6 pães", 6, "Pão"],
    ["Combo dois hambúrgueres", 2, "Hambúrguer"],
    ["Combo 2 hot dogs", 2, "Hot dog"],
    ["Promoção 3 cachorros quentes", 3, "Cachorro quente"],
    ["Combo família 2 pizzas grandes + guaraná 2 L", 2, "Pizza"],
    ["Combo açaí 2 copos", 2, "Copo"],
    ["Combo 2 pessoas: 2 marmitas", 2, "Marmita"],
    ["Kit 3 camisetas", 3, "Camiseta"],
    ["3 mini pizzas", 3, "Pizza"],
  ];
  it.each(yes)("%s → %i × %s", (name, units, unit) => expect(guessBuild({ name })).toEqual({ units, name: unit }));

  it.each([
    "Guaraná 2 L", "Refrigerante 2 litros", "3 queijos", "Crepe 2 queijos", "Pizza 4 queijos", "Pizza 2 sabores", "X-tudo 2 carnes", "Açaí 500 ml", "Serve 2 pessoas",
    "caixa com 9 brigadeiros", "10 coxinhas", "Combo 1 açaí + 1 suco", "Açaí", "Combo", "Combo 2", "Combo 2 - X-Burguer", "Combo 2 X-Salada + batata", "Combo X-tudo 2 hambúrgueres",
    "Pizza 1/2 calabresa 1/2 queijo", "Dois amores", "Bolo 3 andares", "Bolo 3 leites", "Pizza com queijo em dobro", "Terça em dobro", "Trio de Natal", "Combo 3 em 1", "Combo 7 pizzas",
    "Par de meias", "Marmita com 2 ovos", "Combo família 4 pessoas", "Açaí 3 adicionais", "X-burguer duplo", "Coca 2L", "7 Belo", "Kit festa 50 pessoas", "Corte + barba", "Caixa 6 brigadeiros", "",
  ])("%s não vem mais de um", (name) => expect(guessBuild({ name })).toBeNull());

  it("lê a descrição quando o nome não diz", () => {
    const d = (name: string, description: string) => guessBuild({ name, description });
    expect(d("Combo casal", "Vem 2 açaís de 300 ml")).toEqual({ units: 2, name: "Açaí" });
    expect(d("Combo da casa", "Delicioso!\n2 lanches + batata")).toEqual({ units: 2, name: "Lanche" });
    expect(d("Açaí promocional", "São dois açaís de 330 ml cada.")).toEqual({ units: 2, name: "Açaí" });
    // recheio, bebida e aviso não são unidades
    expect(d("X-tudo", "2 hambúrgueres, queijo e bacon")).toBeNull();
    expect(d("Combo X-tudo", "Vem 2 hambúrgueres e bacon")).toBeNull();
    expect(d("Açaí 500 ml", "Vem 3 adicionais")).toBeNull();
    expect(d("Marmita", "Arroz, feijão, 2 ovos")).toBeNull();
    expect(d("Pizza grande", "Serve 2 pessoas. Pedido mínimo 2 pizzas")).toBeNull();
    expect(d("10 coxinhas", "Vem 2 copos")).toBeNull();
    expect(d("Combo 1 açaí", "2 copos")).toBeNull();
  });
  it("a loja que já separou os grupos não precisa de palpite", () => {
    const with_ = (...options: unknown[]) => guessBuild({ name: "Combo 2 açaís", options });
    expect(with_(group("Sabor"), group("Adicionais"))).not.toBeNull();
    expect(with_(group("Sabor 1"), group("Sabor 2"))).toBeNull();
    expect(with_(group("Açaí 1: sabor", 0, 1, "a"), group("Açaí 2: sabor", 0, 1, "b"))).toBeNull();
    expect(with_(group("Sabor do 1º açaí", 0, 1, "a"), group("Sabor do 2º açaí", 0, 1, "b"))).toBeNull();
    expect(with_(group("Escolha os sabores", 2, 2))).toBeNull();
    expect(with_({ id: "q", name: "Quantidade", role: "pack", choices: [{ id: "c", name: "Cento", price: 0 }] })).toBeNull();
  });
  it("suggestBuild só sugere onde dá para ligar e ainda está desligado", () => {
    expect(suggestBuild(item(), "food")).toEqual({ units: 2, name: "Açaí" });
    expect(suggestBuild({ ...item(), build: { units: 3, name: "" } }, "food")).toBeNull();
    expect(suggestBuild(item({ options: [] }), "food")).toBeNull();
    expect(suggestBuild(item(), "service")).toBeNull();
  });
});

describe("nome das unidades", () => {
  it("o que a loja escreveu, o que o nome diz ou Unidade", () => {
    expect(unitName({ name: "Copo" }, "Combo 2 açaís")).toBe("Copo");
    expect(unitName({ name: " " }, "Combo 2 açaís")).toBe("Açaí");
    expect(unitName({ name: "" }, "Combo casal de pizza")).toBe("Pizza");
    expect(unitName({ name: "" }, "Oferta da semana")).toBe("Unidade");
    expect(unitNames({ units: 3, name: "" }, "Kit 3 pizzas")).toEqual(["Pizza 1", "Pizza 2", "Pizza 3"]);
  });
});
