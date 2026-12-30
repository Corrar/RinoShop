/** Fotografia e vídeo, segunda volta: os nomes e as frases do dia a dia, a data do evento e as telas que ainda falavam de outros ramos. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Finishes, Quantities } from "@/components/painel/charge/price-fields";
import { emptyCharge } from "@/components/painel/charge/form";
import { PortfolioForm } from "@/components/painel/portfolio-form";
import { ServiceQuestionsEditor } from "@/components/painel/service-questions-editor";
import { quoteHint, quotePlaceholder, wishPlaceholder } from "@/components/site/quote/quote-form";
import { buildOrderMessage, type OrderMessageInput } from "@/lib/cart";
import { chargeName, chargeOptions } from "@/lib/charge-mode";
import { catalogExamples } from "@/lib/catalog-examples";
import { isPhotoNiche, photoTyping, searchNiches, type NicheCategory } from "@/lib/niche-search";
import { startQuestions } from "@/lib/quote-questions";
import { readyKind, readyMenus, readyProduct, worksFirst, type ReadyProduct } from "@/lib/ready-items";
import { guessServiceKind, optionPresetsFor, saysPhoto, storeServiceKind } from "@/lib/service-kinds";
import { MAX_QUESTIONS, parseQuestions } from "@/lib/service-questions";
import { deliveryLabel, pickupLabel } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";

const guess = (name: string, more: object = {}) => guessServiceKind({ categorySlug: "servicos", name, ...more });
const html = (e: React.ReactElement) => renderToStaticMarkup(e);
const photo = { categorySlug: "servicos", serviceKind: "photo" };

describe("nomes comuns de quem fotografa", () => {
  const YES = [
    "João Foto e Vídeo", "Lima Foto & Vídeo", "Vídeo e Foto Lima", "Fotos e vídeos", "Ana Fotos", "Studio Ana Fotos", "Fotos de casamento", "Fotos de Casamento Lima", "Fotos para formatura", "Fotos profissionais",
    "Fotos de casamento, 15 anos e batizado", "Book Fotográfico Lima", "Produtora de vídeo Lima", "Editor de vídeo", "Vídeos institucionais", "Retratista", "Cameraman", "Ensaio de 15 anos", "Ensaio de gestante",
    "Ensaio de família", "Imagens aéreas com drone", "Fotografia e impressão de álbuns", "Trabalho com fotografia e vídeo",
  ];
  const NO = [
    "Câmeras e fotografia", "Camisetas com fotografia", "Quadros e fotografias", "Maquiagem para ensaio fotográfico", "Decoração para ensaio fotográfico", "Aluguel de vestidos e roupas para ensaio newborn",
    "Roupas para ensaio gestante", "Instalação de sistema de filmagem", "Instalação de câmeras e gravação de vídeos", "Som, luz e filmagem", "Buffet, decoração e fotografia", "Convites, banners e fotografia",
    "Notebooks para edição de vídeos e jogos", "Quadros, espelhos e fotografias", "Celulares, drones e gravação de vídeos", "Loja de foto e vídeo", "Loja de fotos", "Revelação de fotos de festas",
    "Canecas com fotos", "Canecas e fotos", "Fotos e revelação", "Equipamentos de foto e vídeo",
  ];
  it("reconhece", () => {
    for (const t of YES) expect(guess(t), t).toBe("photo");
  });
  it("outro negócio que só cita foto ou vídeo não muda", () => {
    // buffet e maquiagem também não instalam nada
    for (const t of NO) expect(guess(t), t).toBe(t.startsWith("Buffet") ? "other" : t.startsWith("Maquiagem") ? "beauty" : "install");
  });
  it("a frase não fala mais alto que o nome da loja, e o nome não perde para um detalhe da descrição", () => {
    expect(guess("Gráfica Central", { tagline: "Fotografia" })).toBe("install");
    expect(guess("Buffet Alegria", { tagline: "Festas e filmagem" })).toBe("other");
    expect(guess("Ana Fotografia", { description: "Cenário, roupas e maquiagem inclusos" })).toBe("photo");
    expect(guess("Ana Fotografia", { description: "Revelação na hora e xerox" })).toBe("install");
  });
  it("a dica da tela não vale quando o nome ou o ramo escrito diz gráfica ou cópia", () => {
    expect(guess("Gráfica Rápida", { hint: "photo" })).toBe("install");
    expect(guess("Ana Lima", { hint: "photo" })).toBe("photo");
    expect(guessServiceKind({ categorySlug: "outros", name: "Ana", categoryOther: "Fotocópias", hint: "photo" })).toBe("other");
  });
});

describe("pesquisa do cadastro", () => {
  const cats: NicheCategory[] = [
    { id: "c-ele", slug: "eletronicos", name: "Eletrônicos", keywords: "celular,informatica" },
    { id: "c-casa", slug: "casa-e-construcao", name: "Casa e Construção", keywords: "" },
    { id: "c-serv", slug: "servicos", name: "Serviços", keywords: "eletricista,encanador,grafica" },
  ];
  it("as frases que as pessoas escrevem levam a Serviços e avisam a tela", () => {
    for (const q of ["foto e vídeo", "fotos e vídeos", "fotos de casamento", "fotos de festa", "tirar fotos", "edição de fotos", "book fotográfico", "retratista", "vídeo", "vídeos", "produtora de video", "ensaio de familia", "fotos profissionais"]) {
      expect(searchNiches(q, cats), q).toMatchObject({ status: "match", ids: ["c-serv"] });
      expect(isPhotoNiche(q), q).toBe(true);
    }
    for (const q of ["vídeo game", "videolocadora", "fotocópia", "revelação de fotos", "loja de fotos", "curso de fotografia"]) expect(isPhotoNiche(q), q).toBe(false);
    expect(searchNiches("video game", cats)).toMatchObject({ ids: ["c-ele"] });
  });
  /** digita letra por letra, como no celular */
  const type = (words: (string | "apagar" | "limpar")[], hint = false) => {
    let s = { q: "", hint, base: hint };
    for (const w of words) {
      if (w === "limpar") s = photoTyping(s, "");
      else if (w === "apagar") while (s.q) s = photoTyping(s, s.q.slice(0, -1));
      else for (let i = 1; i <= w.length; i++) s = photoTyping(s, w.slice(0, i));
    }
    return s.hint;
  };
  it("com Serviços marcado, a pesquisa nova liga e desliga a dica", () => {
    for (const w of ["foto", "newborn", "fotógrafo", "drone", "filmagem"]) expect(type([w]), w).toBe(true);
    expect(type(["fotografo", "apagar"])).toBe(true);
    expect(type(["fotografo", "apagar", "eletricista"])).toBe(false);
    expect(type(["fotografo", "limpar", "eletricista"])).toBe(false);
    expect(type(["eletricista"], true)).toBe(false);
    expect(type(["fotografo", "eletricista"])).toBe(false);
    // procurar a segunda categoria não apaga o que já foi dito, e o que passou por "foto" no caminho não conta
    expect(type(["fotografo", "limpar", "papelaria"])).toBe(true);
    expect(type(["videogame"])).toBe(false);
    expect(type(["fotocopia"])).toBe(false);
    expect(type(["fotografia", "limpar", "xyz"])).toBe(true);
  });
});

