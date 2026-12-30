import {
  PACK_GROUP,
  PACK_PRESETS,
  buildFlavors,
  buildMeasure,
  buildPacks,
  chargeTrade,
  flavorPlural,
  type ChargeMode,
} from "./charge-mode";
import type { OptionGroup } from "./cart";
import { MAX_MONEY_CENTS } from "./format";
import { buildMonthly, monthlyKit, monthsName, type Monthly, type Months } from "./monthly";
import { UNIT, defaultMeasure, type Measure, type MeasureUnit } from "./measure";
import type { PriceType } from "./price-type";
import { startQuestions, withIds } from "./quote-questions";
import { cleanServiceKind, defaultServiceKind, kindOrPhoto, serviceKindLabel, serviceMenu, type ServiceKind, type ServiceSuggestion } from "./service-kinds";
import type { ServiceQuestion } from "./service-questions";
import { startAsks } from "./trade-fill";
import { tradeInfo, tradeOf } from "./trade-kits";
import { packOf } from "./trade-packs";
import { normalize, slugify } from "./utils";
import { storeKindOf } from "./verticals";

/* ==========================================================================
   Loja vazia: listas prontas com o jeito de cobrar de cada item já montado
   (cento, kg, tamanho…). O preço daqui é só exemplo: a tela mostra todos, a
   pessoa confere, e o servidor só grava o que ela mandou (nunca o exemplo).
   Regras puras; a gravação fica em painel/produtos/ready-actions.ts.
   ========================================================================== */

type Tier = { name: string; items: readonly string[] };
type Def = {
  name: string;
  section: string;
  mode: ChargeMode;
  /** exemplos em centavos, na ordem dos campos: para cada grupo de sabores, cada quantidade */
  prices: readonly number[];
  /** por quantidade: nome e unidades (sem elas, o nome já diz tudo: "10 fotos") */
  packs?: readonly (readonly [string, number?])[];
  /** o que o cliente escolhe (sabor, tamanho): cada grupo tem um preço */
  flavor?: { word: string; tiers: readonly Tier[] };
  measure?: { unit: MeasureUnit; serves?: number };
  /** por mês: as durações da linha. Sem preço de exemplo; em branco, a loja não vende aquela */
  months?: readonly Months[];
  minutes?: number | null;
  questions?: ServiceSuggestion["questions"];
  /** em quantos dias o cliente costuma voltar */
  returnDays?: number;
  /** uma linha do que está incluso */
  description?: string;
};

const HALF: readonly (readonly [string, number])[] = [["Meio cento", 50], ["Cento", 100]];
const each = (word: string, names: readonly string[]) => ({ word, tiers: names.map((n) => ({ name: n, items: [n] })) });
const same = (word: string, items: readonly string[]) => ({ word, tiers: [{ name: "", items }] });

const fixed = (name: string, section: string, price: number): Def => ({ name, section, mode: "fixed", prices: [price] });
const from = (name: string, section: string, price: number): Def => ({ name, section, mode: "from", prices: [price] });
const quote = (name: string, section: string): Def => ({ name, section, mode: "quote", prices: [] });
/** um preço para cada tamanho */
const sized = (name: string, section: string, sizes: Readonly<Record<string, number>>, word = "Tamanho"): Def => ({
  name, section, mode: "fixed", prices: Object.values(sizes), flavor: each(word, Object.keys(sizes)),
});
/** o cliente escolhe, e o preço é um só */
const pick = (name: string, section: string, price: number, word: string, items: readonly string[]): Def => ({ name, section, mode: "fixed", prices: [price], flavor: same(word, items) });
const packs = (name: string, section: string, list: Def["packs"], prices: readonly number[], flavors?: readonly string[], word = "Sabor"): Def => ({
  name, section, mode: "qty", packs: list, prices, ...(flavors ? { flavor: same(word, flavors) } : {}),
});
const by = (name: string, section: string, unit: MeasureUnit, price: number): Def => ({ name, section, mode: "measure", prices: [price], measure: { unit } });

