/** "Sua profissão" no cadastro e em Minha loja: o que já vem marcado, a lista pronta de cada uma e o botão. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StoreForm, type StoreFormData } from "@/components/painel/store-form";
import { picksFromList, TradePicker } from "@/components/painel/trade-picker";
import { asksTrade, signupTrade, tradeNiche, tradeTyping } from "@/lib/niche-search";
import { readyKind, readyMenus, readyProduct } from "@/lib/ready-items";
import { parseAgenda } from "@/lib/service-agenda";
import { parseBooking } from "@/lib/booking";
import type { TradeChoice } from "@/lib/store-save";
import { TRADES } from "@/lib/trade-kits";
import { cleanTradeKey, packOf, PACKS, tradeFits, tradeLabel, type TradeKey } from "@/lib/trade-packs";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("secao=servico"), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel/loja" }));

/** digita letra por letra; entre uma pesquisa e outra, apaga tudo */
const type = (words: string[], hint: TradeKey | "" = "") => {
  let s = { q: "", hint, base: hint };
  for (const w of words) {
    s = tradeTyping(s, "");
    for (let i = 1; i <= w.length; i++) s = tradeTyping(s, w.slice(0, i));
  }
  return s.hint;
};

describe("a profissão que a pesquisa do ramo diz", () => {
  it("reconhece o ramo, com erro leve e no meio da digitação", () => {
    for (const [q, t] of [["nutricionista", "nutri"], ["Nutrição", "nutri"], ["nutricionsta", "nutri"], ["nutricio", "nutri"], ["psicologia", "psico"], ["fisioterapeuta", "fisio"], ["consultório odontológico", "dentist"]] as const) expect(tradeNiche(q), q).toBe(t);
  });
  it("quem vende para a área, cuida de bicho, junta duas ou é de outro ramo não tem profissão", () => {
    for (const q of ["", "nu", "nutrição animal", "loja de nutrição", "psicologia e nutrição", "clínica médica", "pilates", "pizzaria"]) expect(tradeNiche(q), q).toBeNull();
  });
  it("apagar a pesquisa não apaga a profissão; procurar outro ramo, sim", () => {
    expect(type(["nutricionista"])).toBe("nutri");
    expect(type(["nutricionista", ""])).toBe("nutri");
    expect(type(["nutricionista", "dentista"])).toBe("dentist");
    expect(type(["nutricionista", "eletricista"])).toBe("eletricista");
    expect(type(["nutricionista", "pizzaria"])).toBe("");
    // rascunho que voltou: a pesquisa não volta junto
    expect(type([], "psico")).toBe("psico");
  });
  it("a escolha da pessoa vale mais que a pesquisa, e a pesquisa mais que o nome", () => {
    expect(signupTrade(null, "nutri", "Consultório Ana Prado")).toBe("nutri");
    expect(signupTrade(null, "", "Dentista Ana Prado")).toBe("dentist");
    expect(signupTrade(null, "", "Ana Prado")).toBeNull();
    expect(signupTrade("psico", "nutri", "Dentista Ana Prado")).toBe("psico");
    expect(signupTrade("other", "nutri", "Nutricionista Ana Prado")).toBe("other");
  });
});