describe("loja de produto continua como era", () => {
  it("citar vídeo ou foto não troca a lista nem o começo", () => {
    expect(worksFirst({ categorySlug: "eletronicos", description: "Fotografia e gravação de vídeos" })).toBe(false);
    expect(readyKind({ categorySlug: "eletronicos", tagline: "Fotografia" })).toBe("other");
    expect(readyKind({ categorySlug: "casa-e-construcao", description: "Fotógrafo" })).toBe("install");
    expect(readyKind({ categorySlug: "outros", categoryOther: "Fotografia" })).toBe("photo");
    expect(storeServiceKind({ categorySlug: "servicos", name: "Ana Lima", tags: "fotografia,casamento" })).toBe("photo");
  });
});

describe("a data e o lugar chegam ao fotógrafo", () => {
  const menu = readyMenus(photo).services!;
  const labels = (id: string) => {
    const row = menu.rows.find((r) => r.id === id)!;
    const p = readyProduct(photo, "services", id, row.slots.map((s) => s.example)) as ReadyProduct;
    expect(parseQuestions(p.questions ?? [])).toEqual(p.questions ?? []);
    expect((p.questions ?? []).length).toBeLessThanOrEqual(MAX_QUESTIONS);
    return p.questions?.map((q) => [q.label, q.required]);
  };
  it("a sacola não vai longe o bastante para uma festa: a pergunta leva a data", () => {
    expect(startQuestions("photo").map((q) => [q.label, q.required])).toEqual([["Qual é a ocasião e a data?", true], ["Quantas pessoas?", false], ["Em qual cidade e local vai ser?", true]]);
  });
  it("casamento pergunta a data dele; festa e cobertura por hora também perguntam data e lugar", () => {
    expect(labels("fotos-de-casamento")).toEqual([["Qual é a data do casamento?", true], ["Quantas pessoas?", false], ["Em qual cidade e local vai ser?", true]]);
    expect(labels("fotos-de-aniversario-infantil")).toEqual([["Qual é a data da festa?", true], ["Em qual cidade e local vai ser?", true]]);
    expect(labels("cobertura-de-evento")).toEqual([["Qual é a ocasião e a data?", true], ["Em qual cidade e local vai ser?", true]]);
    expect(labels("foto-para-documento")).toBeUndefined();
  });
  it("festa e casamento já vêm marcados, newborn não; e a conta de hora fecha com a da festa", () => {
    expect(menu.picked).toEqual(["ensaio-fotografico", "fotos-de-aniversario-infantil", "fotos-de-casamento"]);
    const party = menu.rows.find((r) => r.id === "fotos-de-aniversario-infantil")!;
    const hour = menu.rows.find((r) => r.id === "cobertura-de-evento")!;
    expect(party.slots[0].example).toBe(hour.slots[0].example! * (party.minutes! / 60));
  });
  it("onde vai ser: nem “No local” (o endereço do fotógrafo) nem só a casa do cliente", () => {
    expect([pickupLabel("service", "photo"), deliveryLabel("service", "photo")]).toEqual(["No estúdio ou local combinado", "Na sua casa ou evento"]);
    expect([pickupLabel("service", "pet"), deliveryLabel("service"), pickupLabel("food", "photo")]).toEqual(["No local", "No seu endereço", "Retirada"]);
    const msg = (serviceKind?: string) =>
      buildOrderMessage({ storeName: "X", lines: [], totals: { subtotal: 0, discount: 0, deliveryFee: null, deliveryCharged: null, deliveryDiscount: 0, loyaltyDiscount: 0, total: 0, coupon: null, estimate: null } as unknown as OrderMessageInput["totals"], mode: "PICKUP", customer: { name: "Bia" } as OrderMessageInput["customer"], payment: null, kind: "service", serviceKind });
    expect(msg("photo")).toContain("*Atendimento no estúdio ou no local combinado*");
    expect(msg("pet")).toContain("*Atendimento no local*");
  });
  it("“Pedir orçamento parecido” já vem escrito: a dica embaixo lembra o que falta", () => {
    expect(quoteHint("service", "photo")).toBe("Conte a ocasião, a cidade, o local e quantas pessoas.");
    expect(wishPlaceholder("service", "photo")).toBe("Ex.: sábado, 15 de maio");
    for (const k of ["pet", "other", null]) expect([quoteHint("service", k), wishPlaceholder("service", k)]).toEqual([null, "Ex.: até sexta, de manhã"]);
    expect(quotePlaceholder("service", "photo")).toMatch(/aniversário/);
  });
});

