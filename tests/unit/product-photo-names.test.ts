import { describe, expect, it } from "vitest";
import { money } from "@/lib/format";
import { keepsFrom, nameIndex, placeKey, spotText } from "@/lib/product-photo/names";

const p = (id: string, name: string, section: string) => ({ id, name, section });
const place = (products: ReturnType<typeof p>[], name: string, section: string) => {
  const spot = nameIndex(products).place({ name, section });
  return [spot.name, spot.match?.id ?? null];
};

describe("onde a linha lida vai parar", () => {
  const loja = [p("pizza", "Calabresa", "Pizzas"), p("suco", "Suco de Laranja", "Bebidas")];

  it("mesmo nome e mesma seção (sem acento e maiúscula) é o produto que já existe", () => {
    expect(place(loja, "calabresa", "PIZZAS")).toEqual(["calabresa", "pizza"]);
  });

  it("mesmo nome em outra seção é outro produto e leva a seção no nome", () => {
    expect(place(loja, "Calabresa", "Esfihas")).toEqual(["Calabresa (Esfihas)", null]);
  });

  it("na segunda vez, acha o que entrou com a seção no nome, mesmo se a loja o mudou de seção", () => {
    expect(place([...loja, p("esfiha", "Calabresa (Esfihas)", "Esfihas")], "Calabresa", "Esfihas")).toEqual(["Calabresa (Esfihas)", "esfiha"]);
    expect(place([...loja, p("esfiha", "Calabresa (Esfihas)", "Salgados")], "Calabresa (Esfihas)", "Esfihas")).toEqual(["Calabresa (Esfihas)", "esfiha"]);
  });

  it("a loja cadastrou à mão as duas com o mesmo nome: cada linha acha a da sua seção", () => {
    const duas = [p("pizza", "Calabresa", "Pizzas"), p("esfiha", "Calabresa", "Esfihas")];
    expect(place(duas, "Calabresa", "Esfihas")).toEqual(["Calabresa", "esfiha"]);
    expect(place(duas, "Calabresa (Esfihas)", "Esfihas")).toEqual(["Calabresa (Esfihas)", "esfiha"]);
    expect(place(duas, "Calabresa", "Pizzas")).toEqual(["Calabresa", "pizza"]);
  });

  it("sem seção de um dos lados vale o nome: o cardápio lido não duplica quem nunca separou por seção", () => {
    for (const semSecao of ["", "Cardápio", "Catálogo", "Destaques", "Outros"]) {
      expect(place([p("x", "X-Burger", semSecao)], "X-Burger", "Lanches"), semSecao).toEqual(["X-Burger", "x"]);
      expect(place([p("x", "X-Burger", "Lanches")], "X-Burger", semSecao), semSecao).toEqual(["X-Burger", "x"]);
    }
  });

  it("nome que a loja não tem é produto novo", () => {
    expect(place(loja, "Coxinha", "Salgados")).toEqual(["Coxinha", null]);
  });

  it("nome comprido encurta para a seção caber inteira nos 80 caracteres", () => {
    const longo = "Pizza ".repeat(13).trim();
    const [nome, id] = place([p("a", longo, "Pizzas")], longo, "Esfihas abertas");
    expect(nome).toHaveLength(80);
    expect(String(nome).endsWith(" (Esfihas abertas)")).toBe(true);
    expect(id).toBeNull();
  });

  it("linhas que dão no mesmo produto têm a mesma chave", () => {
    const index = nameIndex([p("esfiha", "Calabresa", "Esfihas"), p("pizza", "Calabresa", "Pizzas")]);
    const chave = (name: string, section: string) => placeKey(index.place({ name, section }));
    expect(chave("Calabresa (Esfihas)", "Esfihas")).toBe(chave("Calabresa", "Esfihas"));
    expect(chave("Calabresa", "Pizzas")).not.toBe(chave("Calabresa", "Esfihas"));
    expect(chave("Pão", "Lanches")).toBe(chave("pao ", "Lanches"));
  });
});

