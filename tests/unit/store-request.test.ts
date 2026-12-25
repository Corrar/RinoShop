import { describe, expect, it } from "vitest";
import { TERMS_UPDATED, TERMS_VERSION } from "@/lib/legal";
import { demandKey, elsewhereCity, emptyDemandText, groupStoreDemand, inviteText, storeRequestTerm, type DemandRow } from "@/lib/store-request";
import { DEFAULT_CITY, servedCityBySlug } from "@/lib/served-cities";

describe("revisão: cidade e palavrão", () => {
  it("só a cidade, com uma loja que leva o nome dela, ainda oferece trocar de cidade", () => {
    const posto = [{ name: "Auto Posto Piacatu", related: false }];
    expect(elsewhereCity("Piacatu", DEFAULT_CITY, posto)?.slug).toBe("piacatu");
    expect(elsewhereCity("lojas em piacatu", DEFAULT_CITY, posto)?.slug).toBe("piacatu");
    expect(elsewhereCity("chaveiro piacatu", DEFAULT_CITY, posto)?.slug).toBe("piacatu");
    expect(elsewhereCity("posto piacatu", DEFAULT_CITY, posto)).toBeNull();
  });
  it.each(["três lagoa", "3 lagoas", "Três Lagoas/MS"])("reconhece %s como a busca", (c) => {
    expect(storeRequestTerm(`chaveiro ${c}`)).toEqual({ term: "chaveiro", label: "chaveiro", citySlug: "tres-lagoas" });
  });
  it.each(["pu'ta sushi", "pu-ta sushi", "p-u-t-a sushi"])("recusa palavrão com pontuação no meio: %s", (t) => {
    expect(storeRequestTerm(t)).toBeNull();
  });
  it("aceita hífen e apóstrofo de verdade", () => {
    expect(storeRequestTerm("guarda-chuva")?.label).toBe("guarda-chuva");
  });
});

describe("termo do pedido de loja", () => {
  it("guarda o termo normalizado e o texto como a pessoa escreveu", () => {
    expect(storeRequestTerm("  Pizzaria   Artesanal ")).toEqual({ term: "pizzaria artesanal", label: "Pizzaria Artesanal", citySlug: null });
    expect(storeRequestTerm("Açaí & Doces")).toEqual({ term: "acai doces", label: "Açaí & Doces", citySlug: null });
  });

  it("recusa ruído, palavrão, telefone, termo comprido, só palavra vazia e o que não é texto", () => {
    for (const t of ["", "   ", "aaaaaa", "asdfgh", "pizza porra", "chama 18991234567", "x".repeat(200), "pizza ".repeat(12), "loja", "aberto agora", "🍕", null, undefined, 7, {}])
      expect(storeRequestTerm(t), String(t)).toBeNull();
  });

  it("tira do texto o que não é letra, número ou pontuação simples", () => {
    expect(storeRequestTerm("sushi\u202e\n<b>")?.label).toBe("sushi b");
  });

  it("letra disfarçada não esconde palavrão nem passa do limite: o termo sai do mesmo texto que aparece", () => {
    // matemática, largura cheia, espaço invisível e riscado viram a letra comum e caem no filtro
    for (const t of ["sushi 𝐩𝐮𝐭𝐚", "ＰＵＴＡ sushi", "sushi pu\u200bta", "sushi p\u0336u\u0336t\u0336a"]) expect(storeRequestTerm(t), t).toBeNull();
    // cirílico, grego e versalete não têm letra comum: saem do texto
    for (const t of ["sushi рυта", "sushi ᴘᴜᴛᴀ", "sushi " + "ж".repeat(100)]) expect(storeRequestTerm(t), t).toMatchObject({ term: "sushi", label: "sushi" });
    expect(storeRequestTerm("ｓｕｓｈｉ")).toMatchObject({ term: "sushi", label: "sushi" });
    // acento separado da letra (alguns teclados) continua acento
    expect(storeRequestTerm("Ac\u0327ai\u0301")).toMatchObject({ term: "acai", label: "Açaí" });
    expect(storeRequestTerm("sushi" + " -".repeat(60) + " bar")).toBeNull();
  });
});

