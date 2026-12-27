import { describe, expect, it } from "vitest";
import { cleanPhotoItems, cleanPhotoReading, PHOTO_MAX_ROWS, validatePhotoRows, type PhotoRow } from "@/lib/product-photo/rows";

const item = (over: Record<string, unknown> = {}) => ({
  name: "X-Burger",
  price: "18,90",
  priceType: "FIXED",
  description: "",
  section: "Lanches",
  unsure: false,
  ...over,
});

const row = (over: Partial<PhotoRow> = {}): PhotoRow => ({
  key: "r0",
  name: "X-Burger",
  price: "18,90",
  priceType: "FIXED",
  description: "",
  section: "Lanches",
  unsure: false,
  ...over,
});

describe("cleanPhotoItems", () => {
  it("entende o preço escrito de jeitos diferentes", () => {
    const out = cleanPhotoItems([
      item({ name: "A1", price: "R$ 12" }),
      item({ name: "A2", price: "12.90" }),
      item({ name: "A3", price: "1.250,00" }),
      item({ name: "A4", price: "", priceType: "NONE" }),
      item({ name: "A5", price: "12,00", priceType: "NONE" }),
    ]);
    expect(out.map((r) => r.price)).toEqual(["12,00", "12,90", "1250,00", "", ""]);
    expect(out.every((r) => r.priceType === "FIXED")).toBe(true);
  });

  it("preço ilegível fica em branco e marcado para conferir", () => {
    const [r] = cleanPhotoItems([item({ price: "doze" })]);
    expect(r.price).toBe("");
    expect(r.unsure).toBe(true);
  });

  it("mantém 'a partir de' e a dúvida da IA", () => {
    const [r] = cleanPhotoItems([item({ priceType: "FROM", price: "30", unsure: true })]);
    expect(r).toMatchObject({ priceType: "FROM", price: "30,00", unsure: true });
  });

  it("limpa espaços, corta tamanhos e põe seção padrão", () => {
    const [r] = cleanPhotoItems([
      item({ name: `  Pão   de  ${"q".repeat(100)}`, description: "d".repeat(500), section: "   " }),
    ]);
    expect(r.name.startsWith("Pão de q")).toBe(true);
    expect(r.name).toHaveLength(80);
    expect(r.description).toHaveLength(400);
    expect(r.section).toBe("Cardápio");
    const [s] = cleanPhotoItems([item({ section: "s".repeat(60) })]);
    expect(s.section).toHaveLength(40);
  });

  it("descarta linha sem nome nem preço e junta repetidos (sem caixa e acento)", () => {
    const out = cleanPhotoItems([item({ name: "Pão de Queijo" }), item({ name: "x", price: "" }), item({ name: "pao de queijo", price: "9" })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ price: "18,90", alt: "9,00", unsure: true });
  });

  it("nome cortado na foto: a linha com preço fica, sem nome, para a loja completar", () => {
    const out = cleanPhotoItems([item({ name: "", price: "10" }), item({ name: "", price: "10" }), item({ name: " ", price: "11" })]);
    expect(out.map((r) => [r.name, r.price, r.unsure])).toEqual([["", "10,00", true], ["", "10,00", true], ["", "11,00", true]]);
    expect(validatePhotoRows(out).ok).toBe(false);
  });

  it("nome cortado e repetido na mesma foto são linhas diferentes", () => {
    const out = cleanPhotoItems([item({ name: "Pastel", price: "10", unsure: true }), item({ name: "Pastel", price: "10", unsure: true }), item({ name: "Pastel", price: "", unsure: true })]);
    expect(out.map((r) => [r.name, r.price])).toEqual([["Pastel", "10,00"], ["Pastel 2", "10,00"], ["Pastel 3", ""]]);
  });

  it("repetido sem preço legível marca o que ficou; o terceiro preço fica numa linha dele", () => {
    expect(cleanPhotoItems([item(), item({ price: "??" })])).toMatchObject([{ price: "18,90", unsure: true }]);
    const out = cleanPhotoItems(["5", "6", "7", "6"].map((price) => item({ price })));
    expect(out.map((r) => [r.name, r.price, r.alt, r.unsure])).toEqual([["X-Burger", "5,00", "6,00", true], ["X-Burger 2", "7,00", undefined, true]]);
  });

  it("junta o que só a segunda foto mostrava; sob consulta que ganhou preço usa o preço", () => {
    expect(cleanPhotoItems([item(), item({ description: "Pão e carne", serves: 2, promo: "15" })])[0]).toMatchObject({ description: "Pão e carne", serves: 2, promo: "15,00", unsure: false });
    expect(cleanPhotoItems([item({ price: "", priceType: "QUOTE" }), item()])[0]).toMatchObject({ price: "18,90", priceType: "FIXED", unsure: true });
  });

  it("o quadro Mais pedidos que repete um item fica marcado para olhar", () => {
    const out = cleanPhotoItems([item(), item({ section: "Mais pedidos", price: "17" }), item({ section: "Kids", price: "9" })]);
    expect(out.map((r) => [r.name, r.unsure])).toEqual([["X-Burger", false], ["X-Burger (Mais pedidos)", true], ["X-Burger (Kids)", false]]);
  });

  it("um campo torto não derruba o item", () => {
    expect(cleanPhotoItems([{ name: "Bolo", price: 12.5, priceType: "Fixed", section: "Doces" }])).toMatchObject([{ name: "Bolo", price: "12,50", priceType: "FIXED", unsure: true }]);
  });

  it("mesmo nome em outra seção vira outro produto, com a seção no nome", () => {
    const out = cleanPhotoItems([
      item({ name: "Calabresa", section: "Pizzas", price: "45" }),
      item({ name: "Calabresa", section: "Esfihas", price: "7" }),
      item({ name: "calabresa", section: "pizzas", price: "9" }),
    ]);
    expect(out.map((r) => [r.name, r.price])).toEqual([
      ["Calabresa", "45,00"],
      ["Calabresa (Esfihas)", "7,00"],
    ]);
  });

  it("nome comprido encurta para a seção caber inteira", () => {
    const longo = `Pizza ${"q".repeat(74)}`;
    const [, b] = cleanPhotoItems([item({ name: longo, section: "Pizzas" }), item({ name: longo, section: "Esfihas" })]);
    expect(b.name).toHaveLength(80);
    expect(b.name.endsWith("q (Esfihas)")).toBe(true);
  });

  it("limita a quantidade, gera chaves únicas e ignora lixo", () => {
    const out = cleanPhotoItems(Array.from({ length: 350 }, (_, i) => item({ name: `Produto ${i}` })));
    expect(out).toHaveLength(PHOTO_MAX_ROWS);
    expect(new Set(out.map((r) => r.key)).size).toBe(PHOTO_MAX_ROWS);
    expect(cleanPhotoItems("nada")).toEqual([]);
    expect(cleanPhotoItems([null, 3, { name: 5 }])).toEqual([]);
  });
});

