import { describe, expect, it } from "vitest";
import { choiceAsks, choiceNote, missingChoice, noteRoom, splitChoiceNote } from "@/lib/choice-ask";
import { resolveLines } from "@/lib/cart";
import type { StoreKind } from "@/lib/verticals";

type P = { name: string; description?: string | null; options?: { name: string }[]; requiresPrescription?: boolean };
const asks = (p: P, kind: StoreKind = "food") => choiceAsks({ description: "", options: [], ...p }, kind);
const one = (p: P, kind: StoreKind = "food") => {
  const a = asks(p, kind);
  expect(a).toHaveLength(1);
  return a[0];
};

describe("choiceAsks: cardápio real", () => {
  it("“X ou Y” no nome vira escolha", () => {
    const obs = "Clientes colocar na observação se é com catupiry ou cheddar para não gerar cobrança adicional.";
    expect(one({ name: "Frango c/ catupiry ou cheddar", description: obs })).toMatchObject({ key: "Opção", choices: ["Catupiry", "Cheddar"], max: 1 });
    expect(one({ name: "Calabresa c/ queijo ou cheddar ou catupiry" }).choices).toEqual(["Queijo", "Cheddar", "Catupiry"]);
    expect(one({ name: "Boll ou Funada 2 litros" }).choices).toEqual(["Boll", "Funada"]);
    expect(one({ name: "Pizza grande ou média" }).choices).toEqual(["Grande", "Média"]);
  });

  it("lista de refrigerantes e sucos na descrição, uma por linha ou com vírgula", () => {
    expect(one({ name: "Refrigerante lata", description: "Coca cola\r\nCoca cola zero \r\nSprite \r\nFanta uva" })).toMatchObject({
      key: "Sabor",
      choices: ["Coca cola", "Coca cola zero", "Sprite", "Fanta uva"],
    });
    expect(one({ name: "Refrigerante 600 ml", description: "Coca, Guaraná e Fanta" }).choices).toEqual(["Coca", "Guaraná", "Fanta"]);
    expect(one({ name: "Caçulinha 200 ml", description: "Coca cola\nGuaraná\nFanta" }).choices).toHaveLength(3);
    expect(one({ name: "Suco de polpa", description: "Abacaxi com hortelã \r\nMorango\r\nLimão " }).choices).toEqual(["Abacaxi com hortelã", "Morango", "Limão"]);
  });

  it("refrigerante sem dizer qual: pergunta com texto livre", () => {
    expect(one({ name: "Refrigerante 1 litro" })).toMatchObject({ label: "Qual refrigerante?", choices: [] });
    expect(asks({ name: "Refrigerante Coca-Cola 2 litros" })).toEqual([]);
    expect(asks({ name: "Refrigerante lata", description: "Coca-Cola" })).toEqual([]);
  });

  it("sabor sem lista: pergunta com texto livre, um ou mais", () => {
    expect(one({ name: "Tapioca doce", description: "Consultar sabores" })).toMatchObject({ key: "Sabor", label: "Qual sabor?", choices: [] });
    expect(one({ name: "Crepes no palito", description: "Temos crepes salgados e doces todos bem recheados." }).label).toBe("Qual sabor?");
    expect(one({ name: "Tapioca salgada", description: "As tapioca salgadas são os mesmos sabores dos pastéis tradicionais" }).key).toBe("Sabor");
    expect(one({ name: "Porção de mini pastel", description: "Contém 6 pasteizinhos podendo escolher 2 sabores por porção deliciosos." }).label).toBe("Quais sabores?");
  });

  it("monte o seu e adicional avulso", () => {
    expect(one({ name: "Pastelão", description: "Monte o seu pastelão: 8 ingredientes da sua preferência\r\nIngredientes adicionado será cobrado 3 reais cada" })).toMatchObject({
      key: "Ingredientes",
      label: "Quais ingredientes?",
      choices: [],
    });
    expect(one({ name: "Adicional", description: "Bacon, catupiry, cheddar, milho, etc.." })).toMatchObject({ key: "Adicional", choices: [] });
  });

  it("produto que já diz tudo não pergunta nada", () => {
    const clear: P[] = [
      { name: "Carne com queijo", description: "Carne moída c/ mussarela. Ingredientes adicionado será cobrado 3 reais cada" },
      { name: "Bauru", description: "Queijo, presunto, tomate\r\nIngredientes adicionado será cobrado 3 reais cada" },
      { name: "Cachorro quente", description: "Salsicha, tomate, molho de tomate, milho, katchup" },
      { name: "Doce de leite, banana, canela (médio)", description: "Clientes colocar na observação se quer retirar algum ingrediente." },
      { name: "Batata frita", description: "Batata sequinha e saborosa, com adicionais de bacon, cheddar ou catupiry . Consultar valores com os adicionais tamanhos P, M, G" },
      { name: "Suco de abacaxi com hortelã", description: "Variedades de sucos de polpa gelados e refrescantes." },
      { name: "H2O", description: "H2O tradicional" },
      { name: "X-tudo", description: "Pão\nCarne\nQueijo\nOvo" },
      { name: "Combo da casa + refrigerante", description: "Pastel\nBatata\nRefrigerante" },
      { name: "Refrigerante lata", description: "2 latas\n1 copo" },
      { name: "Brigadeiro Casadinho - cento", description: "100 unidades de brigadeiro metade chocolate metade ninho 15g cada" },
      { name: "Pirulito simples - unidade", description: "Pirulito de chocolate com tag" },
      { name: "Bolo", description: null },
    ];
    for (const p of clear) expect(asks(p), p.name).toEqual([]);
  });
});