describe("cidade escrita na busca", () => {
  it("separa a cidade atendida do que a pessoa procura", () => {
    const cases: [string, string, string | null][] = [
      ["chaveiro em Piacatu", "chaveiro", "piacatu"],
      ["Chaveiro PIACATU/SP", "Chaveiro", "piacatu"],
      ["Piacatu - chaveiro 24 horas", "chaveiro 24 horas", "piacatu"],
      ["Açaí na cidade de Três Lagoas-MS", "Açaí", "tres-lagoas"],
      ["sushi 3 lagoas aberto", "sushi aberto", "tres-lagoas"],
      ["pizza três queijos", "pizza três queijos", null],
      ["lagoas", "lagoas", null],
      // duas cidades: não dá para saber qual, vale a do app
      ["sushi em Piacatu ou Parapuã", "sushi em Piacatu ou Parapuã", null],
    ];
    for (const [q, label, citySlug] of cases) expect(storeRequestTerm(q), q).toMatchObject({ label, citySlug });
    expect(storeRequestTerm("lojas em Piacatu")).toBeNull();
  });

  it("só aponta outra cidade quando não é a do app nem o nome de uma loja que apareceu", () => {
    const piacatu = servedCityBySlug("piacatu")!;
    expect(elsewhereCity("chaveiro em Piacatu", DEFAULT_CITY, [])?.slug).toBe("piacatu");
    expect(elsewhereCity("lojas em Piacatu", DEFAULT_CITY, [])?.slug).toBe("piacatu");
    expect(elsewhereCity("chaveiro em Piacatu", piacatu, [])).toBeNull();
    expect(elsewhereCity("chaveiro", DEFAULT_CITY, [])).toBeNull();
    expect(elsewhereCity("mercado piacatu", DEFAULT_CITY, [{ name: "Supermercado Piacatu", related: false }])).toBeNull();
    // loja só "relacionada" ou com outro nome não muda nada
    expect(elsewhereCity("mercado piacatu", DEFAULT_CITY, [{ name: "Posto Piacatu", related: true }, { name: "Mercado Bom", related: false }])?.slug).toBe("piacatu");
  });
});

describe("variações do mesmo pedido", () => {
  it("junta plural, casa do ramo e palavras vazias", () => {
    for (const t of ["pizza", "pizzas", "pizzaria", "pizzarias", "pizza em rinopolis", "loja de pizza", "pizza aberta agora"]) expect(demandKey(t), t).toBe("pizza");
    expect(demandKey("hamburgueria")).toBe(demandKey("hamburguer"));
    expect(demandKey("tenis infantil")).toBe(demandKey("infantil tenis"));
  });

  it("não junta ramos diferentes, mesmo que sejam sinônimos na busca", () => {
    expect(demandKey("esfiha")).not.toBe(demandKey("pizza"));
    expect(demandKey("sorvete")).not.toBe(demandKey("acai"));
    expect(demandKey("massagem")).not.toBe(demandKey("massa"));
    expect(demandKey("dentista")).not.toBe(demandKey("clinica"));
  });
});