const PARTY_SNACK = packs("Salgado de festa", "Para festas", HALF, [5500, 10_000], ["Coxinha", "Bolinha de queijo", "Risole", "Quibe"]);
const CAKE: Def = {
  name: "Bolo por kg", section: "Bolos", mode: "measure", prices: [7500, 9000], measure: { unit: "kg", serves: 10 },
  flavor: { word: "Sabor", tiers: [{ name: "Tradicional", items: ["Brigadeiro", "Prestígio", "Doce de leite"] }, { name: "Especial", items: ["Ninho com morango", "Nozes"] }] },
};
const CLOTHES = ["P", "M", "G", "GG"];
const SODA = pick("Refrigerante lata", "Bebidas", 600, "Sabor", ["Cola", "Guaraná", "Laranja"]);

/** Itens prontos pela categoria da loja; categoria que não está aqui cadastra do zero */
const ITEMS = new Map<string, { title: string; list: readonly Def[] }>([
  ["acai-e-doces", { title: "Comece pelos doces mais pedidos", list: [
    { name: "Brigadeiro", section: "Doces", mode: "qty", packs: HALF, prices: [7500, 13_000, 9000, 15_500],
      flavor: { word: "Sabor", tiers: [{ name: "Tradicional", items: ["Ao leite", "Beijinho", "Cajuzinho"] }, { name: "Especial", items: ["Ninho", "Churros", "Meio amargo"] }] } },
    CAKE,
    pick("Bolo de pote", "Doces", 1200, "Sabor", ["Brigadeiro", "Ninho", "Prestígio"]),
    fixed("Fatia de bolo", "Bolos", 1200),
    sized("Açaí", "Açaí", { "300 ml": 1400, "500 ml": 1900, "700 ml": 2400 }),
    PARTY_SNACK,
    from("Bolo decorado", "Bolos", 12_000),
    quote("Mesa de festa", "Para festas"),
  ] }],
  ["padarias", { title: "Comece pelos itens da padaria", list: [
    by("Pão francês", "Pães", "kg", 1800),
    by("Pão de queijo", "Pães", "100g", 600),
    pick("Salgado assado", "Salgados", 800, "Sabor", ["Frango", "Presunto e queijo", "Carne"]),
    fixed("Bolo caseiro", "Bolos", 2500),
    CAKE,
    PARTY_SNACK,
    by("Torta salgada", "Para festas", "kg", 6500),
    sized("Café", "Bebidas", { Pequeno: 400, Grande: 700 }),
  ] }],
  ["lanches", { title: "Comece pelos lanches mais pedidos", list: [
    fixed("X-Salada", "Lanches", 2200),
    fixed("X-Bacon", "Lanches", 2600),
    pick("Pastel", "Pastéis", 1000, "Sabor", ["Carne", "Queijo", "Pizza", "Frango"]),
    sized("Batata frita", "Porções", { Meia: 1800, Inteira: 3000 }),
    packs("Salgados fritos", "Para festas", HALF, [5000, 9000], ["Coxinha", "Bolinha de queijo", "Risole", "Quibe"]),
    SODA,
  ] }],
  ["pizzarias", { title: "Comece pelas pizzas mais pedidas", list: [
    ...["Pizza de mussarela", "Pizza de calabresa", "Pizza portuguesa", "Pizza de frango com catupiry"].map((n, i) =>
      sized(n, "Pizzas", { Broto: 3000 + i * 300, Média: 4200 + i * 300, Grande: 5500 + i * 300 })),
    pick("Esfiha aberta", "Esfihas", 700, "Sabor", ["Carne", "Queijo", "Calabresa"]),
    pick("Refrigerante 2 litros", "Bebidas", 1400, "Sabor", ["Cola", "Guaraná", "Laranja"]),
  ] }],
  ["restaurantes", { title: "Comece pelos pratos mais pedidos", list: [
    sized("Marmita", "Marmitas", { Pequena: 1800, Média: 2200, Grande: 2700 }),
    by("Comida por kg", "Marmitas", "kg", 6990),
    fixed("Prato do dia", "Pratos", 2800),
    by("Carne assada", "Assados", "kg", 8000),
    sized("Porção de batata", "Porções", { Meia: 2000, Inteira: 3400 }),
    SODA,
    quote("Almoço para empresa", "Encomendas"),
  ] }],
  ["mercados", { title: "Comece pelos itens que mais saem", list: [
    by("Banana", "Hortifruti", "kg", 600),
    by("Tomate", "Hortifruti", "kg", 900),
    by("Carne moída", "Açougue", "kg", 3500),
    by("Queijo mussarela", "Frios", "100g", 550),
    packs("Ovos", "Mercearia", [["Dúzia", 12], ["Cartela com 30", 30]], [1200, 2500]),
    from("Cesta básica", "Mercearia", 12_000),
  ] }],
  ["moda", { title: "Comece pelas peças que mais saem", list: [
    pick("Camiseta básica", "Camisetas", 3990, "Tamanho", CLOTHES),
    pick("Calça jeans", "Calças", 11_990, "Tamanho", ["36", "38", "40", "42", "44", "46"]),
    pick("Vestido", "Vestidos", 8990, "Tamanho", CLOTHES),
    packs("Meia", "Acessórios", [["1 par", 1], ["Kit com 3 pares", 3]], [1200, 3000]),
    from("Ajuste de roupa", "Ajustes", 2000),
    quote("Uniforme personalizado", "Sob medida"),
  ] }],
  ["calcados", { title: "Comece pelos calçados que mais saem", list: [
    pick("Tênis", "Tênis", 15_990, "Número", ["34", "35", "36", "37", "38", "39", "40", "41", "42"]),
    pick("Sandália", "Sandálias", 7990, "Número", ["34", "35", "36", "37", "38", "39"]),
    pick("Chinelo", "Chinelos", 2990, "Número", ["35/36", "37/38", "39/40", "41/42"]),
    packs("Meia", "Acessórios", [["1 par", 1], ["Kit com 3 pares", 3]], [1200, 3000]),
  ] }],
  ["pet", { title: "Comece pelos produtos que mais saem", list: [
    by("Ração a granel", "Rações", "kg", 1500),
    by("Petisco a granel", "Petiscos", "100g", 800),
    pick("Coleira", "Acessórios", 2490, "Tamanho", ["P", "M", "G"]),
    sized("Caminha", "Acessórios", { Pequena: 7900, Média: 10_900, Grande: 14_900 }),
    fixed("Areia para gato", "Higiene", 2500),
  ] }],
  ["casa-e-construcao", { title: "Comece pelos itens que mais saem", list: [
    by("Fio elétrico", "Elétrica", "m", 350),
    by("Piso cerâmico", "Pisos", "m2", 3990),
    packs("Tijolo", "Construção", [["Cento", 100], ["Milheiro", 1000]], [12_000, 95_000]),
    packs("Parafuso com bucha", "Ferragens", [["10 unidades", 10], ["Cento", 100]], [600, 4000]),
    sized("Tinta para parede", "Tintas", { "3,6 litros": 8900, "18 litros": 32_900 }),
    quote("Móvel planejado", "Sob medida"),
  ] }],
  ["eletronicos", { title: "Comece pelos produtos que mais saem", list: [
    fixed("Película de vidro", "Celular", 2500),
    pick("Capinha", "Celular", 3500, "Modelo", ["iPhone", "Samsung", "Motorola", "Xiaomi"]),
    fixed("Carregador", "Acessórios", 4900),
    pick("Cabo USB", "Acessórios", 2500, "Modelo", ["Tipo C", "Lightning", "Micro USB"]),
    fixed("Fone de ouvido", "Acessórios", 5900),
  ] }],
  ["automotivo", { title: "Comece pelos produtos que mais saem", list: [
    fixed("Óleo de motor 1 litro", "Óleos", 4290),
    sized("Pneu", "Pneus", { "Aro 13": 26_000, "Aro 14": 32_000, "Aro 15": 39_000 }, "Aro"),
    from("Bateria", "Elétrica", 35_000),
    fixed("Palheta do para-brisa", "Peças", 3990),
  ] }],
  ["agro", { title: "Comece pelos itens que mais saem", list: [
    by("Milho", "Ração", "kg", 250),
    by("Semente de capim", "Sementes", "kg", 2500),
    by("Mangueira", "Irrigação", "m", 450),
    sized("Adubo", "Adubos", { "1 kg": 1500, "10 kg": 8900, "25 kg": 18_900 }),
  ] }],
  ["presentes", { title: "Comece pelos itens que mais saem", list: [
    packs("Lembrancinha personalizada", "Personalizados", [["10 unidades", 10], ["30 unidades", 30], ["50 unidades", 50]], [6000, 16_500, 25_000]),
    packs("Convite", "Personalizados", [["10 unidades", 10], ["50 unidades", 50], ["Cento", 100]], [3500, 15_000, 28_000]),
    fixed("Caneca personalizada", "Personalizados", 3990),
    from("Topo de bolo", "Personalizados", 2500),
    from("Cesta de presente", "Presentes", 9000),
    quote("Kit festa", "Personalizados"),
  ] }],
]);