describe("qualquer profissão da pesquisa fica na loja", () => {
  it("reconhece as outras, no meio da digitação, com erro leve e na frase", () => {
    for (const [q, t] of [["barbeiro", "barbeiro"], ["Barbearia", "barbeiro"], ["barbeir", "barbeiro"], ["manicre", "unhas"], ["eletricista", "eletricista"], ["professora de piano", "aulas"], ["aula de inglês", "idiomas"], ["fotógrafa", "fotografo"], ["tatuagem", "tatuagem"], ["veterinária", "veterinaria"], ["confeitaria", "confeitaria"], ["bolos", "confeitaria"], ["Casa de bolos", "confeitaria"]] as const) expect(tradeNiche(q), q).toBe(t);
  });
  it("quem vende, a palavra solta e o sem sentido não dizem profissão", () => {
    // materiais elétricos não são o eletricista; "designer" sozinho não é a de unhas; "maquiagem" é Cosméticos
    for (const q of ["elétrica", "materiais elétricos", "designer", "maquiagem", "pet shop", "loja de roupas", "pintura", "xkcdq", "pão", "constructor"]) expect(tradeNiche(q), q).toBeNull();
    expect(tradeNiche("maquiadora")).toBe("maquiagem");
  });
  it("a chave é conferida: valor inventado não entra", () => {
    for (const v of ["pirata", "constructor", "__proto__", "", null, 3, ["nutri"]]) expect(cleanTradeKey(v), String(v)).toBeNull();
    for (const id of Object.keys(PACKS)) expect(cleanTradeKey(id), id).toBe(id);
    expect(tradeLabel("barbeiro")).toBe("Barbeiro");
    expect(tradeLabel("confeitaria")).toBe("Confeitaria");
  });
  it("só fica quando serve para a categoria escolhida", () => {
    expect(tradeFits("barbeiro", ["beleza"])).toBe(true);
    expect(tradeFits("barbeiro", ["pizzarias"])).toBe(false);
    expect(tradeFits("eletricista", ["servicos"])).toBe(true);
    expect(tradeFits("eletricista", ["casa-e-construcao"])).toBe(true);
    expect(tradeFits("confeitaria", ["acai-e-doces"])).toBe(true);
    expect(tradeFits("confeitaria", ["servicos"])).toBe(false);
    expect(tradeFits("nutri", ["moda", "saude"])).toBe(true);
    // só "Outro" marcado
    expect(tradeFits("tatuagem", [])).toBe(true);
    // todas têm onde ficar
    for (const id of Object.keys(PACKS)) expect(tradeFits(id as TradeKey, ["servicos"]), id).toBe(true);
  });
  it("o que vai gravado: a pesquisa, depois o nome, e nada que não sirva", () => {
    const beauty = { slugs: ["beleza"] };
    expect(signupTrade(null, "barbeiro", "Espaço do Beto", beauty)).toBe("barbeiro");
    expect(signupTrade(null, "", "Barbearia Faísca", beauty)).toBe("barbeiro");
    expect(signupTrade(null, "unhas", "Barbearia Faísca", { slugs: ["pizzarias"] })).toBeNull();
    expect(signupTrade(null, "barbeiro", "Pizza do Beto", { slugs: ["pizzarias"] })).toBeNull();
    expect(signupTrade("nutri", "", "Ana Prado", { slugs: ["pizzarias"] })).toBeNull();
    expect(signupTrade("other", "barbeiro", "Ana Prado", beauty)).toBe("other");
    expect(signupTrade(null, "", "Kim Reis", { slugs: [], categoryOther: "Tatuagem" })).toBe("tatuagem");
    expect(signupTrade(null, "", "Ana Prado", beauty)).toBeNull();
  });
  it("a gravada vale mais que o nome no painel inteiro; trocou de categoria, volta o nome", () => {
    expect(packOf({ trade: "barbeiro", name: "Espaço do Beto", categorySlug: "beleza" })?.id).toBe("barbeiro");
    expect(packOf({ trade: "aulas", name: "Estúdio Barba Azul", categorySlug: "servicos" })?.id).toBe("aulas");
    expect(packOf({ trade: "barbeiro", name: "Pizzaria do Beto", categorySlug: "pizzarias" })).toBeNull();
    expect(packOf({ trade: "barbeiro", name: "Manicure Rê", categorySlug: "beleza", offersServices: false })?.id).toBe("barbeiro");
    expect(packOf({ trade: "eletricista", name: "Manicure Rê", categorySlug: "beleza" })?.id).toBe("unhas");
    expect(packOf({ trade: "confeitaria", name: "Bolos da Tainá", categorySlug: "acai-e-doces" })).toBeNull();
  });
});

describe("a pergunta da profissão", () => {
  it("só quando a pesquisa não disse e ela serve", () => {
    const ask = (searched: TradeKey | "", name: string, ...slugs: string[]) => asksTrade(searched, name, { slugs });
    expect(ask("", "Ana Prado", "saude")).toBe(true);
    expect(ask("nutri", "Ana Prado", "saude")).toBe(false);
    // Serviços: eletricista e professora de piano não veem nutricionista
    expect(ask("", "Ana Prado", "servicos")).toBe(false);
    expect(ask("eletricista", "Beto", "servicos")).toBe(false);
    expect(ask("aulas", "Lia", "servicos")).toBe(false);
    // o nome diz uma das quatro: já vem marcada e dá para trocar
    expect(ask("", "Dentista Ana Prado", "servicos")).toBe(true);
    // o nome diz outra de Saúde
    expect(ask("", "Fonoaudióloga Ana", "saude")).toBe(false);
    // pesquisa que não serve para a categoria não esconde
    expect(ask("confeitaria", "Ana Prado", "saude")).toBe(true);
    expect(ask("", "Dentista Ana", "beleza")).toBe(false);
  });
});