describe("choiceAsks: listas escritas pela loja", () => {
  it("“Sabores: a, b e c” vira botões, em qualquer ramo", () => {
    expect(one({ name: "Açaí", description: "Geladinho. Sabores: morango, uva e limão." }).choices).toEqual(["Morango", "Uva", "Limão"]);
    expect(one({ name: "Picolé", description: "Sabores:\n- Coco\n- Queijo e goiabada\n- Uva" }).choices).toEqual(["Coco", "Queijo e goiabada", "Uva"]);
  });

  it("cor e tamanho juntos: duas perguntas", () => {
    const a = asks({ name: "Camiseta", description: "Cores: preta, branca\nTamanhos: P, M, G" }, "fashion");
    expect(a.map((x) => [x.key, x.choices])).toEqual([
      ["Cor", ["Preta", "Branca"]],
      ["Tamanho", ["P", "M", "G"]],
    ]);
  });

  it("quantos o cliente pode marcar", () => {
    expect(one({ name: "Porção", description: "Escolha 2 sabores: carne, queijo, frango" }).max).toBe(2);
    expect(one({ name: "Pizza", description: "Temos 3 sabores: carne, queijo, frango" }).max).toBe(1);
  });

  it("lista com preço ou “etc.” não vira botão: texto livre", () => {
    expect(one({ name: "Pizza", description: "Tamanhos: P R$ 20, M R$ 30" }).choices).toEqual([]);
    expect(one({ name: "Pastel", description: "Sabores: carne, queijo, etc." }).choices).toEqual([]);
  });

  it("“c/” não quebra o sabor ao meio e item repetido sai", () => {
    expect(one({ name: "Pastel", description: "Sabores: carne c/ queijo, frango c/ catupiry, Carne c/ queijo" }).choices).toEqual(["Carne c/ queijo", "Frango c/ catupiry"]);
  });
});

describe("exemplo que combina com o item", () => {
  const ex = (name: string, description = "Vários sabores", kind: StoreKind = "food") => one({ name, description }, kind).placeholder;
  it("cada item com o seu", () => {
    expect(ex("Fatias de bolo", "Bolos de vários sabores")).toBe("Ex.: chocolate");
    expect(ex("Pizza grande")).toBe("Ex.: calabresa");
    expect(ex("Pastel")).toBe("Ex.: carne");
    for (const name of ["Sorvete 2 bolas", "Suco natural", "Salgados assados", "Brigadeiros", "Açaí", "Esfiha", "Picolé"]) expect(ex(name), name).toMatch(/^Ex\.: /);
  });
  it("doce nunca ganha exemplo salgado", () => {
    const salty = /frango|carne|calabresa|queijo/;
    for (const name of ["Fatias de bolo", "Brigadeiros", "Bolo de pote", "Torta doce", "Pizza doce", "Pastel doce", "Tapioca doce", "Churros", "Mousse", "Copo da felicidade", "Trufa", "Cone recheado", "Docinhos de festa", "Pudim"]) expect(ex(name), name).not.toMatch(salty);
    expect(ex("Pastel doce")).toBe("Ex.: chocolate");
    expect(ex("Bolo salgado")).toBe("Ex.: frango");
    expect(ex("Bolinho de festa", "Doces de vários sabores")).not.toMatch(salty);
  });
  it("não sabe o que é: exemplo neutro", () => {
    for (const name of ["Copa especial", "Torta", "Pastel e suco", "Combo da casa"]) expect(ex(name), name).toBe("Escreva o sabor");
    expect(ex("Tapiocas", "Salgadas e doces, vários sabores")).toBe("Escreva o sabor");
    // o nome não diz, a descrição sim
    expect(ex("Especial da casa", "Bolo de vários sabores")).toBe("Ex.: chocolate");
  });
  it("dois sabores: exemplo com dois; botão que já existe não vira exemplo", () => {
    expect(ex("Brigadeiros", "No cento, você escolhe até 3 sabores")).toBe("Ex.: chocolate e coco");
    expect(ex("Copa especial", "Escolha 2 sabores")).toBe("Escreva os sabores");
    expect(ex("Bolo", "Sabores: chocolate, cenoura")).toBe("Ex.: coco");
  });
});