describe("telas do fotógrafo", () => {
  it("cobra por hora: o nome do jeito diz hora, só neste ramo", () => {
    expect(chargeOptions("photo").find((o) => o.mode === "measure")!.name).toBe("Por hora ou diária");
    expect(chargeName("measure", "photo")).toBe("Por hora ou diária");
    expect([chargeName("measure", "pet"), chargeName("qty", "photo")]).toEqual(["Por kg ou medida", "Por quantidade"]);
  });
  it("por quantidade não oferece “Quantidade de fotos” de novo", () => {
    expect(optionPresetsFor("photo", "qty").map((p) => p.label)).toEqual(["Local", "Extras"]);
    expect(optionPresetsFor("photo", "from").map((p) => p.label)).toEqual(["Quantidade de fotos", "Local", "Extras"]);
    expect(optionPresetsFor("beauty", "qty").map((p) => p.label)).toEqual(["Comprimento do cabelo", "Adicionais"]);
  });
  it("exemplos falam de foto, e os outros ramos seguem iguais", () => {
    const ask = (example?: string) => html(createElement(ServiceQuestionsEditor, { initial: [{ id: "a", label: "", kind: "text" as const, required: false }], presets: [], example }));
    expect(ask("Qual é a ocasião?")).toContain("Ex.: Qual é a ocasião?");
    expect(ask()).toContain("Ex.: Modelo do carro");
    const form = (serviceKind?: string) => html(createElement(PortfolioForm, { products: [], health: false, isService: true, storeSlug: "x", serviceKind }));
    expect(form("photo")).toContain("um ensaio, um casamento, um aniversário");
    expect(form("photo")).not.toMatch(/reforma|lavagem/);
    expect(form()).toContain("um projeto, uma reforma, um bolo, um corte");
    const qty = (trade: "photo" | "pet") => {
      const c = emptyCharge(trade, "qty");
      c.qty.packs = [{ id: "n", name: "", price: "", own: true }];
      return html(createElement(Quantities, { form: c, change: () => {}, trade, err: () => undefined, wire: "" }));
    };
    expect(qty("photo")).toContain("Ex.: 60 fotos");
    expect(qty("pet")).toContain("Ex.: 25 unidades");
    const e = catalogExamples({ kind: "service", categorySlug: "servicos", serviceKind: "photo" });
    expect(e.description).toMatch(/celular ou impressas/);
    expect(e.questions).toMatch(/ocasião/);
    expect(catalogExamples({ kind: "service", serviceKind: "pet" }).questions).toMatch(/modelo do carro/);
  });
  it("por hora, foto não pergunta material (a não ser que já tenha)", () => {
    const show = (trade: "photo" | "other", finishes = 0) => {
      const c = emptyCharge(trade, "measure");
      if (finishes) c.measure.finishes = [{ id: "f", name: "Álbum", how: "once", price: "50" }];
      return html(createElement(Finishes, { form: c, change: () => {}, trade, err: () => undefined, wire: "" }));
    };
    expect(show("photo")).toBe("");
    expect(show("photo", 1)).toContain("Álbum");
    expect(show("other")).toContain("Algum material ou acabamento muda o preço?");
  });
});

