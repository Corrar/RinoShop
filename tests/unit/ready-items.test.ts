/** Listas prontas da loja vazia: o que cada ramo vê e o que é gravado com os preços conferidos. */
import { describe, expect, it } from "vitest";
import { READY_ITEMS_MAX, collectReady, pickAll, slotKey, type ExtraRow } from "@/app/painel/produtos/ready-input";
import { buildMonthly } from "@/lib/monthly";
import { parseOptionGroups, resolveOptions, unitPrice } from "@/lib/cart";
import { chargeMode, readMeasure, readPacks } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { optionPriceError } from "@/lib/option-check";
import { priceText, shownPrice } from "@/lib/price-type";
import { readyMenus, readyProduct, worksFirst, type ReadyProduct, type ReadyStore } from "@/lib/ready-items";
import { startQuestions } from "@/lib/quote-questions";
import { SERVICE_KINDS } from "@/lib/service-kinds";
import { cleanDuration } from "@/lib/service-questions";
import { PACKS } from "@/lib/trade-packs";

const CATEGORIES = ["restaurantes", "lanches", "pizzarias", "acai-e-doces", "padarias", "mercados", "farmacias", "moda", "calcados", "beleza", "saude", "pet", "casa-e-construcao", "eletronicos", "automotivo", "servicos", "agro", "presentes", "outros"];
const build = (s: ReadyStore, menu: "services" | "items", id: string, prices: unknown) => {
  const p = readyProduct(s, menu, id, prices);
  if (typeof p === "string") throw new Error(`${id}: ${p}`);
  return p;
};
const text = (p: ReadyProduct) => priceText(shownPrice({ ...p, promoPrice: null })).replaceAll("\u00a0", " ");

describe("lista pronta de serviços", () => {
  it("barbearia: a lista da tela aprovada, com os três primeiros marcados", () => {
    const m = readyMenus({ categorySlug: "beleza", name: "Barbearia do Teste" });
    expect(m.first).toBe("services");
    expect(m.items).toBeNull();
    expect(m.services!.title).toBe("Comece pelos serviços da barbearia");
    expect(m.services!.rows.map((r) => [r.name, r.minutes, r.slots.map((s) => s.example)])).toEqual([
      ["Corte masculino", 30, [3500]],
      ["Barba", 30, [2500]],
      ["Corte + barba", 60, [5500]],
      ["Sobrancelha", 15, [1500]],
      ["Pezinho", 15, [1000]],
    ]);
    expect(m.services!.picked).toEqual(["corte-masculino", "barba", "corte-barba"]);
  });

  it("salão, unhas e nome próprio não viram barbearia", () => {
    const title = (name: string) => readyMenus({ categorySlug: "beleza", name }).services!.title;
    expect(title("Salão da Bárbara")).toBe("Comece pelos serviços do salão");
    expect(title("Studio Unhas & Cia")).toBe("Comece pelos serviços de unhas");
    expect(title("Espaço Bela")).toBe("Comece pelos serviços que você faz");
  });

  it("chave desligada: pet e lava-jato veem a lista, mas nada vem marcado", () => {
    const m = readyMenus({ categorySlug: "pet", offersServices: false });
    expect(m.first).toBe("items");
    expect(m.services).toMatchObject({ kind: "pet", picked: [] });
    expect(readyMenus({ categorySlug: "pet", offersServices: true }).first).toBe("services");
    expect(readyMenus({ categorySlug: "automotivo", sellsVehicles: true })).toMatchObject({ items: null, first: "services" });
    expect(readyMenus({ categorySlug: "lanches" }).services).toBeNull();
  });

  it("o que a loja já tem com o mesmo nome sai da lista", () => {
    const m = readyMenus({ categorySlug: "beleza", name: "Barbearia" }, ["BARBA", "Corte Masculino"]);
    expect(m.services!.rows.map((r) => r.name)).toEqual(["Corte + barba", "Sobrancelha", "Pezinho"]);
    expect(m.services!.picked).toEqual([]);
  });
});

