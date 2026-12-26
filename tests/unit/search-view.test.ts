/** Links e textos da página de busca (src/app/(site)/buscar/view.ts). */
import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "@/components/site/discovery/filters";
import { STOPWORDS, parseIntents, tokenize, withoutFilterWords, withoutTimeWords } from "@/lib/search-text";
import { clearHref, emptyView, filterHref, type Params } from "@/app/(site)/buscar/view";
import { DEFAULT_CITY, SERVED_CITIES, servedCityBySlug } from "@/lib/served-cities";

const at = (q: string, more: Partial<Params> = {}): Params => ({ ...NO_FILTERS, q, categoria: null, aba: "lojas", ...more });
/** endereço → parâmetros, para ler sem %20 */
const read = (href: string) => {
  const url = new URL(href, "https://x");
  expect(url.pathname).toBe("/buscar");
  return Object.fromEntries(url.searchParams);
};

describe("texto da busca sem as palavras que ligam um filtro", () => {
  const cases: [string, string][] = [
    ["pizza aberta agora", "pizza"],
    ["Açaí aberto agora", "Açaí"],
    ["aberto agora", ""],
    ["lojas abertas agora", ""],
    ["o que está aberto agora?", ""],
    ["pizza com cupom", "pizza"],
    ["pizza com cupom em Piacatu", "pizza em Piacatu"],
    ["pizza aberta agora em Piacatu", "pizza em Piacatu"],
    ["pizza em Três Lagoas aberta agora", "pizza em Três Lagoas"],
    ["pizza com entrega em casa", "pizza"],
    ["pizza com delivery grátis", "pizza"],
    ["farmácia tele-entrega 24h", "farmácia"],
    ["mercado 24 horas", "mercado"],
    ["quem tem pizza perto de mim aberta agora", "pizza"],
    ["pizza, aberta agora, com desconto", "pizza"],
    ["pizza/aberta agora", "pizza"],
    ["pizza aberta e com cupom", "pizza"],
    ["pizza aberta agora com entrega em casa", "pizza"],
    ["açaí aberta agora que entrega em casa", "açaí"],
    ["Açaí - aberta agora - entrega rápida", "Açaí"],
    // "do dia" é do prato, e não do filtro
    ["prato do dia com entrega", "prato do dia"],
    ["Padaria Bom Dia aberta agora", "Padaria Bom Dia"],
    ["aberto domingo", ""],
    // não há chip de "preço baixo": tirar "aberto" não pode mudar o resto do que a pessoa pediu
    ["pizza barata aberta agora", "pizza barata"],
    ["promoção aberto agora", "promoção"],
    ["X-tudo aberto agora", "X-tudo"],
    ["Pão & Cia aberto agora", "Pão & Cia"],
    ["bom preço aberto agora", "bom preço"],
    ["pizza", "pizza"],
    // sem filtro escrito, o texto não muda
    ["quero pizza, por favor", "quero pizza, por favor"],
    ["", ""],
  ];

  it("tira só o que é filtro e deixa o resto como a pessoa escreveu", () => {
    for (const [typed, want] of cases) expect(withoutFilterWords(typed), typed).toBe(want);
  });

  it("o nome da cidade nunca sai: ele decide de onde são as lojas", () => {
    for (const { name } of SERVED_CITIES) {
      expect(withoutFilterWords(`pizza aberta agora em ${name}`)).toBe(`pizza em ${name}`);
      expect(withoutFilterWords(`lojas em ${name} com cupom`)).toContain(name);
    }
  });

  it("o que sobra não liga filtro de novo e procura exatamente as mesmas palavras", () => {
    const terms = (q: string) => tokenize(parseIntents(q).rest).filter((w) => !STOPWORDS.has(w));
    for (const [typed] of cases) {
      const left = withoutFilterWords(typed);
      expect(parseIntents(left).intents, typed).toMatchObject({ open: false, delivery: false, coupon: false });
      expect(parseIntents(left).intents.cheap, typed).toBe(parseIntents(typed).intents.cheap);
      expect(terms(left), typed).toEqual(terms(typed));
    }
  });
});