const SERVICE_MODE: Record<PriceType, ChargeMode> = { FIXED: "fixed", FROM: "from", QUOTE: "quote" };

/** Um campo de preço da linha: "Cento", "Especial · Cento" ou só o preço (label null) */
export type ReadySlot = { label: string | null; /** null = sem exemplo: a loja escreve o preço, ou deixa em branco o que não vende */ example: number | null };
export type ReadyRow = {
  id: string;
  name: string;
  mode: ChargeMode;
  minutes: number | null;
  /** em quantos dias o cliente costuma voltar */
  back: number | null;
  /** como cobra: "a partir de", "preço por kg"; vazio = preço fechado simples */
  how: string;
  slots: ReadySlot[];
  /** o que já vem montado: "Sabores: Coxinha, Quibe" */
  comes: string | null;
};
export type ReadyMenu = {
  key: "services" | "items";
  title: string;
  rows: ReadyRow[];
  /** ids já marcados ao abrir */
  picked: string[];
  /** ramo que fica gravado se a loja ligar "presta serviços" aqui */
  kind: ServiceKind | null;
  kindLabel: string | null;
};
export type ReadyStore = {
  categorySlug?: string | null;
  offersServices?: boolean | null;
  serviceKind?: string | null;
  trade?: string | null;
  sellsVehicles?: boolean | null;
  name?: string | null;
  tagline?: string | null;
  description?: string | null;
  tags?: string | null;
  categoryOther?: string | null;
};