describe("cleanPhotoReading", () => {
  const group = (id: string, unsure: boolean) => ({ id, name: "Acréscimos", min: 0, max: 0, choices: [{ name: "Leite condensado", price: "2" }], unsure });
  it("grupo com dúvida que a leitura pôs nas bebidas continua nelas, com caipirinha ou sobremesa junto", () => {
    const drinks = [item({ name: "Suco de laranja", section: "Bebidas", groups: ["a"] }), item({ name: "Suco de uva", section: "Bebidas", groups: ["a"] }), item({ name: "Caipirinha", section: "Bebidas", groups: ["a"] })];
    for (const raw of [drinks, [...drinks, item({ name: "Pudim", section: "Sobremesas", groups: ["a"] })]])
      expect(cleanPhotoReading([{ raw, groups: [group("a", true)] }]).items.every((r) => r.groups?.length === 1)).toBe(true);
  });
  it("foto em que tudo veio por zero: os adicionais ficam sem preço, para a loja dizer", () => {
    const free = { ...group("a", false), choices: [{ name: "Ovo", price: "0" }] };
    const read = (price: string) => cleanPhotoReading([{ raw: ["Um", "Dois", "Três"].map((name) => item({ name, price, groups: ["a"] })), groups: [free] }]).groups[0];
    expect(read("0")).toMatchObject({ unsure: true, choices: [{ price: "" }] });
    expect(read("10")).toMatchObject({ unsure: false, choices: [{ price: "0,00" }] });
  });
  it("passou do limite de linhas: avisa que a lista está incompleta", () => {
    const raw = Array.from({ length: 301 }, (_, i) => item({ name: `Produto ${i}` }));
    expect(cleanPhotoReading([{ raw }]).lost).toBe(true);
    expect(cleanPhotoReading([{ raw: raw.slice(1) }]).lost).toBe(false);
  });
});