describe("modelos prontos com o jeito de cobrar", () => {
  const sweets = { categorySlug: "acai-e-doces" };
  it("brigadeiro por cento, com preço por grupo de sabor", () => {
    const row = readyMenus(sweets).items!.rows.find((r) => r.name === "Brigadeiro")!;
    expect(row.slots.map((s) => s.label)).toEqual(["Tradicional · Meio cento", "Tradicional · Cento", "Especial · Meio cento", "Especial · Cento"]);
    expect(row.comes).toBe("Sabores: Ao leite, Beijinho, Cajuzinho, Ninho, Churros, Meio amargo");
    const p = build(sweets, "items", "brigadeiro", [7500, 13_000, 9000, 15_500]);
    expect(chargeMode(p)).toBe("qty");
    expect(text(p)).toBe("a partir de R$ 75,00 o meio cento");
    const form = readPacks(p)!;
    expect(form.flavor!.tiers.map((t) => [t.name, Object.values(t.prices), t.items.length])).toEqual([["Tradicional", [7500, 13_000], 3], ["Especial", [9000, 15_500], 3]]);
    // cento de um sabor especial
    const pack = p.options[0].choices[1].id;
    const special = p.options[1].choices[3].id;
    expect(unitPrice({ price: p.price, promoPrice: null }) + resolveOptions(p.options, [pack, special]).extra).toBe(15_500);
  });

  it("bolo por kg com sabores, e o preço que a pessoa digitou", () => {
    const p = build(sweets, "items", "bolo-por-kg", [8000, 9550]);
    expect(p.measure).toMatchObject({ unit: "kg", min: 1000, step: 500, weigh: true, serves: 10 });
    expect(text(p)).toBe("R$ 80,00 a R$ 95,50 o kg");
    expect(readMeasure(p)!.flavor!.items.map((i) => i.price)).toEqual([8000, 8000, 8000, 9550, 9550]);
  });

  it("pizza com um preço por tamanho e camiseta com um preço só", () => {
    const pizza = build({ categorySlug: "pizzarias" }, "items", "pizza-de-calabresa", [3000, 4500, 6000]);
    expect(text(pizza)).toBe("a partir de R$ 30,00");
    expect(pizza.options[0]).toMatchObject({ name: "Tamanho", role: "flavor", choices: [{ name: "Broto", price: 0 }, { name: "Média", price: 1500 }, { name: "Grande", price: 3000 }] });
    const shirt = build({ categorySlug: "moda" }, "items", "camiseta-basica", [3990]);
    expect(text(shirt)).toBe("R$ 39,90");
    expect(shirt.options[0].choices.map((c) => c.name)).toEqual(["P", "M", "G", "GG"]);
  });

  it("sob orçamento já nasce com as perguntas do cadastro", () => {
    const ask = (p: ReadyProduct) => p.questions?.map((q) => q.label);
    expect(ask(build(sweets, "items", "mesa-de-festa", []))).toEqual(["Qual é o tema?", "Quantas pessoas?", "Para que dia?"]);
    // serviço: as do ramo da lista, as mesmas de quem cadastra à mão
    const m = readyMenus({ categorySlug: "servicos", serviceKind: "project" }).services!;
    const quote = m.rows.find((r) => r.mode === "quote")!;
    expect(ask(build({ categorySlug: "servicos", serviceKind: "project" }, "services", quote.id, []))).toEqual(startQuestions("project").map((q) => q.label));
    expect(ask(build(sweets, "items", "bolo-por-kg", [8000, 9550]))).toBeUndefined();
  });

  it("nada é montado sem todos os preços, e o exemplo nunca entra no lugar do que falta", () => {
    for (const bad of [undefined, [], [7500], [7500, 13_000, 9000, null], [7500, 13_000, 9000, 0], [7500, 13_000, 9000, 1.5], ["7500", 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 999_999_999_999]])
      expect(readyProduct(sweets, "items", "brigadeiro", bad), JSON.stringify(bad)).toBe("price");
    expect(readyProduct(sweets, "items", "nao-existe", [100])).toBe("unknown");
    // item de outro ramo não entra
    expect(readyProduct({ categorySlug: "moda" }, "items", "brigadeiro", [1, 1, 1, 1])).toBe("unknown");
    expect(readyProduct({ categorySlug: "moda" }, "services", "banho", [100])).toBe("unknown");
  });

  it("toda linha de toda lista vira um produto que o app aceita, igual depois de ler do banco", () => {
    const stores: ReadyStore[] = [
      ...CATEGORIES.map((categorySlug) => ({ categorySlug })),
      ...SERVICE_KINDS.map((k) => ({ categorySlug: "servicos", serviceKind: k.id })),
      { categorySlug: "beleza", name: "Barbearia" },
      { categorySlug: "beleza", name: "Unhas" },
    ];
    let seen = 0;
    for (const s of stores) {
      const m = readyMenus(s);
      for (const menu of [m.services, m.items]) {
        if (!menu) continue;
        expect(new Set(menu.rows.map((r) => r.id)).size).toBe(menu.rows.length);
        for (const r of menu.rows) {
          seen++;
          if (r.mode !== "quote") expect(r.slots.length, r.name).toBeGreaterThan(0);
          if (r.slots.length > 1) expect(r.slots.every((x) => x.label), r.name).toBe(true);
          const p = build(s, menu.key, r.id, r.slots.map((x) => x.example ?? 10_000));
          expect(p.name.length).toBeLessThanOrEqual(80);
          expect(p.section.length).toBeLessThanOrEqual(40);
          expect(chargeMode(p), r.name).toBe(r.mode);
          expect(optionPriceError(p.options), r.name).toBeNull();
          expect(parseOptionGroups(JSON.parse(JSON.stringify(p.options))), r.name).toEqual(p.options);
          if (p.durationMin != null) expect(cleanDuration(p.durationMin)).toBe(p.durationMin);
          if (r.mode !== "quote") expect(p.price, r.name).toBe(Math.min(...r.slots.map((x) => x.example ?? 10_000)));
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
  });
});

describe("lista pronta da profissão", () => {
  const nutri: ReadyStore = { categorySlug: "saude", serviceKind: "health", trade: "nutri", name: "Nutri do Teste" };

  it("nutricionista: o retorno e a descrição da consulta vão junto", () => {
    const row = readyMenus(nutri).services!.rows.find((r) => r.name === "Consulta nutricional")!;
    expect(row).toMatchObject({ minutes: 60, back: 30 });
    const p = build(nutri, "services", row.id, [18_000]);
    expect(p).toMatchObject({ price: 18_000, durationMin: 60, returnDays: 30, description: PACKS.nutri.services.find((s) => s.name === row.name)!.description });
  });

  it("nutricionista: “Acompanhamento” por mês, desmarcado e sem preço inventado", () => {
    const menu = readyMenus(nutri).services!;
    const row = menu.rows.at(-1)!;
    expect(row).toMatchObject({ name: "Acompanhamento", mode: "qty", minutes: 60, how: "preço fechado por mês", slots: [{ label: "1 mês", example: null }, { label: "3 meses", example: null }] });
    expect(menu.picked).not.toContain(row.id);
    const built = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: null, rest: [] })!;
    expect(build(nutri, "services", row.id, [25_000, 60_000])).toMatchObject({ section: "Consultas", priceType: "FIXED", ...built });
    // só 3 meses: a outra fica de fora
    expect(build(nutri, "services", row.id, [null, 60_000]).options[0].choices.map((c) => c.name)).toEqual(["3 meses"]);
    for (const bad of [[], [null, null], [25_000], [0, 60_000]]) expect(readyProduct(nutri, "services", row.id, bad), JSON.stringify(bad)).toBe("price");
    // em outra profissão, e em item que não é por mês, nada muda
    expect(readyMenus({ ...nutri, trade: "psico" }).services!.rows.some((r) => r.slots.some((s) => s.example === null))).toBe(false);
    expect(readyProduct(nutri, "services", "retorno", [null])).toBe("price");
  });
  it("a tela manda só as durações com preço, e pede uma quando faltam todas", () => {
    const menus = [readyMenus(nutri).services!];
    const send = (prices: Record<string, string>) => collectReady(menus, new Set(["services/acompanhamento"]), prices, []);
    expect(send({ "services/acompanhamento/1": "600" })).toEqual({ input: { items: [{ menu: "services", id: "acompanhamento", prices: [null, 60_000] }], extra: [] } });
    expect(send({})).toEqual({ error: "Coloque o preço de Acompanhamento, 1 mês.", field: "services/acompanhamento/0" });
    expect(send({ "services/acompanhamento/0": "250", "services/acompanhamento/1": "abc" })).toMatchObject({ field: "services/acompanhamento/1" });
  });

  it("produto comum não ganha retorno nem descrição", () => {
    const p = build({ categorySlug: "acai-e-doces" }, "items", "mesa-de-festa", []);
    expect("returnDays" in p || "description" in p).toBe(false);
    expect(readyMenus({ categorySlug: "acai-e-doces" }).items!.rows.every((r) => r.back === null)).toBe(true);
  });

  it("sob orçamento sem pergunta própria usa as da profissão", () => {
    const adv: ReadyStore = { categorySlug: "servicos", name: "Advogada do Teste", serviceKind: "project" };
    for (const r of readyMenus(adv).services!.rows) {
      expect(r.mode, r.name).toBe("quote");
      expect(build(adv, "services", r.id, []).questions!.length, r.name).toBeGreaterThan(0);
    }
  });
});

describe("marcar todos", () => {
  const menu = readyMenus({ categorySlug: "beleza", name: "Barbearia" }).services!;
  it("marca a lista inteira e, de novo, desmarca só ela", () => {
    const all = pickAll(menu, new Set(["items/outro", "services/barba"]));
    expect(all.size).toBe(menu.rows.length + 1);
    expect([...pickAll(menu, all)]).toEqual(["items/outro"]);
  });
  it("a maior lista cabe no envio, com as duas abas marcadas", () => {
    for (const categorySlug of CATEGORIES)
      for (const k of SERVICE_KINDS) {
        const m = readyMenus({ categorySlug, serviceKind: k.id, offersServices: true });
        expect((m.services?.rows.length ?? 0) + (m.items?.rows.length ?? 0), categorySlug).toBeLessThanOrEqual(READY_ITEMS_MAX);
      }
    for (const pack of Object.values(PACKS)) expect(pack.services.length, pack.id).toBeLessThanOrEqual(READY_ITEMS_MAX);
  });
});

describe("começo por trabalhos", () => {
  it("projetos, festas e personalizados", () => {
    expect(worksFirst({ categorySlug: "servicos", serviceKind: "project" })).toBe(true);
    expect(worksFirst({ categorySlug: "presentes", tagline: "Lembrancinhas e convites" })).toBe(true);
    expect(worksFirst({ categorySlug: "servicos", tags: "decoração de festas" })).toBe(true);
    expect(worksFirst({ categorySlug: "beleza", name: "Barbearia" })).toBe(false);
    expect(worksFirst({ categorySlug: "presentes", name: "Bazar" })).toBe(false);
  });
});

describe("collectReady: o que a tela manda", () => {
  const m = readyMenus({ categorySlug: "pet" });
  const menus = [m.items!, m.services!];
  const prices = Object.fromEntries(menus.flatMap((x) => x.rows.flatMap((r) => r.slots.map((s, i) => [slotKey(x.key, r.id, i), centsToInput(s.example!)]))));
  const read = (picked: string[], more: Record<string, string> = {}, extras: ExtraRow[] = []) => collectReady(menus, new Set(picked), { ...prices, ...more }, extras);

  it("junta as duas abas, com o que a pessoa digitou", () => {
    expect(read(["items/coleira", "services/banho"], { "services/banho/0": "45" }, [
      { id: "a", menu: "services", name: " Passeio ", price: "30,50" },
      { id: "b", menu: "items", name: "", price: "" },
    ])).toEqual({
      input: {
        items: [{ menu: "items", id: "coleira", prices: [2490] }, { menu: "services", id: "banho", prices: [4500] }],
        extra: [{ menu: "services", name: "Passeio", price: 3050 }],
      },
    });
  });

  it("preço vazio, zero ou ilegível: diz qual falta e onde", () => {
    for (const bad of ["", "0", "0,00"]) expect(read(["items/caminha"], { "items/caminha/1": bad })).toEqual({ error: "Coloque o preço de Caminha, Média.", field: "items/caminha/1" });
    expect(read(["items/coleira"], { "items/coleira/0": "1,2,3" })).toMatchObject({ field: "items/coleira/0" });
    // linha desmarcada não atrapalha
    expect(read(["items/coleira"], { "items/caminha/1": "" })).toHaveProperty("input");
    expect(read([], {}, [{ id: "a", menu: "items", name: "", price: "10" }])).toMatchObject({ field: "a/nome" });
    expect(read([], {}, [{ id: "a", menu: "items", name: "Guia", price: "" }])).toEqual({ error: "Coloque o preço de Guia.", field: "a/preco" });
  });
});