/** O que a loja escreveu de si: separa a barbearia do salão e acha quem trabalha com personalizados */
const storeText = (s: ReadyStore) => normalize([s.name, s.tagline, s.tags, s.categoryOther].filter(Boolean).join(" "));

/** Loja de produto que também costuma prestar serviço: a lista aparece mesmo com a chave desligada */
const ALSO_SERVICE: Readonly<Record<string, ServiceKind>> = { pet: "pet", automotivo: "auto", eletronicos: "other", "casa-e-construcao": "install", outros: "other" };

export const isServiceStore = (s: ReadyStore) => storeKindOf(s) === "service";

/** Ramo da lista de serviços; null = a loja não é de serviço nem costuma prestar */
function kindFor(s: ReadyStore): ServiceKind | null {
  const slug = s.categorySlug ?? "";
  const usual = Object.hasOwn(ALSO_SERVICE, slug) ? ALSO_SERVICE[slug] : null;
  if (!isServiceStore(s) && !usual) return null;
  // a profissão vale mais que o ramo gravado: nutricionista antiga que ficou em Instalação não vê ar-condicionado
  const trade = tradeOf(s);
  if (trade) return tradeInfo(trade).serviceKind;
  const base = usual ?? defaultServiceKind(slug);
  // loja de produto que só cita foto ou vídeo ("Notebooks para edição de vídeos") continua com a lista dela
  return cleanServiceKind(s.serviceKind) ?? (isServiceStore(s) || slug === "outros" ? kindOrPhoto(base, s) : base);
}

const serviceDefs = (s: ReadyStore, kind: ServiceKind) => {
  const { title, list } = serviceMenu(kind, { categorySlug: s.categorySlug, text: storeText(s), store: s });
  return { title, defs: [...list.map(serviceDef), ...monthDefs(s)] };
};
/** Profissões em que o acompanhamento por mês é comum a ponto de entrar na lista */
const MONTH_READY = new Set(["nutri"]);
function monthDefs(s: ReadyStore): Def[] {
  const pack = isServiceStore(s) ? packOf(s) : null;
  const kit = pack && MONTH_READY.has(pack.id) ? monthlyKit(pack.id) : null;
  // na seção e com o tempo do primeiro atendimento da profissão
  return kit ? [{ name: kit.name, section: pack!.services[0].section, minutes: pack!.services[0].durationMin, mode: "qty", months: [1, 3], prices: [] }] : [];
}
function serviceDef(x: ServiceSuggestion): Def {
  const d = { name: x.name, section: x.section, minutes: x.durationMin, returnDays: x.returnDays, description: x.description, ...(x.questions ? { questions: x.questions } : {}) };
  if (x.packs) return { ...d, mode: "qty", packs: x.packs.map(([name]) => [name]), prices: x.packs.map(([, price]) => price) };
  if (x.unit) return { ...d, mode: "measure", measure: { unit: x.unit }, prices: [x.price] };
  return { ...d, mode: SERVICE_MODE[x.priceType], prices: x.priceType === "QUOTE" ? [] : [x.price] };
}
// garagem vende veículo, não óleo e pneu
const itemDefs = (s: ReadyStore) => (s.sellsVehicles ? undefined : ITEMS.get(s.categorySlug ?? ""));