describe("lista pronta por profissão", () => {
  const rows = (trade: string, more: object = {}) => readyMenus({ categorySlug: "saude", trade, ...more }).services!.rows.map((r) => [r.name, r.minutes]);
  it("nutricionista: consulta, retorno e avaliação corporal, já marcados; o acompanhamento por mês, não", () => {
    expect(rows("nutri")).toEqual([["Consulta nutricional", 60], ["Retorno", 30], ["Avaliação corporal", 30], ["Acompanhamento", 60]]);
    expect(readyMenus({ categorySlug: "saude", trade: "nutri" }).services!.picked).toEqual(["consulta-nutricional", "retorno", "avaliacao-corporal"]);
  });
  it("vale pelo nome, em Serviços e na loja antiga que ficou no ramo errado", () => {
    const old = { categorySlug: "servicos", name: "Nutricionista Ana Prado", serviceKind: "install" };
    expect(readyMenus(old).services!.rows[0].name).toBe("Consulta nutricional");
    expect(readyMenus(old).services).toMatchObject({ kind: "health", kindLabel: "Saúde" });
    expect(readyKind({ categorySlug: "servicos", trade: "nutri" })).toBe("health");
  });
  it("as outras três têm a sua, sem serviço de outra profissão nem consulta online", () => {
    expect(rows("psico").map(([n]) => n)).toEqual(["Consulta", "Avaliação", "Terapia de casal"]);
    expect(rows("fisio").map(([n]) => n)).toEqual(["Avaliação", "Sessão de fisioterapia", "Atendimento em casa", "Drenagem linfática", "Aula de pilates"]);
    expect(rows("dentist").map(([n]) => n)).toEqual(["Avaliação", "Limpeza", "Consulta", "Restauração", "Clareamento", "Extração", "Manutenção do aparelho", "Atendimento infantil"]);
    for (const t of TRADES) {
      if (t.id !== "fisio") expect(JSON.stringify(rows(t.id)), t.id).not.toMatch(/fisioterapia/i);
      expect(JSON.stringify(rows(t.id)), t.id).not.toMatch(/online/i);
      // com duração, para o cliente poder marcar horário; dentista não anuncia preço (CFO, Resolução 118/2012)
      for (const r of readyMenus({ categorySlug: "saude", trade: t.id }).services!.rows)
        expect(readyProduct({ categorySlug: "saude", trade: t.id }, "services", r.id, r.slots.map((s) => s.example ?? 10_000)), r.name).toMatchObject({ durationMin: r.minutes, priceType: t.id === "dentist" ? "QUOTE" : "FIXED" });
      for (const r of readyMenus({ categorySlug: "saude", trade: t.id }).services!.rows) expect(r.minutes, r.name).toBeGreaterThan(0);
    }
  });
  it("sem profissão, Saúde continua com a lista geral", () => {
    expect(rows("", { name: "Clínica Central" }).map(([n]) => n)).toContain("Consulta");
    expect(rows("", { name: "Clínica Central" })).toHaveLength(4);
  });
});