describe("loja que não é de comida", () => {
  it("sem seção escrita, a leitura e a gravação usam Catálogo", () => {
    expect(cleanPhotoItems([item({ section: " " })], "Catálogo")[0].section).toBe("Catálogo");
    expect(validatePhotoRows([row({ section: "" })], "Catálogo")).toMatchObject({ ok: true, rows: [{ section: "Catálogo" }] });
  });
});

describe("validatePhotoRows", () => {
  it("converte para linhas de importação", () => {
    const r = validatePhotoRows([row(), row({ key: "r1", name: "Corte", price: "30", priceType: "FROM", section: "" })]);
    expect(r).toEqual({
      ok: true,
      rows: [
        { line: 1, name: "X-Burger", price: 1890, promoPrice: null, promoGiven: false, description: "", section: "Lanches", priceType: "FIXED" },
        { line: 2, name: "Corte", price: 3000, promoPrice: null, promoGiven: false, description: "", section: "Cardápio", priceType: "FROM" },
      ],
    });
  });

  it("recusa preço vazio ou zero dizendo qual produto", () => {
    expect(validatePhotoRows([row({ price: "" })])).toEqual({ ok: false, message: "“X-Burger”: falta o preço." });
    expect(validatePhotoRows([row({ price: "0" })])).toEqual({ ok: false, message: "“X-Burger”: falta o preço." });
    expect(validatePhotoRows([row({ price: "-5" })]).ok).toBe(false);
  });

  it("recusa lista vazia, grande demais ou com forma errada", () => {
    expect(validatePhotoRows([]).ok).toBe(false);
    expect(validatePhotoRows(Array.from({ length: 301 }, (_, i) => row({ key: `r${i}`, name: `P ${i}` }))).ok).toBe(false);
    const bad = { ok: false, message: "Lista inválida. Leia as fotos de novo." };
    expect(validatePhotoRows("x")).toEqual(bad);
    expect(validatePhotoRows([{ ...row(), price: 12 }])).toEqual(bad);
    expect(validatePhotoRows([{ ...row(), priceType: "NONE" }])).toEqual(bad);
  });

  it("corta nome enorme e recusa nome curto", () => {
    const r = validatePhotoRows([row({ name: "n".repeat(5000) })]);
    expect(r.ok && r.rows[0].name).toHaveLength(80);
    expect(validatePhotoRows([row({ name: "A" })]).ok).toBe(false);
  });

  it("recusa preço acima do máximo", () => {
    expect(validatePhotoRows([row({ price: "2.000.000,00" })]).ok).toBe(false);
  });

  it("repetidos entram uma vez só", () => {
    const r = validatePhotoRows([row(), row({ key: "r1", name: "x-burger" })]);
    expect(r.ok && r.rows).toHaveLength(1);
  });

  it("repetido com outro preço não some calado", () => {
    expect(validatePhotoRows([row(), row({ key: "r1", price: "20" })])).toMatchObject({ ok: false, message: expect.stringContaining("preços diferentes") });
  });

  it("mesmo nome em outra seção não é repetido: quem decide o nome é a gravação, que conhece os produtos da loja", () => {
    const r = validatePhotoRows([row({ name: "Calabresa", section: "Pizzas" }), row({ key: "r1", name: "Calabresa", section: "Esfihas" })]);
    expect(r.ok && r.rows.map((x) => x.section)).toEqual(["Pizzas", "Esfihas"]);
  });
});