function howText(d: Def): string {
  if (d.mode === "quote") return "Sob orçamento";
  if (d.mode === "from") return "a partir de";
  if (d.measure) return `preço por ${UNIT[d.measure.unit].label}${d.flavor ? ", muda pelo sabor" : ""}`;
  if (d.months) return "preço fechado por mês";
  if (d.packs) return d.prices.length > d.packs.length ? "por quantidade, muda pelo sabor" : "por quantidade";
  return d.prices.length > 1 ? `um preço para cada ${d.flavor!.word.toLocaleLowerCase("pt-BR")}` : "";
}

function toRow(d: Def): ReadyRow {
  const tiers = d.flavor?.tiers ?? [{ name: "", items: [] }];
  const labels = tiers.flatMap((t) => (d.packs ? d.packs.map(([q]) => (t.name ? `${t.name} · ${q}` : q)) : [t.name || null]));
  const choices = d.flavor?.tiers.flatMap((t) => (t.items.length === 1 && t.items[0] === t.name ? [] : t.items)) ?? [];
  return {
    id: slugify(d.name),
    name: d.name,
    mode: d.mode,
    minutes: d.minutes ?? null,
    back: d.returnDays ?? null,
    how: howText(d),
    slots: d.months ? d.months.map((n) => ({ label: monthsName(n), example: null })) : d.prices.map((example, i) => ({ label: labels[i] ?? null, example })),
    comes: choices.length ? `${flavorPlural(d.flavor!.word)}: ${choices.join(", ")}` : null,
  };
}

/** Listas prontas da loja, sem o que ela já tem com o mesmo nome. `first`: a que abre */
export function readyMenus(s: ReadyStore, existing: readonly string[] = []): { services: ReadyMenu | null; items: ReadyMenu | null; first: "services" | "items" | null } {
  const have = new Set(existing.map(normalize));
  const rows = (defs: readonly Def[]) => defs.filter((d) => !have.has(normalize(d.name))).map(toRow);
  const kind = kindFor(s);
  const svc = kind ? serviceDefs(s, kind) : null;
  const svcRows = svc ? rows(svc.defs) : [];
  const own = itemDefs(s);
  const ownRows = own ? rows(own.list) : [];
  const services: ReadyMenu | null = svcRows.length
    ? { key: "services", title: svc!.title, rows: svcRows, picked: isServiceStore(s) && !existing.length ? svcRows.slice(0, 3).map((r) => r.id) : [], kind, kindLabel: serviceKindLabel(kind!) }
    : null;
  const items: ReadyMenu | null = ownRows.length ? { key: "items", title: own!.title, rows: ownRows, picked: [], kind: null, kindLabel: null } : null;
  const service = isServiceStore(s);
  return { services, items, first: service ? (services ? "services" : items ? "items" : null) : items ? "items" : services ? "services" : null };
}

/** Quem vende pelo trabalho pronto (projeto, foto e vídeo, festa, personalizado) começa pelas fotos */
export function worksFirst(s: ReadyStore): boolean {
  const kind = cleanServiceKind(s.serviceKind) ?? kindFor(s);
  if (kind === "project" || kind === "photo") return true;
  return /\b(arquitet|projet|personaliza|lembrancinha|convite|decoracao|marcenari|planejad|cerimoni|fotograf)/.test(storeText(s));
}

/* ------------------------------ o que é gravado ------------------------------ */

export type ReadyProduct = { name: string; section: string; durationMin: number | null; price: number; priceType: PriceType; measure: Measure | null; options: OptionGroup[]; /** por mês (lib/monthly.ts) */ monthly?: Monthly; /** o que a loja pergunta ao cliente */ questions?: ServiceQuestion[]; returnDays?: number; description?: string };