describe("o que a linha avisa antes de salvar", () => {
  const loja = [
    { id: "pizza", name: "Calabresa", section: "Pizzas", price: 4500, priceType: "FIXED" },
    { id: "suco", name: "Suco", section: "Destaques", price: 800, priceType: "FIXED" },
    { id: "bolo", name: "Bolo", section: "", price: 0, priceType: "QUOTE" },
  ];
  const texto = (name: string, section: string, products = loja) => spotText({ name, section }, nameIndex(products).place({ name, section }));

  it("produto novo, sem outro de mesmo nome: nada a dizer", () => {
    expect(texto("Coxinha", "Salgados")).toBeNull();
  });

  it("mesmo nome e seção: atualiza", () => {
    expect(texto("Calabresa", "Pizzas")).toBe("Já existe: atualiza preço e descrição");
  });

  it("mesmo nome em outra seção: diz que é novo, com que nome entra e que o outro não muda", () => {
    expect(texto("Calabresa", "Esfihas")).toBe("Novo: entra como “Calabresa (Esfihas)”. O de Pizzas não muda.");
  });

  it("já entrou com a seção no nome: diz qual vai mudar", () => {
    const depois = [...loja, { id: "esfiha", name: "Calabresa (Esfihas)", section: "Esfihas", price: 600, priceType: "FIXED" }];
    expect(texto("Calabresa", "Esfihas", depois)).toBe("Já existe como “Calabresa (Esfihas)”: atualiza preço e descrição");
    expect(texto("Calabresa (Esfihas)", "Esfihas", depois)).toBe("Já existe: atualiza preço e descrição");
  });

  it("achado só pelo nome: mostra onde está e o preço de hoje, para a pessoa perceber se for outro", () => {
    expect(texto("Suco", "Bebidas")).toBe(`Já existe em Destaques (${money(800)}): atualiza preço e descrição`);
    expect(texto("Bolo", "Doces")).toBe(`Já existe em Outros (Sob orçamento): atualiza preço e descrição`);
  });
});

describe("item com preço por quantidade, medida ou sabor", () => {
  it("avisa que só a descrição muda e mostra o preço como o cliente vê", () => {
    const bolo = { id: "b", name: "Bolo", section: "", price: 6000, priceType: "FIXED", keeps: true, shown: "R$ 60,00 o kg" };
    const spot = nameIndex([bolo]).place({ name: "Bolo", section: "Doces" });
    expect(spotText({ name: "Bolo", section: "Doces" }, spot)).toBe("Já existe em Outros (R$ 60,00 o kg): atualiza só a descrição. O preço por quantidade, medida ou sabor fica como está");
  });
});

describe("a partir de", () => {
  it("fica quando a foto só mostra o número, e entra quando a foto diz", () => {
    expect(keepsFrom("FIXED", "FROM")).toBe(true);
    expect(keepsFrom("FROM", "FIXED")).toBe(true);
    expect(keepsFrom(undefined, "FROM")).toBe(true);
    expect(keepsFrom("FIXED", "FIXED")).toBe(false);
    // item sob orçamento com preço lido passa a preço fixo
    expect(keepsFrom("FIXED", "QUOTE")).toBe(false);
    expect(keepsFrom("FIXED", undefined)).toBe(false);
  });
});

describe("nome completo na foto, só o sabor na loja", () => {
  const loja = [p("carne", "Carne", "Pastéis"), p("doce", "Doce de leite", "Pizzas doces"), p("pizza", "Calabresa", "Pizzas")];
  it.each([
    ["Pastel de carne", "Pastéis", "carne"], ["Pizza doce de leite", "Pizzas doces", "doce"], ["Pizza Calabresa", "Pizzas", "pizza"],
    ["Pastel de carne especial", "Pastéis", null], ["Pastel de carne", "Salgados", null], ["Esfiha de carne", "Pastéis", null],
  ])("%s em %s", (name, section, id) => expect(place(loja, name, section)).toEqual([name, id]));
  it("vale ao contrário; com os dois na loja, cada um é o seu", () => {
    expect(place([p("x", "Pastel de Carne", "Pastéis")], "Carne", "Pastéis")).toEqual(["Carne", "x"]);
    expect(place([...loja, p("x", "Pastel de carne", "Pastéis")], "Pastel de carne", "Pastéis")).toEqual(["Pastel de carne", "x"]);
    expect(place([p("a", "Carne", "Pastéis"), p("b", "Pastel carne", "Pastéis")], "Pastel de carne", "Pastéis")).toEqual(["Pastel de carne", null]);
  });
});
