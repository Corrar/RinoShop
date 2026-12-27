/** Ramo "Fotografia e vídeo": quem cai nele, o que ele já traz pronto e as palavras de cada tela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { chargeWire, emptyCharge, flavorTalk, packChoices, unitChoices } from "@/components/painel/charge/form";
import { PortfolioForm } from "@/components/painel/portfolio-form";
import { SuggestedWorks } from "@/components/painel/suggested-works";
import { groupTitle, packLine } from "@/components/site/store/by-amount";
import { quotePlaceholder } from "@/components/site/quote/quote-form";
import { choiceAsks } from "@/lib/choice-ask";
import { catalogExamples } from "@/lib/catalog-examples";
import { CHARGE_MODES, chargeMode, chargeOptions, chargeTrade, flavorPlural, flavorWord } from "@/lib/charge-mode";
import { isPhotoNiche, searchNiches, type NicheCategory } from "@/lib/niche-search";
import { portfolioSectionTitle } from "@/lib/portfolio";
import { priceText, shownPrice } from "@/lib/price-type";
import { acceptsQuotes } from "@/lib/quote";
import { startQuestions } from "@/lib/quote-questions";
import { readyKind, readyMenus, readyProduct, worksFirst, type ReadyProduct } from "@/lib/ready-items";
import { SERVICE_KINDS, cleanServiceKind, guessServiceKind, optionPresets, saysPhoto, storeServiceKind } from "@/lib/service-kinds";
import { MAX_QUESTIONS, parseQuestions } from "@/lib/service-questions";
import { normalize } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";

const nbsp = (s: string) => s.replaceAll("\u00a0", " ");
const photo = { categorySlug: "servicos", serviceKind: "photo" };

const PHOTO_TEXTS = [
  "Fotografia", "fotógrafo", "Ana Fotógrafa", "Studio Ana Fotografias", "Foto Estúdio Central", "Foto-Estúdio Central", "Estúdio fotográfico", "Estúdio de fotografia",
  "Filmagem", "Filmagens e edição", "Videomaker", "Video maker", "Ensaio newborn", "Ensaios fotográficos e festas", "Cobertura fotográfica de eventos",
  "Produção de vídeos", "Fotógrafo: casamentos, revelação e álbuns", "Fotografia de produtos e alimentos", "Fotografia e drone",
];
const NOT_PHOTO = [
  "", "Fotocópia", "Fotocópias e xerox", "Loja de foto e revelação", "Foto e revelação", "Revelação de fotografias", "Gráfica rápida", "Gráfica rápida e fotografia", "Vídeo game", "Videogame",
  "Loja de vídeo game", "Videolocadora", "Vídeo locadora", "Produtos fotográficos", "Loja de produtos fotográficos", "Material fotográfico", "Loja de equipamentos para fotógrafos",
  "Máquina fotográfica", "Conserto de câmeras fotográficas", "Curso de fotografia", "Equipamentos de filmagem", "Caneca com foto", "Porta-retratos", "Newborn Baby roupas", "Eletricista",
];

describe("quem é de fotografia, pelo que a pessoa escreveu", () => {
  it("reconhece fotografia, estúdio, filmagem e videomaker", () => {
    for (const t of PHOTO_TEXTS) expect(saysPhoto(t), t).toBe(true);
  });
  it("cópia, revelação, gráfica, jogo, locadora e loja de equipamento não são", () => {
    for (const t of NOT_PHOTO) expect(saysPhoto(t), t).toBe(false);
  });

  it("no cadastro: a dica da tela, o nome ou o ramo escrito em “Outro”; sem nada disso, o da categoria", () => {
    expect(guessServiceKind({ categorySlug: "servicos", name: "Ana Lima", hint: "photo" })).toBe("photo");
    expect(guessServiceKind({ categorySlug: "servicos", name: "Ana Lima Fotografia" })).toBe("photo");
    expect(guessServiceKind({ categorySlug: "outros", name: "Ana Lima", categoryOther: "Fotografia" })).toBe("photo");
    expect(guessServiceKind({ categorySlug: "servicos", name: "Ana Lima" })).toBe("install");
    expect(guessServiceKind({ categorySlug: "outros", name: "Ana Lima" })).toBe("other");
  });
  it("dica estranha não vale, e categoria que já diz o ramo não muda", () => {
    for (const hint of ["x", "", null, 1, "__proto__"]) expect(guessServiceKind({ categorySlug: "servicos", name: "Ana", hint })).toBe("install");
    for (const [slug, kind] of [["beleza", "beauty"], ["saude", "health"], ["pet", "pet"], ["automotivo", "auto"]] as const)
      expect(guessServiceKind({ categorySlug: slug, name: "Fotografia", hint: "photo" })).toBe(kind);
  });
  it("quem já escolheu um ramo nunca é trocado", () => {
    for (const k of SERVICE_KINDS) expect(storeServiceKind({ categorySlug: "servicos", serviceKind: k.id, name: "Fotógrafo", description: "Filmagem" })).toBe(k.id);
    expect(storeServiceKind({ categorySlug: "servicos", serviceKind: null, name: "Studio", description: "Fotografia de festas" })).toBe("photo");
    expect(readyKind({ categorySlug: "servicos", serviceKind: "install", name: "Fotógrafo" })).toBe("install");
    expect(readyKind({ categorySlug: "servicos", serviceKind: null, name: "Foto Estúdio" })).toBe("photo");
    expect(readyKind({ categorySlug: "casa-e-construcao", name: "Construtora" })).toBe("install");
  });
});

describe("pesquisa de ramo no cadastro", () => {
  const cats: NicheCategory[] = [
    { id: "c-ele", slug: "eletronicos", name: "Eletrônicos", keywords: "celular,informatica" },
    { id: "c-moda", slug: "moda", name: "Moda e Roupas", keywords: "roupa" },
    { id: "c-serv", slug: "servicos", name: "Serviços", keywords: "eletricista,encanador,grafica" },
  ];
  it("foto e vídeo ficam em Serviços e avisam a tela", () => {
    for (const q of ["Fotografia", "fotógrafa", "fotogr", "foto", "fotos", "filmagem", "filmagens", "videomaker", "video maker", "estúdio fotográfico", "foto estúdio", "newborn", "ensaio newborn", "drone", "filmagem com drone", "fotógrafo de casamento"]) {
      expect(searchNiches(q, cats), q).toMatchObject({ status: "match", ids: ["c-serv"] });
      expect(isPhotoNiche(q), q).toBe(true);
    }
    expect(searchNiches("estúdio fotográfico", cats)).toMatchObject({ via: "Estúdio fotográfico" });
    expect(searchNiches("fotografia", cats)).toMatchObject({ via: "Fotografia" });
  });
  it("o que só parece foto não avisa, e os outros ramos ficam onde estavam", () => {
    for (const q of [...NOT_PHOTO, "impressão", "", "gráfica", "estúdio", "estúdio de tatuagem", "vidro"]) expect(isPhotoNiche(q), q).toBe(false);
    expect(searchNiches("video game", cats)).toMatchObject({ ids: ["c-ele"] });
    expect(searchNiches("estudio", cats)).toMatchObject({ status: "other", name: "Estúdio de tatuagem" });
    expect(searchNiches("gráfica", cats)).toMatchObject({ ids: ["c-serv"] });
  });
});

describe("o ramo", () => {
  it("existe, com dica própria, e “Outros serviços” não fala mais de fotografia", () => {
    expect(cleanServiceKind("photo")).toBe("photo");
    expect(SERVICE_KINDS.find((k) => k.id === "photo")).toEqual({ id: "photo", label: "Fotografia e vídeo", hint: "Ensaios, casamentos, festas, produtos e vídeos" });
    expect(SERVICE_KINDS.find((k) => k.id === "other")!.hint).not.toMatch(/foto/i);
    expect(SERVICE_KINDS.at(-1)!.id).toBe("other");
  });
  it("perguntas: ocasião com a data, quantas pessoas e onde", () => {
    const qs = startQuestions("photo");
    expect(qs.map((q) => q.label)).toEqual(["Qual é a ocasião e a data?", "Quantas pessoas?", "Em qual cidade e local vai ser?"]);
    expect(qs.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    expect(parseQuestions(qs)).toEqual(qs);
  });
  it("opções: quantidade de fotos, local e extras", () => {
    expect(optionPresets("photo").map((p) => [p.label, p.min, p.max])).toEqual([["Quantidade de fotos", 1, 1], ["Local", 1, 1], ["Extras", 0, 3]]);
    expect(optionPresets("photo")[2].choices).toEqual(["Álbum", "Fotos impressas", "Vídeo curto"]);
  });
  it("como você cobra: pacote de fotos primeiro, tudo do ramo", () => {
    const list = chargeOptions("photo");
    expect([...list.map((o) => o.mode)].sort()).toEqual([...CHARGE_MODES].sort());
    expect(list[0].mode).toBe("qty");
    expect(nbsp(list[0].sample)).toBe("10 fotos R$ 200,00 · 20 fotos R$ 320,00");
    expect(nbsp(list.find((o) => o.mode === "measure")!.sample)).toBe("R$ 200,00 a hora");
    expect(chargeTrade({ ...photo })).toBe("photo");
    expect(chargeTrade({ categorySlug: "servicos", serviceKind: null, name: "Foto Estúdio" })).toBe("photo");
    expect(emptyCharge("photo", "qty").qty.packs.map((p) => p.name)).toEqual(["10 fotos", "20 fotos", "40 fotos"]);
    expect(emptyCharge("photo", "measure").measure.unit).toBe("hora");
    expect(unitChoices("photo")[0]).toBe("hora");
    expect(packChoices("photo", [{ name: "10 fotos" }])).toEqual(["20 fotos", "40 fotos"]);
    // a palavra do que muda o preço concorda em todas as frases
    expect([flavorWord("photo"), flavorPlural(flavorWord("photo"))]).toEqual(["tipo", "tipos"]);
    expect(flavorTalk(chargeWire(emptyCharge("photo", "qty"), "photo").title)).toEqual({ word: "tipo", one: "um tipo", other: "Outro tipo", many: "tipos" });
  });
  it("exemplos: foto no lugar de pet e carro, e “outros” sem foto", () => {
    const e = catalogExamples({ kind: "service", categorySlug: "servicos", serviceKind: "photo" });
    expect(e.name).toBe("Ensaio fotográfico");
    expect(JSON.stringify(e)).not.toMatch(/pet|ve[ií]culo|cabelo/i);
    expect(e.options).toMatch(/estúdio ou externo/i);
    // planilha tem um preço só: nada de pacote nem de preço por hora
    expect(e.sheet.map((r) => r[0])).toEqual(["Fotos de aniversário infantil", "Ensaio gestante"]);
    expect(quotePlaceholder("service", "photo")).toMatch(/foto|ensaio/i);
    expect(quotePlaceholder("service", "other")).not.toMatch(/foto/i);
    expect(JSON.stringify(chargeOptions("other"))).not.toMatch(/foto/i);
  });
  it("aceita pedir orçamento mesmo com todos os preços fechados", () => {
    expect(acceptsQuotes({ kind: "service", categorySlug: "servicos", extraCategorySlug: null, serviceKind: "photo", catalogOnRequest: false, sellsVehicles: false, priceTypes: ["FIXED"] })).toBe(true);
  });
});

describe("lista pronta", () => {
  const menu = readyMenus(photo).services!;
  const build = (id: string) => {
    const row = menu.rows.find((r) => r.id === id)!;
    return readyProduct(photo, "services", id, row.slots.map((s) => s.example)) as ReadyProduct;
  };
  it("cada item com o jeito de cobrar dele", () => {
    expect(menu).toMatchObject({ title: "Comece pelos serviços de foto e vídeo", kind: "photo", kindLabel: "Fotografia e vídeo" });
    expect(menu.rows.map((r) => [r.name, r.mode])).toEqual([
      ["Ensaio fotográfico", "qty"],
      ["Fotos de aniversário infantil", "from"],
      ["Fotos de casamento", "quote"],
      ["Ensaio gestante", "from"],
      ["Ensaio de recém-nascido (newborn)", "from"],
      ["Foto para documento", "fixed"],
      ["Fotos de produto", "qty"],
      ["Cobertura de evento", "measure"],
      ["Vídeo de casamento, festa ou formatura", "quote"],
    ]);
    expect(menu.rows[0]).toMatchObject({ how: "por quantidade", slots: [{ label: "10 fotos", example: 20_000 }, { label: "20 fotos", example: 32_000 }, { label: "40 fotos", example: 50_000 }] });
    expect(menu.rows[7].how).toBe("preço por hora");
  });
  it("vira o item certo, com o preço que o cliente lê", () => {
    const text = (p: ReadyProduct) => nbsp(priceText(shownPrice({ ...p, promoPrice: null })));
    const shoot = build("ensaio-fotografico");
    expect([chargeMode(shoot), text(shoot), shoot.durationMin]).toEqual(["qty", "a partir de R$ 200,00 por 10 fotos", 60]);
    // "10 fotos" já diz tudo: nada de "10 unidades" embaixo
    const pack = shoot.options[0];
    expect(groupTitle(pack)).toBe("Quantas fotos?");
    expect(packLine({ ...shoot, promoPrice: null }, pack.choices[0])).toBe("");
    const hour = build("cobertura-de-evento");
    expect([chargeMode(hour), text(hour), hour.measure!.unit]).toEqual(["measure", "R$ 200,00 a hora", "hora"]);
    expect(build("video-de-casamento-festa-ou-formatura").questions).toEqual(startQuestions("photo"));
    expect(build("foto-para-documento").questions).toBeUndefined();
  });
  it("nenhum item faz o app perguntar escolha que não existe, e cada um tem desenho de foto ou vídeo", () => {
    for (const r of menu.rows) {
      const p = build(r.id);
      expect(choiceAsks({ name: p.name, description: "", options: p.options, requiresPrescription: false }, "service"), r.name).toEqual([]);
      expect(["📷", "🎥"], r.name).toContain(productEmoji(p, { slug: "servicos" }));
    }
  });
  it("título das quantidades: só “fotos” muda", () => {
    const g = (names: string[]) => ({ id: "q", name: "Quantidade", role: "pack" as const, min: 1, max: 1, choices: names.map((name, i) => ({ id: `${i}`, name, price: 0 })) });
    expect(groupTitle(g(["1 foto", "10 fotos"]))).toBe("Quantas fotos?");
    expect(groupTitle(g(["Meio cento", "Cento"]))).toBe("Quantos você quer?");
    expect(groupTitle(g(["10 fotos", "Completo"]))).toBe("Quantos você quer?");
  });
});

describe("desenho do item", () => {
  it("foto e filmagem; o que já tinha desenho continua", () => {
    const of = (name: string, slug = "servicos") => productEmoji({ name }, { slug });
    expect(["Ensaio smash the cake", "Foto 3x4", "Fotografia de casamento", "Ensaio newborn"].map((n) => of(n))).toEqual(["📷", "📷", "📷", "📷"]);
    expect(["Filmagem com drone", "Vídeo do casamento"].map((n) => of(n))).toEqual(["🎥", "🎥"]);
    expect(of("Vídeo game", "eletronicos")).toBe("📱");
    expect(of("Fotocópia")).toBe("🛠️");
    expect(of("Bolo com foto", "acai-e-doces")).toBe("🎂");
    expect(of("Cobertura de chocolate", "acai-e-doces")).toBe("🍫");
  });
});

describe("trabalhos primeiro", () => {
  const html = (e: React.ReactElement) => renderToStaticMarkup(e);
  it("o ramo começa pelas fotos, com exemplo dele", () => {
    expect(worksFirst(photo)).toBe(true);
    expect(portfolioSectionTitle(true, "photo")).toBe("Trabalhos realizados");
    const page = html(createElement(SuggestedWorks, { works: 0, kind: "photo", nextHref: "/x" }));
    expect(page).toContain("Ensaios, casamentos, aniversários…");
    expect(page).not.toMatch(/lembrancinha|Projeto de casa/i);
    expect(html(createElement(SuggestedWorks, { works: 0, kind: "project", nextHref: "/x" }))).toContain("Projeto de casa, reforma, regularização…");
    expect(html(createElement(SuggestedWorks, { works: 0, kind: null, nextHref: "/x" }))).toContain("Convites, lembrancinhas, decoração…");
  });
  it("formulário do trabalho: exemplo de ensaio, não de polimento", () => {
    const form = (serviceKind?: string) => html(createElement(PortfolioForm, { products: [], health: false, isService: true, storeSlug: "x", serviceKind }));
    expect(form("photo")).toContain("Ex.: Ensaio de 15 anos no parque");
    expect(form("photo")).not.toMatch(/Civic|m²|material usado/);
    expect(form()).toContain("Ex.: Polimento do Civic");
  });
  it("textos sem acento também contam (a loja já guarda normalizado)", () => {
    for (const t of PHOTO_TEXTS) expect(saysPhoto(normalize(t)), t).toBe(true);
  });
});