describe("filtro ou oferta com palavra de tempo", () => {
  const terms = (q: string) => tokenize(parseIntents(q).rest).filter((w) => !STOPWORDS.has(w));

  it("sobrou só o tempo: não vira uma busca por “hoje” ou “domingo”", () => {
    for (const q of ["promoções de hoje", "ofertas do dia", "promoção da semana", "aberto domingo", "aberto à noite", "entrega hoje", "lojas abertas hoje em Piacatu"])
      expect(terms(q), q).toEqual([]);
  });

  it("com outra palavra, ou sem filtro, o tempo continua valendo", () => {
    expect(terms("Padaria Bom Dia aberta agora")).toContain("dia");
    expect(terms("prato do dia com entrega")).toEqual(["prato", "dia"]);
    expect(terms("domingo")).toEqual(["domingo"]);
  });
});

describe("dia e hora no texto", () => {
  it("duas palavras de tempo saem; uma só pode ser do nome", () => {
    expect(withoutTimeWords("pizza hoje à noite")).toBe("pizza");
    expect(withoutTimeWords("salão sábado à tarde")).toBe("salao");
    for (const q of ["Padaria Bom Dia", "prato do dia", "pizza hoje", "hoje à noite", "pizza"]) expect(withoutTimeWords(q), q).toBeNull();
  });
});

describe("chip de filtro que veio do texto", () => {
  it("filtro depois de uma barra: o × também tira", () => {
    expect(read(filterHref(at("pizza/24 horas"), { aberto: false }))).toEqual({ q: "pizza" });
  });

  it("o × tira a palavra do texto; os outros filtros escritos continuam ligados", () => {
    expect(read(filterHref(at("pizza aberta agora"), { aberto: false }))).toEqual({ q: "pizza" });
    expect(read(filterHref(at("pizza aberta agora com cupom"), { aberto: false }))).toEqual({ q: "pizza", cupom: "1" });
    expect(read(filterHref(at("pizza com entrega aberta agora"), { entrega: false }))).toEqual({ q: "pizza", aberto: "1" });
    expect(read(filterHref(at("aberto agora"), { aberto: false }))).toEqual({});
  });

  it("filtro ligado no texto e no endereço ao mesmo tempo sai dos dois", () => {
    expect(read(filterHref(at("pizza aberta", { aberto: true, retirada: true }), { aberto: false }))).toEqual({ q: "pizza", retirada: "1" });
  });

  it("guarda a aba, a categoria e a ordem", () => {
    const p = at("pizza com cupom", { aba: "produtos", categoria: "pizzarias", ordem: "avaliacao" });
    expect(read(filterHref(p, { cupom: false }))).toEqual({ q: "pizza", categoria: "pizzarias", ordem: "avaliacao", aba: "produtos" });
  });

  it("busca corrigida sozinha: o × parte do texto corrigido, que foi o que ligou o filtro", () => {
    expect(read(filterHref(at("piza aberrta"), { aberto: false }, "Pizza aberta"))).toEqual({ q: "Pizza" });
    expect(read(filterHref(at("piza aberrta"), { cupom: true }, "Pizza aberta"))).toEqual({ q: "piza aberrta", cupom: "1" });
  });

  it("“Limpar filtros” tira os da tela e os escritos", () => {
    const p = at("pizza aberta agora", { cupom: true, categoria: "pizzarias", ordem: "taxa", aba: "produtos" });
    expect(read(clearHref(p))).toEqual({ q: "pizza", aba: "produtos" });
    expect(read(clearHref(at("quero pizza", { aberto: true })))).toEqual({ q: "quero pizza" });
  });

  it("ligar um filtro ou desligar um que não veio do texto não mexe no texto", () => {
    expect(read(filterHref(at("pizza aberta agora"), { cupom: true }))).toEqual({ q: "pizza aberta agora", cupom: "1" });
    expect(read(filterHref(at("pizza aberta agora", { cupom: true }), { cupom: false }))).toEqual({ q: "pizza aberta agora" });
    expect(read(filterHref(at("pizza", { aberto: true }), { aberto: false }))).toEqual({ q: "pizza" });
    expect(read(filterHref(at("pizza aberta agora"), { ordem: "taxa" }))).toEqual({ q: "pizza aberta agora", ordem: "taxa" });
  });
});