describe("lojas que a cidade pede", () => {
  const row = (term: string, person: string, p: Partial<DemandRow> = {}): DemandRow => ({
    term, label: term, citySlug: "rinopolis", person, asked: false, lastAt: new Date("2026-12-20T12:00:00Z"), ...p,
  });

  it("conta pessoas distintas entre variações, pedidos e buscas", () => {
    const [g, ...rest] = groupStoreDemand([
      row("pizza", "a"), row("pizza", "b"), row("pizzaria", "a", { asked: true }), row("pizzas", "c"), row("pizza", "d", { label: "Pizza" }),
    ]);
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ key: "pizza", citySlug: "rinopolis", people: 4, asked: 1 });
    expect(g.label.toLowerCase()).toBe("pizza");
  });

  it("não mistura cidades, e a busca antiga sem cidade fica à parte", () => {
    const out = groupStoreDemand([row("sushi", "a"), row("sushi", "a", { citySlug: "piacatu" }), row("sushi", "a", { citySlug: null }), row("sushi", "b", { citySlug: "atlantida" })]);
    expect(out.map((g) => [g.citySlug, g.people])).toEqual(expect.arrayContaining([["rinopolis", 1], ["piacatu", 1], [null, 2]]));
    expect(out).toHaveLength(3);
  });

  it("ordena por pessoas e, no empate, por quem pediu", () => {
    const out = groupStoreDemand([row("sushi", "a"), row("chaveiro", "a", { asked: true }), row("otica", "a"), row("otica", "b")]);
    expect(out.map((g) => g.key)).toEqual(["otica", "chaveiro", "sushi"]);
  });

  it("deixa de fora ruído, palavrão e só palavra vazia", () => {
    const out = groupStoreDemand([row("asdfgh", "a"), row("pizza porra", "a"), row("loja", "a"), row("sushi", "a")]);
    expect(out.map((g) => g.key)).toEqual(["sushi"]);
  });

  it("o texto que aparece também passa pelo filtro; se não passar, vale o termo", () => {
    for (const label of ["sushi 𝐩𝐮𝐭𝐚", "ＰＵＴＡ sushi", "ｐｉｚｚａ sushi"]) expect(groupStoreDemand([row("sushi", "a", { label })])[0].label, label).toBe("sushi");
    expect(groupStoreDemand([row("sushi", "a", { label: "Sushi 🍣" })])[0].label).toBe("Sushi");
  });

  it("a cidade escrita sai do texto; sem cidade registrada, vale a escrita", () => {
    const typed = { label: "Chaveiro em Piacatu" };
    const out = groupStoreDemand([row("chaveiro em piacatu", "a", { ...typed, citySlug: "piacatu" }), row("chaveiro em piacatu", "b", { ...typed, citySlug: null })]);
    expect(out).toMatchObject([{ key: "chaveiro", label: "Chaveiro", citySlug: "piacatu", people: 2 }]);
  });

  it("busca com filtro no texto (aberto, entrega, cupom) não prova que falta a loja; o pedido vale", () => {
    expect(groupStoreDemand([row("farmacia aberta agora", "a"), row("sushi com entrega", "b")])).toEqual([]);
    expect(groupStoreDemand([row("sushi com entrega", "b", { asked: true })])).toMatchObject([{ key: "sushi", people: 1, asked: 1 }]);
  });
});

describe("texto do convite", () => {
  const base = { label: "Sushi", city: "Piacatu", days: 30, url: "https://vitraa.test/cadastro/empresa", free: true };

  it("uma pessoa: singular", () => {
    const t = inviteText({ ...base, people: 1, asked: 1 });
    expect(t).toContain("1 pessoa procurou “Sushi” em Piacatu pelo Vitraa e não encontrou.");
    expect(t).toContain("Ela pediu essa loja no app.");
    expect(t).toContain("https://vitraa.test/cadastro/empresa");
    expect(t).not.toMatch(/procuraram|encontraram/);
  });

  it("várias pessoas: plural, com quantas pediram", () => {
    expect(inviteText({ ...base, people: 5, asked: 0 })).toContain("5 pessoas procuraram “Sushi” em Piacatu pelo Vitraa e não encontraram.");
    expect(inviteText({ ...base, people: 5, asked: 0 })).not.toMatch(/pedi(u|ram)/);
    expect(inviteText({ ...base, people: 5, asked: 1 })).toContain("1 delas pediu essa loja no app.");
    expect(inviteText({ ...base, people: 5, asked: 3 })).toContain("3 delas pediram essa loja no app.");
    expect(inviteText({ ...base, people: 3, asked: 3 })).toContain("Todas pediram essa loja no app.");
  });

  it("sem cidade registrada não inventa cidade; com cobrança ligada não diz que é grátis", () => {
    expect(inviteText({ ...base, city: null, people: 2, asked: 0 })).toContain("procuraram “Sushi” pelo Vitraa e");
    expect(inviteText({ ...base, people: 2, asked: 0 })).toMatch(/grátis/);
    expect(inviteText({ ...base, free: false, people: 2, asked: 0 })).not.toMatch(/gr[aá]ti|gratuit/i);
  });
});

describe("lista vazia no admin", () => {
  it("só diz que toda busca achou loja quando nenhuma ficou sem resultado", () => {
    expect(emptyDemandText(0)).toMatch(/Nenhuma busca ficou sem resultado/);
    expect(emptyDemandText(4)).not.toMatch(/Nenhuma busca ficou|acharam/);
    expect(emptyDemandText(4)).toMatch(/aberto, entrega ou cupom/);
  });
});

describe("versão dos termos", () => {
  it("a data mostrada e a versão gravada são o mesmo dia, já com o texto dos pedidos de loja", () => {
    expect(TERMS_VERSION >= "2026-12-25").toBe(true);
    expect(new Date(`${TERMS_VERSION.slice(0, 10)}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })).toBe(TERMS_UPDATED);
  });
});