describe("choiceAsks: quando não perguntar", () => {
  it("a loja já cadastrou as opções", () => {
    expect(asks({ name: "Tapioca", description: "Consultar sabores", options: [{ name: "Escolha os sabores" }] })).toEqual([]);
    expect(asks({ name: "Frango c/ catupiry ou cheddar", options: [{ name: "Recheio" }] })).toEqual([]);
    expect(asks({ name: "Camiseta", description: "Cores: preta, branca\nTamanhos: P, M", options: [{ name: "Cor" }] }, "fashion").map((a) => a.key)).toEqual(["Tamanho"]);
    // outro grupo não responde o sabor
    expect(asks({ name: "Tapioca", description: "Consultar sabores", options: [{ name: "Adicionais" }] })).toHaveLength(1);
  });
  it("serviço (tem perguntas próprias) e remédio com receita", () => {
    expect(asks({ name: "Barba ou cabelo", description: "Consultar sabores" }, "service")).toEqual([]);
    expect(asks({ name: "Xarope", description: "Sabores: uva, mel", requiresPrescription: true }, "retail")).toEqual([]);
  });
  it("“ou” no nome só vale em comida: no comércio costuma ser descrição", () => {
    expect(asks({ name: "Ração para cães ou gatos" }, "retail")).toEqual([]);
  });
});

describe("a resposta vai na observação", () => {
  const [ask] = asks({ name: "Frango c/ catupiry ou cheddar" });
  it("escolha na frente, observação depois", () => {
    expect(choiceNote([{ key: "Sabor", value: " carne com queijo " }], "sem cebola")).toBe("Sabor: carne com queijo · sem cebola");
    expect(choiceNote([{ key: "Cor", value: "Preta" }, { key: "Tamanho", value: "M" }], "")).toBe("Cor: Preta · Tamanho: M");
    expect(choiceNote([], "sem cebola")).toBe("sem cebola");
  });
  it("nunca corta a observação do cliente: o campo mostra o espaço que sobra", () => {
    const a = [{ key: "Sabor", value: "x".repeat(80) }];
    const room = noteRoom(a);
    expect(choiceNote(a, "y".repeat(room))).toHaveLength(140);
    expect(choiceNote(a, "y".repeat(room)).endsWith("y")).toBe(true);
    expect(noteRoom([])).toBe(140);
  });
  it("sabe quando falta a escolha", () => {
    expect(missingChoice([ask], "")?.key).toBe("Opção");
    expect(missingChoice([ask], "sem cebola")?.key).toBe("Opção");
    expect(missingChoice([ask], "Opção: ")?.key).toBe("Opção");
    expect(missingChoice([ask], "Opção: Cheddar · sem cebola")).toBeNull();
    expect(missingChoice(undefined, "")).toBeNull();
  });
  it("separa a escolha da observação para mostrar em destaque", () => {
    expect(splitChoiceNote("Cor: Preta · Tamanho: M · para presente")).toEqual({
      choices: [{ key: "Cor", value: "Preta" }, { key: "Tamanho", value: "M" }],
      rest: "para presente",
    });
    expect(splitChoiceNote("Entregar: portão azul")).toEqual({ choices: [], rest: "Entregar: portão azul" });
    expect(splitChoiceNote("")).toEqual({ choices: [], rest: "" });
  });
  it("texto do cliente com o separador não vira observação", () => {
    expect(splitChoiceNote(choiceNote([{ key: "Sabor", value: "carne · queijo" }], "")).choices).toEqual([{ key: "Sabor", value: "carne, queijo" }]);
  });
});

describe("grupos com papel", () => {
  const ask = (role: "pack" | "flavor", name: string, description = "Consultar sabores", product = "Docinho") =>
    choiceAsks({ name: product, description, options: [{ name, role }] }, "food").map((a) => a.key);
  it("sabor cadastrado: não pergunta de novo, com qualquer nome", () => {
    expect(ask("flavor", "Sabor")).toEqual([]);
    expect(ask("flavor", "Escolha o recheio")).toEqual([]);
    expect(ask("flavor", "Tipo", "Sabores: ninho, uva")).toEqual([]);
  });
  it("tamanho com preço não diz o sabor: continua perguntando", () => {
    expect(ask("flavor", "Tamanho", "Sabores: ninho, uva")).toEqual(["Sabor"]);
  });
  it("só a quantidade não responde nada", () => {
    expect(ask("pack", "Quantidade")).toEqual(["Sabor"]);
    expect(ask("pack", "Quantidade", "", "Coxinha de frango ou queijo")).toEqual(["Opção"]);
  });
});

describe("sacola", () => {
  it("item sem a escolha fica marcado até o cliente escolher", () => {
    const p = { id: "p", name: "Refrigerante lata", price: 600, promoPrice: null, available: true, asks: asks({ name: "Refrigerante lata", description: "Coca\nFanta" }) };
    const line = (note: string) => resolveLines([{ key: "k", productId: "p", qty: 2, note }], new Map([["p", p]]))[0];
    expect(line("bem gelado").needsChoice).toBe("Qual sabor?");
    expect(line("Sabor: Coca · bem gelado").needsChoice).toBeUndefined();
  });
});