describe("nenhuma loja na tela: o motivo certo e a saída certa", () => {
  const PIACATU = servedCityBySlug("piacatu")!;
  type Input = Parameters<typeof emptyView>[0];
  /** padrão: busca com palavra, na cidade do app, numa cidade que tem lojas, e nada parecido no Vitraa */
  const view = (q: string, more: Partial<Params> = {}, about: Partial<Omit<Input, "p">> = {}) =>
    emptyView({ p: at(q, more), hasTerms: true, city: DEFAULT_CITY, elsewhere: null, thereNow: false, fit: false, found: false, hasCategories: true, didYouMean: false, ...about });
  const text = (v: ReturnType<typeof view>) => `${v.title} ${v.description} ${v.see?.label ?? ""}`;

  it("a loja existe e está só fechada: não diz que falta, e leva até ela", () => {
    const typed = view("pizza aberta agora", {}, { fit: true, found: true });
    expect(typed.title).toBe("Nenhuma loja de “pizza” aberta agora");
    expect(typed.see).toEqual({ label: "Ver lojas de pizza", href: "/buscar?q=pizza" });
    expect(typed.clear).toBe(false);
    // o mesmo com o filtro ligado na tela, mesmo na aba de itens
    const chip = view("pizza", { aberto: true, aba: "produtos" }, { fit: true, found: true });
    expect([chip.title, chip.see?.href]).toEqual(["Nenhuma loja de “pizza” aberta agora", "/buscar?q=pizza"]);
    for (const v of [typed, chip]) expect(text(v)).not.toMatch(/ainda não temos|filtro/i);
  });

  it("não repete “lojas de” nem “quero” no título e no botão; o link leva a busca como foi escrita", () => {
    const see = (q: string) => view(q, { aberto: true }, { fit: true, found: true });
    expect(see("loja de roupa").title).toBe("Nenhuma loja de “roupa” aberta agora");
    expect(see("loja de roupa").see).toEqual({ label: "Ver lojas de roupa", href: "/buscar?q=loja+de+roupa" });
    expect(see("quero pizza").see?.label).toBe("Ver lojas de pizza");
    expect(see("quero uma pizza").see?.label).toBe("Ver lojas de pizza");
    // nome de loja não perde o começo
    expect(see("Da Ana").see?.label).toBe("Ver lojas de Da Ana");
    expect(see("Lojas Cem").title).toContain("“Lojas Cem”");
  });

  it("diz o filtro que tirou as lojas; com mais de um, fala dos filtros", () => {
    const title = (q: string, more: Partial<Params> = {}) => view(q, more, { fit: true, found: true }).title;
    expect(title("pizza com cupom")).toBe("Nenhuma loja de “pizza” com cupom");
    expect(title("pizza com entrega")).toBe("Nenhuma loja de “pizza” com entrega");
    expect(title("Açaí", { gratis: true })).toBe("Nenhuma loja de “Açaí” com entrega grátis");
    expect(title("pizza aberta agora", { aberto: true })).toBe("Nenhuma loja de “pizza” aberta agora");
    for (const [q, more] of [
      ["pizza aberta agora com cupom", {}],
      ["pizza aberta agora", { cupom: true }],
      ["pizza", { categoria: "farmacias" }],
      ["pizza aberta", { categoria: "farmacias" }],
    ] as [string, Partial<Params>][]) expect(title(q, more), q).toBe("Nenhuma loja de “pizza” com esses filtros");
  });

  it("não existe nem sem os filtros: “ainda não temos”, sem culpar filtro nem loja fechada", () => {
    const typed = view("sushi aberto agora");
    expect(typed).toMatchObject({ title: "Ainda não temos “sushi” por aqui", see: null, clear: false });
    // com filtro na tela, limpar leva para a busca em que dá para pedir a loja
    const chip = view("sushi", { aberto: true });
    expect(chip).toMatchObject({ title: "Ainda não temos “sushi” por aqui", see: null, clear: true });
    for (const v of [typed, chip]) expect(text(v)).not.toMatch(/filtro|fechad/i);
    // só outra loja parecida aparece sem os filtros: não promete a procurada
    expect(view("chaveiro", { aberto: true }, { found: true })).toMatchObject({ title: "Ainda não temos “chaveiro” por aqui", clear: true });
  });

  it("mudar a ordem da lista não é filtro", () => {
    const v = view("sushi", { ordem: "avaliacao" });
    expect(v).toMatchObject({ title: "Ainda não temos “sushi” por aqui", clear: false });
    expect(text(v)).not.toMatch(/filtro/i);
  });

  it("cidade escrita na busca: fala dela, e o caminho fica com o aviso do topo", () => {
    const closed = view("pizza em Piacatu aberta agora", {}, { elsewhere: PIACATU, fit: true, found: true });
    expect(closed).toMatchObject({ title: "Nenhuma loja de “pizza” aberta agora em Piacatu", see: null, clear: false });
    const none = view("sushi em Piacatu", {}, { elsewhere: PIACATU });
    expect(none.title).toBe("Ainda não temos “sushi” em Piacatu");
    // lá tem e está aberta: o que falta é aqui
    const there = view("pizza em Piacatu", {}, { elsewhere: PIACATU, thereNow: true, fit: true, found: true });
    expect(there.title).toBe("Nenhuma loja de “pizza” em Rinópolis");
    expect(there.description).toContain("Em Piacatu tem");
    // só de carona lá ("costureira" traz outra loja de Serviços): não diz que tem
    const ride = view("costureira em Piacatu", {}, { elsewhere: PIACATU, found: true });
    expect(ride.title).toBe("Ainda não temos “costureira” em Piacatu");
    // a cidade do app escrita na busca não aparece duas vezes
    expect(view("sushi em Rinópolis").title).toBe("Ainda não temos “sushi” por aqui");
  });

  it("cidade sem loja, sem busca e sem filtro: diz isso, e não fala de filtro nem de categoria", () => {
    const v = emptyView({ p: at(""), hasTerms: false, city: PIACATU, elsewhere: null, thereNow: false, fit: false, found: false, hasCategories: false, didYouMean: false });
    expect(v).toMatchObject({ emptyCity: true, title: "Ainda não temos lojas em Piacatu", see: null, clear: false });
    expect(v.description).toContain("veja as lojas de Rinópolis");
    expect(text(v)).not.toMatch(/filtro|categoria/i);
    // com filtro ligado não dá para saber: continua sendo o filtro
    expect(emptyView({ p: at("", { aberto: true }), hasTerms: false, city: PIACATU, elsewhere: null, thereNow: false, fit: false, found: false, hasCategories: false, didYouMean: false })).toMatchObject({ emptyCity: false, title: "Nenhuma loja aberta agora", clear: true });
    expect(emptyView({ p: at("aberto agora"), hasTerms: false, city: PIACATU, elsewhere: null, thereNow: false, fit: true, found: true, hasCategories: true, didYouMean: false })).toMatchObject({ emptyCity: false, title: "Nenhuma loja aberta agora", clear: true });
  });

  it("só promete “categorias abaixo” quando há alguma", () => {
    expect(view("dentista").description).toContain("nas categorias abaixo");
    for (const didYouMean of [false, true]) {
      expect(view("dentista", {}, { hasCategories: false, didYouMean }).description).not.toMatch(/categoria/i);
      expect(view("dentista", { aberto: true }, { hasCategories: false, didYouMean }).description).not.toMatch(/categoria/i);
    }
    expect(view("dentisa", {}, { didYouMean: true }).description).toContain("Pode ser só a grafia");
  });

  it("texto comprido não estoura o título nem o botão", () => {
    const v = view("bolo de aniversário com foto da família inteira", { aberto: true }, { fit: true, found: true });
    expect(v.title.length).toBeLessThan(65);
    expect(v.see?.label).toBe("Ver essas lojas");
  });
});
