/** Defeitos achados na revisão do Assistente por profissão. As frases são as da revisão, mais as vizinhas. */
import { describe, expect, it } from "vitest";
import { itemStory, keptGuide } from "@/components/painel/guide/carry";
import { parseGuide, tidyStory } from "@/components/painel/guide/guide-state";
import type { ChargeTrade } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { cleanPlan } from "@/lib/store-guide/clean";
import { readBefore } from "@/lib/store-guide/before";
import { localReply } from "@/lib/store-guide/local";
import { byRules, wishOf } from "@/lib/store-guide/trade";
import { isAnswer, type GuidePlan, type GuideReply, type GuideStore } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (pack: PackId | null, over: Partial<GuideStore> = {}): GuideStore => {
  const trade: ChargeTrade = pack ? PACKS[pack].kind : "other";
  return { trade, category: "Serviços", service: true, health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack, ...over };
};
const RETAIL = shop(null, { trade: "retail", category: "Casa", service: false });
const reply = (story: string, s: GuideStore, ...said: string[]) => localReply({ story, turns: said.map((answer) => ({ question: "", answer })) }, s);
const plan = (r: GuideReply | null): GuidePlan => {
  if (!r || !("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const look = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0, i.minutes, i.returnDays ?? null, i.section]);
const names = (p: GuidePlan) => p.items.map((i) => i.name);

describe("dúvida nunca vira lista de serviços", () => {
  it.each([
    ["nutri", "me ajuda a mudar o preço dos meus serviços", "mudar-item"],
    ["barbeiro", "me ajuda a criar uma promoção pros meus serviços", "promocao"],
    ["cabelo", "como faço pra montar catalogo com foto", "foto-ajustar"],
    ["nutri", "nao consigo criar serviços", "cadastrar-item"],
    ["unhas", "como faço para criar um serviço?", "cadastrar-item"],
    ["nutri", "meus serviços não aparecem na loja", "loja-nao-aparece"],
    ["nutri", "quero montar minha lista, mas como mudo a cor da loja?", "pagina-da-loja"],
    ["fisio", "ajuda a organizar meus atendimentos", "agenda"],
    ["unhas", "faço unha, como coloco foto no serviço?", "foto-ajustar"],
    ["nutri", "sou nutricionista, como mudo meu horário?", "horario"],
    ["barbeiro", "Monta minha lista de serviços. Como coloco foto?", "foto-ajustar"],
  ] as [PackId, string, string][])("%s: %s", (pack, story, topic) => {
    const r = reply(story, shop(pack));
    expect(isAnswer(r) && r.topics).toContain(topic);
  });

  it.each(["faça uma lista de consultas de hoje", "quero ver a lista de consultas", "preciso montar uma lista de espera", "montei minha lista e sumiu", "não quero montar lista de serviços"])("também não é pedido de lista pronta: %s", (story) => {
    const r = reply(story, shop("nutri"));
    if (!isAnswer(r)) expect(names(plan(r))).toEqual([]);
  });

  it.each(["monta minha lista", "me ajuda a montar minha lista de serviços", "pode montar uma lista pra mim?", "quero uma lista de consultas", "sugere serviços pra mim", "cria o catálogo dos meus serviços", "Monta minha lista. Não sei por onde começar", "tem como fazer minha lista?", "não sei montar minha lista, me ajuda"])("pedido claro continua montando: %s", (story) => {
    expect(names(plan(reply(story, shop("nutri"))))).toEqual(names(plan(reply("Montar minha lista de consultas.", shop("nutri")))));
  });

  it("com a IA, a dúvida também não conta como pedido de lista", () => {
    expect(wishOf({ story: "me ajuda a mudar o preço dos meus serviços", turns: [] }, PACKS.nutri)).toBeNull();
  });
});

describe("loja de produto que também faz um serviço", () => {
  it.each([
    ["vendo móveis e faço frete", "Móveis", "Frete"],
    ["vendo flores e faço decoração de casamento", "Flores", "Decoração de casamento"],
    ["material de construção, faço frete", "Material de construção", "Frete"],
    ["trabalho com livros e aulas", "Livros", "Aulas"],
  ])("%s", (story, product, service) => {
    const p = plan(reply(story, RETAIL));
    expect(p.asService).toBe("other");
    expect(p.items.find((i) => i.name === product)).toMatchObject({ fix: { mode: "fixed" }, minutes: null, section: "", asks: [{ key: "price" }] });
    expect(p.items.find((i) => i.name === service)?.fix.mode).toMatch(/quote|from/);
    expect(p.advice).not.toContain(`${product} muda`);
  });

  it("o preço do produto fica, e o do serviço também", () => {
    const p = plan(reply("vendo ração 90 e faço adestramento 80", RETAIL));
    expect(p.items.find((i) => i.name === "Ração")).toMatchObject({ fix: { mode: "fixed", price: 9000 }, minutes: null });
  });

  it("profissão contada junto: o que ela vende continua produto, sem regra de propaganda", () => {
    const p = plan(reply("Sou dentista, faço clareamento e vendo escova de dente 15 e fio dental", RETAIL));
    const of = (n: string) => p.items.find((i) => i.name === n);
    expect(of("Clareamento")?.fix).toEqual({ mode: "quote" });
    expect(of("Escova de dente")?.fix).toMatchObject({ mode: "fixed", price: 1500 });
    expect(of("Fio dental")?.fix.mode).toBe("fixed");
  });

  it("depois de pedir outra mudança, o produto novo também é produto", () => {
    const story = "vendo móveis e faço frete";
    const p = plan(reply(story, RETAIL));
    const before = readBefore(JSON.parse(JSON.stringify({ lead: p.lead, items: p.items.map((i) => ({ ...i, on: true })), works: [], steps: [] })))!;
    const next = plan(localReply({ story, turns: [{ question: "", answer: "também vendo colchão" }], before }, RETAIL));
    expect(next.items.map((i) => [i.name, i.fix.mode])).toEqual([...p.items.map((i) => [i.name, i.fix.mode]), ["Colchão", "fixed"]]);
  });

  it("com a IA vale igual", () => {
    const item = (name: string, price = "") => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price, packs: [], choices: null, minutes: 0, leadDays: 0 });
    const raw = { possible: true, message: "", heard: "", lead: "items", advice: "", service: "auto", asks: [], items: [item("Óleo", "35"), item("Troca de óleo", "90")], works: [], steps: [] };
    const p = plan(cleanPlan({ story: "Sou mecânico, vendo óleo 35 e faço troca de óleo 90", turns: [] }, RETAIL, raw));
    expect(look(p)).toEqual([["Óleo", "fixed", 3500, null, null, ""], ["Troca de óleo", "fixed", 9000, 45, 90, "Revisão"]]);
  });
});

describe("peça ou produto não ganha tempo de atendimento", () => {
  it.each([
    [RETAIL, "sou mecânico e vendo óleo 35 e filtro 30"],
    [shop("mecanico"), "vendo óleo 35 e filtro 30"],
    [shop("eletricista"), "tomada 8 disjuntor 25 chuveiro 70"],
    [shop("jardineiro"), "grama 12 o metro"],
    [shop("decoracao-festa"), "balão 1"],
  ])("%#: %s", (s, story) => {
    const p = plan(reply(story as string, s as GuideStore));
    expect(p.items.length).toBeGreaterThan(0);
    for (const i of p.items) expect([i.name, i.minutes, i.returnDays ?? null, i.section, i.common]).toEqual([i.name, null, null, "", undefined]);
  });
  it("o serviço continua com o tempo de costume", () => {
    expect(look(plan(reply("troca de tomada 40, instalação de chuveiro 80", shop("eletricista")))).map((x) => x[3])).toEqual([30, 60]);
    expect(look(plan(reply("vendo óleo 35, faço troca de óleo 90", shop("mecanico")))).map((x) => x[3])).toEqual([null, 45]);
    expect(look(plan(reply("pilates 80 e drenagem 90", shop("fisio")))).map((x) => x[3])).toEqual([60, 60]);
    expect(look(plan(reply("também vendo corte 35 e barba 25", shop("barbeiro")))).map((x) => x[3])).toEqual([30, 30]);
  });
});

describe("o que ela não faz sai da lista", () => {
  it.each([
    ["nutri", "monta minha lista mas não faço avaliação corporal", ["Avaliação corporal"]],
    ["unhas", "monta minha lista de serviços sem unha em gel", ["Unha em gel"]],
    ["fisio", "faz minha lista de sessões menos aula de pilates e drenagem", ["Aula de pilates", "Drenagem linfática"]],
    ["barbeiro", "Monta minha lista. Não faço barba nem sobrancelha.", ["Barba", "Corte + barba", "Sobrancelha"]],
    ["nutri", "sou nutricionista, não faço retorno", ["Retorno"]],
    ["unhas", "monta minha lista, não faço mais pedicure, só o resto", ["Pedicure", "Manicure e pedicure"]],
    ["nutri", "monta minha lista sem preço", []],
    ["nutri", "não faço avaliação corporal mas faço consulta e retorno, monta minha lista", ["Avaliação corporal"]],
  ] as [PackId, string, string[]][])("%s: %s", (pack, story, out) => {
    const all = PACKS[pack].services.map((s) => s.name);
    const p = plan(reply(story, shop(pack)));
    expect(names(p)).toEqual(all.filter((n) => !out.includes(n)));
    // três já marcados, sem buraco
    expect(p.items.filter((i) => !i.off)).toHaveLength(Math.min(3, p.items.length));
  });
  it("sem X no nome do item continua sendo o item", () => {
    expect(names(plan(reply("Vendo bolo sem glúten 60", shop(null, { trade: "sweets", service: false }))))).toEqual(["Bolo sem glúten"]);
  });
});

describe("advogado e preço", () => {
  it("não pede para dizer de qual item é o preço", () => {
    const p = plan(reply("consulta 300 causas trabalhistas e aposentadoria", shop("advogado")));
    expect(p.advice).not.toMatch(/R\$|Não achei|ficaram de fora/);
    expect(p.advice).toContain(PACKS.advogado.careful.note);
  });
  it("quem pode mostrar preço continua sendo avisado", () => {
    expect(plan(reply("ensaio gestante 350, aniversário 500", shop("fotografo"))).advice).toMatch(/R\$\s500,00/);
  });
});

describe("Explicar o meu caso: o item vai e volta igual", () => {
  const all = Object.values(PACKS).flatMap((pack) => pack.services.map((s) => ({ pack, s })));
  const form = ({ s }: (typeof all)[number]) => {
    const mode = s.packs ? "qty" : s.unit ? "measure" : s.priceType === "QUOTE" ? "quote" : s.priceType === "FROM" ? "from" : "fixed";
    return { name: s.name, description: s.description ?? "", minutes: s.durationMin, returns: s.returnDays ?? null, mode: mode as "fixed", price: mode === "fixed" || mode === "from" ? centsToInput(s.price) : "" };
  };
  it("todos os serviços de todos os pacotes", () => {
    expect(all.length).toBeGreaterThan(300);
    const wrong = all.flatMap((x) => {
      const i = form(x);
      const r = reply(itemStory(i), shop(x.pack.id));
      const hidden = x.pack.id === "advogado";
      const want = JSON.stringify([[i.name, hidden || x.pack.careful.quoteOnly && !i.price ? "quote" : i.mode, !hidden && i.price ? x.s.price : 0, i.minutes, i.returns, i.description]]);
      const got = isAnswer(r) ? "dúvida" : JSON.stringify(plan(r).items.map((g) => [g.name, g.fix.mode, g.fix.price ?? 0, g.minutes, g.returnDays ?? null, g.description]));
      return got === want ? [] : [`${x.pack.id} ${want} => ${got}`];
    });
    expect(wrong).toEqual([]);
  });
  it("sem dizer o jeito, como o cadastro já mandava", () => {
    const wrong = all.filter((x) => form(x).mode === "fixed").flatMap((x) => {
      const i = { ...form(x), mode: undefined };
      const r = plan(reply(itemStory(i), shop(x.pack.id)));
      return r.items.length === 1 && r.items[0].name === i.name && r.items[0].minutes === i.minutes && (x.pack.careful.quoteOnly || r.items[0].fix.price === x.s.price) ? [] : [i.name];
    });
    expect(wrong).toEqual([]);
  });
  it("nome e descrição difíceis, em loja de produto também", () => {
    const i = { name: "Kit nº 2. Mesa 1.20 + 4 cadeiras, com ou sem vidro", description: "Mesa e cadeiras.\nEntrego montado.", minutes: null, returns: null, price: "1.250,00" };
    const p = plan(reply(itemStory(i), RETAIL));
    expect(p.items).toHaveLength(1);
    expect(p.items[0]).toMatchObject({ name: i.name, description: i.description, fix: { mode: "fixed", price: 125_000 }, asks: [] });
    expect(p.asService).toBeNull();
  });
  it("o que ela escreve embaixo muda o item, ou tira a dúvida", () => {
    const story = itemStory({ name: "Consulta nutricional", description: "Conversa, medidas e plano alimentar.", minutes: 60, returns: 30, price: "" });
    const s = shop("nutri");
    expect(look(plan(reply(`${story}\nleva 1h30 e custa 220`, s)))).toEqual([["Consulta nutricional", "fixed", 22_000, 90, 30, "Consultas"]]);
    expect(look(plan(reply(`${story}\na partir de 150 reais`, s)))).toEqual([["Consulta nutricional", "from", 15_000, 60, 30, "Consultas"]]);
    expect(plan(reply(`${story}\no cliente volta em 15 dias`, s)).items).toMatchObject([{ name: "Consulta nutricional", returnDays: 15, minutes: 60 }]);
    const r = reply(`${story}\ncomo coloco foto?`, s);
    expect(isAnswer(r) && r.topics).toContain("foto-ajustar");
  });
  describe("com a IA ligada", () => {
    const from = { name: "Corte + barba", description: "Corte com barba.", minutes: 60, returns: 30, price: "55,00" };
    const row = (name: string, over = {}) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0, ...over });
    const raw = (...items: object[]) => ({ possible: true, message: "", heard: "", lead: "items", advice: "", service: "", asks: [], items, works: [], steps: [] });
    const s = shop("barbeiro");
    const say = (extra: string) => ({ story: `${itemStory(from)}\n${extra}`, turns: [] });
    it("sem explicação, as regras respondem: o item já está pronto", () => {
      expect(byRules(say(""), s)).toBe(true);
      expect(byRules(say("é só no sábado"), s)).toBe(false);
    });
    it("o item não perde o nome, o tempo, a volta nem o preço", () => {
      for (const name of ["Corte + barba", "Corte e barba", "Corte"])
        expect(plan(cleanPlan(say("é só no sábado"), s, raw(row(name)))).items).toMatchObject([{ name: "Corte + barba", description: "Corte com barba.", minutes: 60, returnDays: 30, fix: { mode: "fixed", price: 5500 }, asks: [] }]);
    });
    it("o que ela explicou vale mais", () => {
      expect(plan(cleanPlan(say("agora é 60 e leva 1h30"), s, raw(row("Corte + barba", { price: "60", minutes: 90 })))).items).toMatchObject([{ minutes: 90, fix: { price: 6000 } }]);
    });
    it("a IA partiu o item em dois: valem as regras", () => {
      expect(cleanPlan(say("é só no sábado"), s, raw(row("Corte"), row("Barba")))).toBeNull();
    });
  });
  it("proibido e remédio continuam fora", () => {
    for (const name of ["Cigarro eletrônico", "Dipirona"]) expect(plan(reply(itemStory({ name, description: "", minutes: null, returns: null, price: "10,00" }), RETAIL)).items).toEqual([]);
  });
  it("passa pela tela sem se perder", () => {
    const i = { name: "Corte + barba", description: "Corte.\nBarba com toalha quente.", minutes: 60, returns: 30, price: "55,00" };
    const kept = tidyStory(parseGuide(keptGuide(null, itemStory(i))).story);
    expect(plan(reply(kept, shop("barbeiro"))).items).toMatchObject([{ name: i.name, description: i.description, minutes: 60, returnDays: 30, fix: { price: 5500 } }]);
  });
});