describe("botões da profissão", () => {
  const html = (value: TradeChoice) => renderToStaticMarkup(createElement(TradePicker, { value, onChange: vi.fn(), label: "Sua profissão" }));
  it("mostra todas e Outra, com alvo de 44 px, e manda o que está marcado", () => {
    const h = html("nutri");
    for (const t of TRADES) expect(h).toContain(t.label);
    expect(h).toContain("Outra");
    expect(h).toContain('<input type="hidden" name="trade" value="nutri"/>');
    expect(h.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(h.match(/min-h-11/g)).toHaveLength(TRADES.length + 1);
  });
  it("nada marcado quando ninguém disse; Outra manda a escolha dela", () => {
    expect(html(null)).not.toContain('aria-checked="true"');
    expect(html(null)).toContain('name="trade" value=""');
    expect(html("other")).toContain('name="trade" value="other"');
    expect(html("other").match(/aria-checked="true"/g)).toHaveLength(1);
  });
});

describe("Profissão em Minha loja", () => {
  const html = (slug: string, more: Partial<StoreFormData> = {}) => {
    const store: StoreFormData = {
      slug: "ana", publicHref: null, name: "Ana Prado", tagline: "", description: "", categoryId: "c", extraCategoryId: null, categoryOther: null, logoUrl: null, coverUrl: null, brandColor: "#112233",
      whatsapp: null, phone: null, instagram: null, facebook: null, tiktok: null, youtube: null, website: null, email: null, pixKey: null, payments: ["PIX"], address: "", neighborhood: "Centro",
      deliveryAvailable: false, pickupAvailable: true, offersServices: false, catalogOnRequest: false, sellsVehicles: false, acceptsScheduled: false, serviceKind: null, trade: null, serviceAgenda: parseAgenda(null),
      booking: parseBooking(null), periodOrders: 0, untimedServices: [], calendarUrl: null, deliveryFee: null, deliveryZones: [], deliveryZonesOnly: false, deliveryTimeMin: null, deliveryTimeMax: null,
      priceLevel: 1, tags: "", openingHours: "{}", ratingAvg: 0, ratingCount: 0, verified: false, ...more,
    };
    const none = async () => ({ ok: true, url: null, message: "" });
    return renderToStaticMarkup(createElement(StoreForm, { store, categories: [{ id: "c", slug, name: "Categoria", icon: "Store", keywords: "", active: true }], neighborhoods: [], action: async () => null, calendarAction: none, googleDisconnectAction: none }));
  };
  it("aparece em Saúde e Serviços, já com a da loja; barbearia não vê a pergunta", () => {
    expect(html("saude", { trade: "nutri" })).toContain('name="trade" value="nutri"');
    expect(html("servicos")).toContain('name="trade" value=""');
    expect(html("beleza", { serviceKind: "beauty" })).not.toContain('name="trade"');
    // quem marcou Outra vê Outra marcada, na lista que tem também as que não estão nos botões
    const other = html("saude", { trade: "other" });
    expect(other).toContain('<option value="other" selected="">Outra</option>');
    expect(other).toContain('<option value="nutri">');
    expect(other).toContain('<option value="podologia">');
    expect(other.match(/name="trade"/g)).toHaveLength(1);
    // a do cadastro aparece e dá para trocar por outra que serve para a categoria, com alvo de 44 px
    const barber = html("beleza", { serviceKind: "beauty", trade: "barbeiro" });
    expect(barber).toMatch(/<select[^>]*name="trade"/);
    expect(barber).toContain('<option value="barbeiro" selected="">Barbeiro</option>');
    expect(barber).toContain('<option value="unhas">Manicure</option>');
    expect(barber).not.toContain('value="eletricista"');
    expect(barber).toContain('<option value="other">Outra</option>');
    expect(barber.match(/name="trade"/g)).toHaveLength(1);
    expect(barber).not.toMatch(/<option value="nutri"/);
    // reconhecida só pelo nome: a lista inteira, sem nada escolhido por ela
    for (const [slug, name] of [["beleza", "Barbearia do Téo"], ["servicos", "Eletricista Beto"]]) {
      const known = html(slug, { name });
      expect(known, name).toMatch(/<select[^>]*name="trade"/);
      expect(known, name).toContain('<option value="" selected="">Escolha</option>');
      expect(known.match(/name="trade"/g), name).toHaveLength(1);
    }
    expect(html("mercados", { name: "Mercado do Barbeiro" })).not.toContain('name="trade"');
    // trocou de categoria depois: ainda dá para mudar a profissão
    expect(html("beleza", { serviceKind: "beauty", trade: "nutri" })).toContain('name="trade"');
  });
});

describe("trocar a profissão em Minha loja", () => {
  it("quem marcou Outra ou uma fora das quatro escolhe na lista inteira: dá para voltar atrás", () => {
    expect(picksFromList("barbeiro")).toBe(true);
    expect(picksFromList("other")).toBe(true);
    // as quatro da pergunta, e quem nunca disse, ficam com os botões
    expect(picksFromList("nutri")).toBe(false);
    expect(picksFromList(null)).toBe(false);
  });
});