describe("desenho do item", () => {
  it("roupa de bebê e quadro não viram câmera", () => {
    for (const n of ["Body newborn", "Macacão newborn", "Saída maternidade newborn", "Moldura para fotografia", "Livro de fotografia"]) expect(productEmoji({ name: n, section: "Bebê" }, { slug: "moda" }), n).not.toBe("📷");
    expect(productEmoji({ name: "Body newborn", section: "Bebê" }, { slug: "moda" })).toBe("🍼");
  });
  it("na loja de foto, todo item é foto ou vídeo: nada de martelo nem hambúrguer", () => {
    for (const n of ["Casamento", "15 anos", "Álbum 20x30", "Making of", "Smash the cake", "Gestante", "Formatura", ""]) expect(productEmoji({ name: n }, { slug: "servicos" }, "photo"), n).toBe("📷");
    for (const n of ["Edição de vídeo", "Filmagem", "Vídeo curto"]) expect(productEmoji({ name: n }, { slug: "servicos" }, "photo"), n).toBe("🎥");
    expect(productEmoji({ name: "Casamento" }, { slug: "servicos" }, "install")).toBe("🛠️");
  });
  it("saysPhoto aguenta texto vazio e comprido", () => {
    expect(saysPhoto("")).toBe(false);
    expect(saysPhoto("a ".repeat(5000))).toBe(false);
  });
});
