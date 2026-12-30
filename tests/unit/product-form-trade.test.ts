/** Cadastro de serviço com a profissão da loja: fichas de um toque, exemplos, cuidados do conselho e o caso levado ao Assistente. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));
import { checkHere, nameHint, type FormItem } from "@/components/painel/charge/check";
import { fillCharge } from "@/components/painel/charge/fill";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
import { ChargeQuestion } from "@/components/painel/charge/question";
import { FilledNotice } from "@/components/painel/charge/starters";
import { itemStory, keptGuide } from "@/components/painel/guide/carry";
import { parseGuide } from "@/components/painel/guide/guide-state";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import { chargeTrade } from "@/lib/charge-mode";
import { MAX_STORY } from "@/lib/store-guide/limits";
import { professionOf, type Profession } from "@/lib/trade-fill";
import { PACKS, type PackId } from "@/lib/trade-packs";

const NEW: ProductFormData = { name: "", description: "", price: null, promoPrice: null, imageUrl: null, section: "Serviços", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
const of = (id: PackId): Profession => ({ pack: PACKS[id], missing: PACKS[id].services, consult: null });
const form = (id: PackId | null, over: Partial<ProductFormData> = {}, profession: Profession | null = id ? of(id) : null) => {
  const kind = id ? PACKS[id].kind : "health";
  return renderToStaticMarkup(createElement(ProductForm, { product: { ...NEW, ...over }, sections: ["Serviços"], category: { slug: "servicos", icon: "" }, kind: "service", trade: chargeTrade({ categorySlug: "servicos", serviceKind: kind }), serviceKind: kind, live: true, action: async () => null, profession, storeId: "loja1" }));
};
const none = () => {};

describe("Novo serviço", () => {
  it("nutricionista vê as fichas do que falta, com alvo de 44 px", () => {
    const html = form("nutri");
    for (const n of ["Consulta nutricional", "Retorno", "Avaliação corporal"]) expect(html).toMatch(new RegExp(`<button[^>]*aria-pressed="false"[^>]*min-h-11[^>]*>${n}<`));
    expect(html).toContain("Um toque e já vem preenchido");
    expect(html).not.toMatch(/[—–]/);
  });
  it("são até 6 à vista; o resto fica em Ver mais", () => {
    const eight = [...PACKS.barbeiro.services, ...PACKS.cabelo.services].slice(0, 8);
    const html = form("barbeiro", {}, { ...of("barbeiro"), missing: eight });
    expect(form("barbeiro")).not.toContain("Ver mais");
    expect(html.match(/data-starter/g)).toHaveLength(6);
    expect(html).toContain("Ver mais");
  });
  it("tudo cadastrado, item salvo ou loja sem profissão: sem fichas", () => {
    expect(form("nutri", {}, { ...of("nutri"), missing: [] })).not.toContain("data-starter");
    expect(form("nutri", { id: "p1", name: "Retorno", price: 9000 })).not.toContain("data-starter");
    expect(form(null)).not.toContain("data-starter");
  });
  it("produto de comida continua igual", () => {
    const food = professionOf({ categorySlug: "lanches", name: "Lanche do Teste" }, []);
    const html = renderToStaticMarkup(createElement(ProductForm, { product: NEW, sections: [], category: { slug: "lanches", icon: "" }, kind: "food", trade: "food", live: true, action: async () => null, profession: food }));
    expect(html).not.toContain("data-starter");
    expect(html).toContain("Promoção");
  });
  it("exemplos dos campos são da profissão", () => {
    const html = form("advogado");
    expect(html).toContain(PACKS.advogado.examples.description!);
    expect(form("nutri")).toContain(`Ex.: ${PACKS.nutri.examples.name ?? "Consulta nutricional"}`);
  });
  it("saúde não tem campo de promoção; a que já existe continua à vista para tirar", () => {
    const html = form("nutri", { id: "p1", name: "Consulta", price: 18_000 });
    expect(html).not.toContain('name="promoPrice"');
    expect(html).toContain(PACKS.nutri.careful.note!);
    expect(form("nutri", { id: "p1", name: "Consulta", price: 18_000, promoPrice: 15_000 })).toContain('name="promoPrice"');
    expect(form("barbeiro", { id: "p1", name: "Corte", price: 4_000 })).toContain('name="promoPrice"');
  });
});

describe("produto vendido por quem tem conselho", () => {
  it("livro de nutricionista tem campo de promoção; a consulta não", () => {
    const html = form("nutri", { id: "p1", name: "Livro de receitas", price: 5_000 });
    expect(html).toContain('name="promoPrice"');
    expect(html).not.toContain(PACKS.nutri.careful.note!);
  });
  it("trocar o jeito da ração não indica sob orçamento; o da vacina indica", () => {
    // o item novo já com nome (rascunho ou cópia) mostra a escolha com o jeito indicado
    expect(form("veterinaria", { name: "Ração 10kg" })).not.toContain("Indicado.");
    expect(form("veterinaria", { name: "Vacina V10" })).toContain(PACKS.veterinaria.careful.note!);
    expect(form("veterinaria")).toContain(PACKS.veterinaria.careful.note!);
  });
  it("na tela de conferir antes de salvar, ração com preço passa", () => {
    const item: FormItem = { name: "Ração 10kg", description: "", wire: chargeWire({ ...emptyCharge("pet", "fixed"), fixed: { ...emptyCharge("pet", "fixed").fixed, price: "120,00" } }, "pet"), rest: [], questions: [], minutes: null, promo: true };
    expect(checkHere(item, "pet", { pack: PACKS.veterinaria, consult: null })?.verdict.ok).toBe(true);
  });
});

describe("o jeito de cobrar pela profissão", () => {
  it("o pacote vem antes do palpite pelo nome", () => {
    expect(nameHint("Consulta nutricional", "health", null, PACKS.nutri).hint?.mode).toBe("fixed");
    expect(nameHint("Pacote de treinos", "other", null, PACKS.personal).hint?.mode).toBe("qty");
  });
  it("advogado: sob orçamento, com o motivo, e nunca “Tem preço certo?”", () => {
    for (const n of ["", "Consulta", "Contrato de aluguel"]) {
      const r = nameHint(n, "project", "quote", PACKS.advogado);
      expect(r.hint).toMatchObject({ mode: "quote", why: PACKS.advogado.careful.note });
      expect(r.warn).toBe(false);
    }
  });
  it("o que se vende tem preço: livro e ração não seguem a regra do atendimento", () => {
    for (const [n, trade, pack] of [["Livro de direito", "project", PACKS.advogado], ["Ração 10 kg", "pet", PACKS.veterinaria], ["Estojo de aparelho", "health", PACKS.dentist]] as const) expect(nameHint(n, trade, null, pack).hint?.mode, n).not.toBe("quote");
    // com tempo marcado é atendimento, mesmo com nome que o app não conhece
    expect(nameHint("Método Lua", "health", null, PACKS.dentist, 40).hint?.mode).toBe("quote");
  });
  it("na escolha, o indicado vem primeiro", () => {
    const html = renderToStaticMarkup(createElement(ChargeQuestion, { trade: "project", value: null, suggested: null, help: null, hint: nameHint("", "project", null, PACKS.advogado).hint, onPick: none, onHelp: none, onAnswer: none, onContinue: none }));
    expect(html.indexOf("Indicado.")).toBeLessThan(html.indexOf("Preço fixo"));
  });
});

describe("conferir na tela com a profissão", () => {
  const item = (over: Partial<FormItem> = {}): FormItem => ({ name: "Retorno", description: "", wire: chargeWire({ ...fillCharge(PACKS.nutri.services[1], "health"), fixed: { ...emptyCharge("health", "fixed").fixed, price: "250,00" } }, "health"), rest: [], questions: [], minutes: 30, promo: false, ...over });
  it("usa o tempo, a promoção e a consulta que estão na loja", () => {
    const pro = { pack: PACKS.nutri, consult: 18_000 };
    expect(checkHere(item(), "health", pro)?.verdict).toMatchObject({ ok: false, reason: expect.stringContaining("consulta") });
    expect(checkHere(item({ minutes: null }), "health", { ...pro, consult: null })?.verdict).toMatchObject({ ok: false, fix: { durationMin: 30 } });
    expect(checkHere(item({ promo: true }), "health", { ...pro, consult: null })?.verdict).toMatchObject({ ok: false, fix: { noPromo: true } });
    expect(checkHere(item({ minutes: null, promo: true }), "health")?.verdict.ok).toBe(true);
  });
});

describe("aviso do que foi preenchido", () => {
  it("curto, com Desfazer de 44 px e o preço que falta", () => {
    const html = renderToStaticMarkup(createElement(FilledNotice, { price: true, onUndo: none }));
    for (const t of ['role="status"', "Preenchi pelo que você faz.", "Falta só o seu preço.", "Desfazer", "min-h-11"]) expect(html).toContain(t);
    expect(renderToStaticMarkup(createElement(FilledNotice, { price: false, onUndo: none }))).not.toContain("Falta só");
  });
});

describe("o caso do item vai junto para o Assistente", () => {
  it("vira a história, com o que já foi escrito", () => {
    const s = itemStory({ name: "Consulta nutricional", description: "Plano alimentar.", minutes: 60, returns: 30, price: "180,00" });
    expect(s).toBe("Quero cadastrar: Consulta nutricional. Leva 1h. O cliente volta em 30 dias. Custa R$ 180,00. Plano alimentar.");
    expect(itemStory({ name: " ", description: "", minutes: 60, returns: null, price: "" })).toBe("");
    expect(itemStory({ name: "Item", description: "a".repeat(5000), minutes: null, returns: null, price: "" }).length).toBeLessThanOrEqual(MAX_STORY);
  });
  it("abre na tela de contar, e não perde a sugestão que estava lá", () => {
    const was = JSON.stringify({ ...parseGuide("{}"), stage: "topics", story: "antiga", more: "e à noite?" });
    expect(parseGuide(keptGuide(was, "nova"))).toMatchObject({ stage: "tell", story: "nova", more: "e à noite?" });
    expect(parseGuide(keptGuide(null, "nova"))).toMatchObject({ stage: "tell", story: "nova" });
  });
});