const okPrice = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_MONEY_CENTS;

/** Monta o produto com os preços que a pessoa conferiu; null = falta algum ou não dá para ler */
function build(d: Def, prices: readonly unknown[]): ReadyProduct | null {
  const base = { name: d.name, section: d.section, durationMin: d.minutes ?? null, measure: null, ...(d.returnDays ? { returnDays: d.returnDays } : {}), ...(d.description ? { description: d.description } : {}) };
  if (d.months) {
    // duração em branco não aparece; todas em branco, falta o preço
    if (prices.length !== d.months.length || !prices.every((v) => v === null || okPrice(v))) return null;
    const built = buildMonthly({ prices: Object.fromEntries(d.months.flatMap((m, i) => (prices[i] === null ? [] : [[m, prices[i]]]))), visits: null, rest: [] });
    return built && { ...base, ...built, priceType: "FIXED" };
  }
  if (prices.length !== d.prices.length || !prices.every(okPrice)) return null;
  if (d.mode === "quote") return { ...base, price: 0, priceType: "QUOTE", options: [] };
  let n = 0;
  const item = (name: string) => ({ id: `e${n++}`, name });
  const flavor = d.flavor ? { id: "escolha", name: d.flavor.word } : null;
  // um grupo só para cada escolha não é grupo ("Broto" dentro de "Broto")
  const tierName = (t: Tier) => (t.items.length === 1 && t.items[0] === t.name ? "" : t.name);
  if (d.packs) {
    const list = d.packs.map(([name, units], i) => ({ id: `q${i}`, name, units: PACK_PRESETS.some((p) => p.name === name) ? undefined : units }));
    const built = buildPacks({
      id: "quantidade",
      name: PACK_GROUP,
      packs: list.map(({ units, ...q }, i) => ({ ...q, ...(units ? { units } : {}), ...(flavor ? {} : { price: prices[i] }) })),
      flavor: flavor && {
        ...flavor,
        tiers: d.flavor!.tiers.map((t, k) => ({
          name: tierName(t),
          prices: Object.fromEntries(list.map((q, i) => [q.id, prices[k * list.length + i]])),
          items: t.items.map(item),
        })),
      },
      rest: [],
    });
    return built && { ...base, ...built, priceType: "FIXED" };
  }
  const form = flavor && {
    ...flavor,
    items: d.flavor!.tiers.flatMap((t, k) => t.items.map((name) => ({ ...item(name), price: prices[k], ...(tierName(t) ? { tier: tierName(t) } : {}) }))),
  };
  if (d.measure) {
    const measure = { ...defaultMeasure(d.measure.unit), ...(d.measure.serves ? { serves: d.measure.serves } : {}) };
    const built = buildMeasure({ measure, price: form ? null : prices[0], flavor: form, finishes: [], rest: [] });
    return built && { ...base, ...built, priceType: "FIXED" };
  }
  const built = buildFlavors({ price: form ? null : prices[0], flavor: form, rest: [] });
  return built && { ...base, ...built, priceType: d.mode === "from" ? "FROM" : "FIXED" };
}

/** O item da lista desta loja com os preços conferidos; "unknown" = não é da lista; "price" = falta preço */
export function readyProduct(s: ReadyStore, menu: "services" | "items", id: string, prices: unknown): ReadyProduct | "unknown" | "price" {
  const kind = kindFor(s);
  const defs = menu === "items" ? (itemDefs(s)?.list ?? []) : kind ? serviceDefs(s, kind).defs : [];
  const def = defs.find((d) => slugify(d.name) === id);
  if (!def) return "unknown";
  const p = build(def, Array.isArray(prices) ? prices : []);
  if (!p) return "price";
  if (def.questions) return { ...p, questions: withIds(def.questions) };
  // as mesmas perguntas de quem cadastra à mão: sem elas o orçamento chega sem tema, tamanho da festa nem dia
  if (p.priceType !== "QUOTE") return p;
  const pack = menu === "services" ? packOf(s) : null;
  const own = pack ? startAsks(pack, p.name) : [];
  return { ...p, questions: own.length ? own : startQuestions(menu === "services" && kind ? (pack?.kind ?? kind) : chargeTrade(s), p.name) };
}

/** Ramo que a loja passa a ter se ligar "presta serviços" pela lista */
export const readyKind = kindFor;
