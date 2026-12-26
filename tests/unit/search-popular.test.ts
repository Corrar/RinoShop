import { describe, expect, it } from "vitest";
import { isBlockedSearch, isSearchFromPerson, mergePopular, pickPopular } from "@/lib/search-popular";
import { normalize } from "@/lib/utils";

const blocked = (q: string) => isBlockedSearch(normalize(q));

describe("lista de bloqueio das buscas populares", () => {
  it("barra palavrão, ofensa, telefone, chave pix e link", () => {
    for (const q of ["porra", "pizza caralho", "Filho da PUTA", "arrombado", "pizza 18991234567", "golpe", "www vitraa com", "pedofilo", "putaria"])
      expect(blocked(q), q).toBe(true);
  });
  it("não barra busca comum (nem palavra que só começa parecido)", () => {
    for (const q of ["computador", "cupom", "pizza", "bolo de pote", "farmácia 24h", "coca 2l", "drogaria", "pinturas", "pizza com borda", "x-tudo"])
      expect(blocked(q), q).toBe(false);
  });
});

describe("buscas populares", () => {
  // stems do catálogo de hoje
  const vocab = new Set(["pizza", "calabresa", "lanche", "farmacia", "drogaria", "acai", "bolo", "pote"]);
  const row = (normalized: string, people = 5) => ({ normalized, people: BigInt(people) });

  it("só termos inteiros do catálogo, de várias pessoas, sem ruído, bloqueio nem termo escondido", () => {
    const out = pickPopular(
      [
        row("pizza", 9),
        row("pizza golpe", 8), // uma palavra fora do catálogo: era o truque para envenenar
        row("pizza porra", 8),
        row("pizzas", 7), // plural do que existe
        row("remedio", 6), // sinônimo de farmácia
        row("pizza de calabresa", 6), // palavra vazia no meio
        row("kkkkkk", 6),
        row("lanche", 6), // escondido pelo admin
        row("acai", 2), // poucas pessoas
        row("bolo de pote", 3),
      ],
      vocab,
      new Set(["lanche"]),
      3,
    );
    expect(out.map((p) => p.normalized)).toEqual(["pizza", "pizzas", "remedio", "pizza de calabresa", "bolo de pote"]);
    expect(out[0].count).toBe(9);
  });

  it("lista do admin: junta as cidades, soma as pessoas do mesmo termo e põe na ordem", () => {
    const p = (normalized: string, count: number) => ({ query: normalized, normalized, count });
    const rinopolis = [p("pizza", 9), p("lanche", 4)];
    const piacatu = [p("lanche", 6), p("bolo", 3)];
    expect(mergePopular([rinopolis, piacatu, []]).map((x) => [x.normalized, x.count])).toEqual([["lanche", 10], ["pizza", 9], ["bolo", 3]]);
    // as listas ficam guardadas no índice de cada cidade: somar não pode mexer nelas
    expect(rinopolis[1].count).toBe(4);
  });

  it("respeita o limite", () => {
    expect(pickPopular([row("pizza"), row("bolo"), row("acai")], vocab, new Set(), 3, 2)).toHaveLength(2);
  });
});

describe("quem conta para as buscas populares", () => {
  it("pessoa no navegador ou no app conta", () => {
    expect(isSearchFromPerson({ dest: "document", ua: "Mozilla/5.0 (Linux; Android 14) Chrome/131" })).toBe(true);
    // navegação dentro do app (fetch do roteador)
    expect(isSearchFromPerson({ dest: "empty", ua: "Mozilla/5.0 (iPhone) Safari" })).toBe(true);
    expect(isSearchFromPerson({ dest: null, ua: "Mozilla/5.0 (Windows NT 10.0) Firefox/133" })).toBe(true);
  });
  it("imagem embutida em outro site, prévia de link e robô não contam", () => {
    expect(isSearchFromPerson({ dest: "image", ua: "Mozilla/5.0 Chrome/131" })).toBe(false);
    expect(isSearchFromPerson({ dest: "iframe", ua: "Mozilla/5.0 Chrome/131" })).toBe(false);
    expect(isSearchFromPerson({ dest: null, ua: "WhatsApp/2.23.20.0" })).toBe(false);
    expect(isSearchFromPerson({ dest: null, ua: "facebookexternalhit/1.1" })).toBe(false);
    expect(isSearchFromPerson({ dest: null, ua: "Mozilla/5.0 (compatible; Googlebot/2.1)" })).toBe(false);
    expect(isSearchFromPerson({ dest: null, ua: "" })).toBe(false);
  });
});
