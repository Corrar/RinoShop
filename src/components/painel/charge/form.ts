import { MAX_FLAVOR_CHOICES, MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, parseOptionGroups, type OptionAxis, type OptionGroup } from "@/lib/cart";
import {
  PACK_GROUP, PACK_PRESETS, buildFlavors, buildMeasure, buildPacks, chargeMode, fixedError, flavorPlural, flavorTitle, flavorWord, measureError, packError, readFlavors, readMeasure, readPacks,
  type ChargeMode, type ChargeTrade, type Finish,
} from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput, parseMoney } from "@/lib/format";
import { AMOUNT_MAX, amountText, defaultMeasure, parseAmount, parseMeasure, type Measure, type MeasureUnit } from "@/lib/measure";
import { shownPrice, type PriceType, type ShownPrice } from "@/lib/price-type";
import { typedMoneyError } from "@/lib/typed-money";

/* ==========================================================================
   O que a loja digita em "Como você cobra?". Os preços ficam como texto (o
   rascunho guarda igual) e cada jeito tem a parte dele: trocar e voltar não
   apaga nada. Só a parte do jeito escolhido vai para o servidor, que refaz a
   mesma conta (`resolveCharge`). Regras puras, sem React.
   ========================================================================== */

/** Um sabor (tamanho, tecido…) com o preço cheio dele, como digitado */
export type FlavorRow = { id: string; name: string; price: string; tier?: string; minutes?: number };
/** Um preço só ou um para cada sabor */
export type PriceList = { price: string; on: boolean; rows: FlavorRow[] };
/** `own`: a loja escreveu o nome (as prontas não mudam de nome) */
export type PackRow = { id: string; name: string; price: string; units?: number; minutes?: number; own?: boolean };
export type TierItem = { id: string; name: string; minutes?: number };
export type TierRow = { key: string; name: string; prices: Record<string, string>; items: TierItem[] };
export type FinishRow = { id: string; name: string; how: Finish["how"]; price: string };

export type MeasurePart = PriceList & Measure & { finishes: FinishRow[] };
export type QtyPart = { id: string; name: string; packs: PackRow[]; on: boolean; tiers: TierRow[] };
export type QuotePart = { on: boolean; price: string };

export type ChargeForm = {
  mode: ChargeMode;
  /** nome do grupo de sabores escolhido pela loja; null = o do ramo */
  title: string | null;
  flavorId: string;
  /** o preço muda pelo tamanho (ou cor) que tem quantidade; os outros grupos levam o eixo neles */
  flavorAxis?: OptionAxis;
  fixed: PriceList;
  measure: MeasurePart;
  qty: QtyPart;
  quote: QuotePart;
};

/** O que vai para o servidor: só a parte do jeito escolhido */
export type ChargeWire = { title: string; flavorId: string; flavorAxis?: OptionAxis } & (
  | { mode: "fixed" | "from"; fixed: PriceList }
  | { mode: "measure"; measure: MeasurePart }
  | { mode: "qty"; qty: QtyPart }
  | { mode: "quote"; quote: QuotePart }
);

export const newId = () => Math.random().toString(36).slice(2, 10);

/* ------------------------------ por ramo ------------------------------ */

/** quantidades que o item novo já traz, e a medida */
const START: Record<ChargeTrade, { packs: readonly string[]; unit: MeasureUnit }> = {
  sweets: { packs: ["Meio cento", "Cento"], unit: "kg" },
  food: { packs: ["Meio cento", "Cento"], unit: "kg" },
  fashion: { packs: ["Kit com 3", "Kit com 6"], unit: "m" },
  retail: { packs: ["Unidade", "Cento"], unit: "m" },
  beauty: { packs: ["4 sessões", "10 sessões"], unit: "hora" },
  pet: { packs: ["4 banhos", "8 banhos"], unit: "diaria" },
  auto: { packs: ["4 lavagens", "8 lavagens"], unit: "m2" },
  install: { packs: ["1 ponto", "5 pontos"], unit: "m2" },
  health: { packs: ["5 sessões", "10 sessões"], unit: "hora" },
  project: { packs: ["2 visitas", "4 visitas"], unit: "m2" },
  photo: { packs: ["10 fotos", "20 fotos", "40 fotos"], unit: "hora" },
  other: { packs: ["4 aulas", "8 aulas"], unit: "hora" },
};
const GOODS = new Set<ChargeTrade>(["sweets", "food", "fashion", "retail"]);
export const isGoods = (trade: ChargeTrade) => GOODS.has(trade);

/** Medidas oferecidas (a que já está no item entra sempre) */
export function unitChoices(trade: ChargeTrade, now?: MeasureUnit): MeasureUnit[] {
  const list: MeasureUnit[] = isGoods(trade) ? ["kg", "100g", "l", "m", "m2"] : ["hora", "diaria", "m2", "m", "kg"];
  return now && !list.includes(now) ? [...list, now] : list;
}

/** Botões "+ Dúzia" que ainda não estão na lista */
export function packChoices(trade: ChargeTrade, packs: readonly { name: string }[]): string[] {
  const have = new Set(packs.map((p) => fold(p.name)));
  return [...new Set([...(isGoods(trade) ? PACK_PRESETS.map((p) => p.name) : []), ...START[trade].packs])].filter((n) => !have.has(fold(n)));
}

const fold = (s: string) => clean(s).toLocaleLowerCase("pt-BR");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Menores pedidos e passos oferecidos, em milésimos da medida */
const MIN_CHOICES: Record<MeasureUnit, readonly number[]> = { kg: [1000, 2000], "100g": [1000, 3000], l: [1000, 2000], m: [1000, 2000], m2: [1000, 10_000], hora: [1000, 2000], diaria: [1000, 2000] };
const STEP_CHOICES: Record<MeasureUnit, readonly number[]> = { kg: [100, 250, 500, 1000], "100g": [500, 1000, 5000], l: [250, 500, 1000], m: [100, 500, 1000], m2: [500, 1000], hora: [500, 1000], diaria: [500, 1000] };
const withNow = (list: readonly number[], now: number) => [...new Set([...list, now])].sort((a, b) => a - b);
export const minChoices = (m: Pick<Measure, "unit" | "min">) => withNow(MIN_CHOICES[m.unit], m.min);
export const stepChoices = (m: Pick<Measure, "unit" | "step">) => withNow(STEP_CHOICES[m.unit], m.step);

/** Trocou a medida: mínimo, passo e pesagem voltam ao padrão dela; o preço digitado fica */
export function changeUnit(m: MeasurePart, unit: MeasureUnit): MeasurePart {
  if (m.unit === unit) return m;
  const next: MeasurePart = { ...m, ...defaultMeasure(unit) };
  // "1 kg serve 10" não vale para o metro
  delete next.serves;
  return next;
}

/** Nome do grupo de sabores: o da loja ou o do ramo ("Sabor", "Tamanho", e "Tecido" por metro) */
export const flavorName = (f: ChargeForm, trade: ChargeTrade) => f.title ?? flavorTitle(flavorWord(trade, f.mode === "measure" ? f.measure.unit : null));

const KNOWN_WORDS = new Set(["sabor", "tamanho", "modelo", "porte", "tipo", "tecido", "material"]);
/** Como falar do que muda o preço. Nome escrito pela loja ("Cor", "Massa") pode ser feminino: vira "opção" */
export function flavorTalk(title: string) {
  const word = clean(title).toLocaleLowerCase("pt-BR");
  return KNOWN_WORDS.has(word)
    ? { word, one: `um ${word}`, other: `Outro ${word}`, many: flavorPlural(word) }
    : { word: "opção", one: "uma opção", other: "Outra opção", many: "opções" };
}

/** A vírgula de um número ("1,5 litro") não separa; "36,38,40" é uma lista de tamanhos */
const DECIMAL = "\u0001";
const keepDecimals = (text: string) =>
  text.replace(/\d+(?:,\d+)+/g, (run: string, at: number) => {
    const parts = run.split(",");
    const list = parts.length > 2 || (parts.every((p) => p.length > 1) && !/^\s*\p{L}/u.test(text.slice(at + run.length)));
    return list ? run : run.replaceAll(",", DECIMAL);
  });

/** "Brigadeiro, beijinho" de uma vez: cada nome vira um sabor */
export const splitNames = (text: string): string[] =>
  keepDecimals(text)
    .split(/[,;\n]/)
    .map((n) => clean(n.replaceAll(DECIMAL, ",")).slice(0, 60))
    .filter(Boolean);

/** Já dá para separar enquanto a pessoa digita? Depois de "1," ainda pode vir "1,5 litro" */
export const splitReady = (text: string) => !/\d,\d*$/.test(text) && /[,;\n]/.test(keepDecimals(text));

/** "Outro pedido mínimo" digitado por inteiro: o valor, ou por que não vale (vazio não é erro) */
export function readMinimum(unit: MeasureUnit, text: string): { min?: number; error?: string } {
  const t = text.trim();
  if (!t) return {};
  const min = parseAmount(unit, t);
  if (min && min <= AMOUNT_MAX) return { min };
  const n = Number(t.replace(",", "."));
  if (!(n > 0)) return { error: n === 0 ? "Escreva um número maior que zero." : "Não deu para ler. Escreva só o número, como 1,5." };
  // digitou em gramas na medida de kg
  if (unit === "kg" && Number.isInteger(n) && n <= AMOUNT_MAX) return { error: `Use kg. Para ${n.toLocaleString("pt-BR")} g, escreva ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}.` };
  return { error: `O pedido mínimo vai até ${amountText(unit, AMOUNT_MAX)}.` };
}

/* ------------------------------ abrir e trocar ------------------------------ */

const blankRow = (id: string): FlavorRow => ({ id, name: "", price: "" });

/** ids fixos: o rascunho compara a tela com a origem dela, que tem de sair igual a cada abertura */
export function emptyCharge(trade: ChargeTrade, mode: ChargeMode): ChargeForm {
  const { packs, unit } = START[trade];
  const known = new Set(PACK_PRESETS.map((p) => p.name));
  return {
    mode,
    title: null,
    flavorId: "cb_sabor",
    fixed: { price: "", on: false, rows: [blankRow("cb_f1")] },
    measure: { price: "", on: false, rows: [blankRow("cb_m1")], ...defaultMeasure(unit), finishes: [] },
    qty: {
      id: "cb_qtd",
      name: PACK_GROUP,
      packs: packs.map((name, i) => ({ id: `cb_q${i + 1}`, name, price: "", ...(known.has(name) ? {} : { own: true }) })),
      on: false,
      tiers: [{ key: "t1", name: "", prices: {}, items: [] }],
    },
    quote: { on: false, price: "" },
  };
}

const priceIn = (v: number | null | undefined) => centsToInput(v ?? null);

export type ChargeProduct = { price: number | null; priceType?: string | null; measure?: unknown; options: OptionGroup[] };

/** Item já salvo → o formulário no jeito deduzido, e os outros grupos de opções (que passam direto) */
export function readCharge(p: ChargeProduct, trade: ChargeTrade): { form: ChargeForm; rest: OptionGroup[] } {
  const mode = chargeMode(p);
  const form = emptyCharge(trade, mode);
  const price = p.price ?? 0;
  if (mode === "quote") {
    form.quote = { on: price > 0, price: price > 0 ? priceIn(price) : "" };
    return { form, rest: p.options.filter((g) => g.role !== "pack") };
  }
  if (mode === "measure") {
    const m = readMeasure({ price, measure: p.measure, options: p.options })!;
    if (m.flavor) Object.assign(form, { title: m.flavor.name, flavorId: m.flavor.id });
    form.measure = {
      ...form.measure,
      serves: undefined,
      ...m.measure,
      price: m.flavor ? "" : priceIn(m.price),
      on: Boolean(m.flavor),
      rows: m.flavor ? m.flavor.items.map((i) => ({ ...i, price: priceIn(i.price) })) : form.measure.rows,
      finishes: m.finishes.map((f) => ({ ...f, price: f.how === "included" ? "" : priceIn(f.price) })),
    };
    if (!m.measure.serves) delete form.measure.serves;
    return { form, rest: m.rest };
  }
  if (mode === "qty") {
    const q = readPacks({ price, options: p.options })!;
    if (q.flavor) Object.assign(form, { title: q.flavor.name, flavorId: q.flavor.id });
    const known = new Set(PACK_PRESETS.map((x) => fold(x.name)));
    form.qty = {
      id: q.id,
      name: q.name,
      packs: q.packs.map(({ price: v, ...x }) => ({ ...x, price: priceIn(v), ...(known.has(fold(x.name)) ? {} : { own: true }) })),
      on: Boolean(q.flavor),
      tiers: q.flavor
        ? q.flavor.tiers.map((t, i) => ({ key: `t${i + 1}`, name: t.name, items: t.items, prices: Object.fromEntries(Object.entries(t.prices).map(([k, v]) => [k, priceIn(v)])) }))
        : form.qty.tiers,
    };
    return { form, rest: q.rest };
  }
  const f = readFlavors({ price, options: p.options });
  if (f.flavor) Object.assign(form, { title: f.flavor.name, flavorId: f.flavor.id, flavorAxis: f.flavor.axis });
  form.fixed = {
    price: f.flavor ? "" : priceIn(p.price),
    on: Boolean(f.flavor),
    rows: f.flavor ? f.flavor.items.map((i) => ({ ...i, price: priceIn(i.price) })) : form.fixed.rows,
  };
  return { form, rest: f.rest };
}

const partOf = (mode: ChargeMode) => (mode === "from" ? "fixed" : mode);
const named = <T extends { name: string }>(rows: readonly T[]) => rows.filter((r) => clean(r.name));

/** Sabores escritos na parte deste jeito */
export function flavorItems(f: ChargeForm): TierItem[] {
  const part = partOf(f.mode);
  if (part === "quote") return [];
  if (part === "qty") return f.qty.on ? f.qty.tiers.flatMap((t) => named(t.items)) : [];
  return f[part].on ? named(f[part].rows) : [];
}

/** Trocar de jeito: os sabores já escritos vão junto, sem preço (o do kg não é o do cento). A parte de antes fica como estava */
export function switchMode(f: ChargeForm, mode: ChargeMode): ChargeForm {
  const next = { ...f, mode };
  const [from, to] = [partOf(f.mode), partOf(mode)];
  if (from === to || to === "quote") return next;
  const items = flavorItems(f);
  if (!items.length) return next;
  if (to === "qty") {
    if (f.qty.tiers.some((t) => t.items.length)) return next;
    return { ...next, qty: { ...f.qty, on: true, tiers: [{ ...f.qty.tiers[0], items: items.map(({ id, name, minutes }) => ({ id, name, ...(minutes ? { minutes } : {}) })) }] } };
  }
  if (named(f[to].rows).length) return next;
  const rows = items.map(({ id, name, minutes }) => ({ id, name, price: "", ...(minutes ? { minutes } : {}) }));
  return to === "fixed" ? { ...next, fixed: { ...f.fixed, on: true, rows } } : { ...next, measure: { ...f.measure, on: true, rows } };
}

/** Materiais escritos no "por kg" que não valem no jeito de agora: a tela avisa, em vez de sumir com eles */
export const lostFinishes = (f: ChargeForm): string[] => (f.mode === "measure" ? [] : named(f.measure.finishes).map((x) => clean(x.name)));

const cheapestText = (texts: readonly string[]) => texts.reduce<string>((a, b) => ((readPrice(b) ?? 0) > 0 && (!a || readPrice(b)! < readPrice(a)!) ? b : a), "");

/** "O preço muda pelo sabor?": o preço que já estava escrito vai para a primeira linha (e volta, no "Não") */
export function turnFlavors(f: ChargeForm, on: boolean): ChargeForm {
  if (f.mode === "quote") return f;
  if (f.mode === "qty") {
    const { packs, tiers } = f.qty;
    if (on) {
      const first = tiers[0] ?? { key: "t1", name: "", prices: {}, items: [] };
      const blank = !Object.values(first.prices).some((v) => v.trim());
      const next = blank ? { ...first, prices: Object.fromEntries(packs.filter((p) => p.price.trim()).map((p) => [p.id, p.price])) } : first;
      return { ...f, qty: { ...f.qty, on, tiers: [next, ...tiers.slice(1)] } };
    }
    return { ...f, qty: { ...f.qty, on, packs: packs.map((p) => (p.price.trim() ? p : { ...p, price: cheapestText(tiers.map((t) => t.prices[p.id] ?? "")) })) } };
  }
  const turn = <T extends PriceList>(l: T): T => {
    if (!on) return { ...l, on, price: l.price.trim() ? l.price : cheapestText(l.rows.map((r) => r.price)) };
    const rows = l.rows.length ? l.rows : [blankRow(newId())];
    return { ...l, on, rows: rows.some((r) => r.price.trim()) ? rows : [{ ...rows[0], price: l.price }, ...rows.slice(1)] };
  };
  return f.mode === "measure" ? { ...f, measure: turn(f.measure) } : { ...f, fixed: turn(f.fixed) };
}

/** Tirou uma quantidade: o preço dela sai de cada grupo de sabores */
export function dropPack(q: QtyPart, id: string): QtyPart {
  return {
    ...q,
    packs: q.packs.filter((p) => p.id !== id),
    tiers: q.tiers.map((t) => ({ ...t, prices: Object.fromEntries(Object.entries(t.prices).filter(([k]) => k !== id)) })),
  };
}

export function chargeWire(f: ChargeForm, trade: ChargeTrade): ChargeWire {
  const base = { title: flavorName(f, trade), flavorId: f.flavorId, ...(f.flavorAxis ? { flavorAxis: f.flavorAxis } : {}) };
  switch (f.mode) {
    case "fixed":
    case "from":
      return { ...base, mode: f.mode, fixed: f.fixed };
    case "measure":
      return { ...base, mode: "measure", measure: f.measure };
    case "qty":
      return { ...base, mode: "qty", qty: f.qty };
    case "quote":
      return { ...base, mode: "quote", quote: f.quote };
  }
}

/* ------------------------------ conferir e montar ------------------------------ */

/** Nome do campo na tela = chave do erro: a tela mostra junto dele e leva o cursor até lá */
export const priceKey = (id: string) => `charge:preco:${id}`;
export const nameKey = (id: string) => `charge:nome:${id}`;
export const tierKey = (tier: string, pack: string) => `charge:grupo:${tier}:${pack}`;
export const itemsKey = (tier: string) => `charge:sabores:${tier}`;
export const PRICE = "price";

export type Resolved =
  | { ok: true; price: number; priceType: PriceType; measure: Measure | null; options: OptionGroup[] }
  | { ok: false; errors: Record<string, string> };

export const chargePriceType = (mode: ChargeMode): PriceType => (mode === "from" ? "FROM" : mode === "quote" ? "QUOTE" : "FIXED");
/** Por kg ou por quantidade não há estoque nem combo */
export const noStock = (mode: ChargeMode) => mode === "measure" || mode === "qty";

const readPrice = (text: string): number | null => {
  const v = text.trim() ? parseMoney(text) : Number.NaN;
  return Number.isInteger(v) && v >= 0 && v <= MAX_MONEY_CENTS ? v : null;
};

/** Confere tudo o que foi digitado e monta o que é gravado. Usada na prévia e no servidor. */
export function resolveCharge(w: ChargeWire, others: readonly OptionGroup[]): Resolved {
  const errors: Record<string, string> = {};
  const fail = (key: string, message: string) => void (errors[key] ??= message);
  /** `where`: " de Cento", para a mensagem dizer qual campo */
  const price = (key: string, text: string, where = "", zero = false): number | null => {
    const wrong = typedMoneyError(text, MAX_MONEY_CENTS);
    const v = readPrice(text);
    if (wrong) fail(key, where ? `Preço${where}: ${wrong}` : wrong);
    else if (!text.trim()) fail(key, `Coloque o preço${where}.`);
    else if (v === 0 && !zero) fail(key, `O preço${where} precisa ser maior que zero.`);
    else return v;
    return null;
  };
  /** cada nome escrito e sem repetir: dois "Brigadeiro" o cliente não saberia qual é */
  const names = (rows: readonly { id: string; name: string }[], what: string, key: (id: string) => string = nameKey) => {
    const seen = new Set<string>();
    for (const r of rows) {
      const n = fold(r.name);
      if (!n) fail(key(r.id), `Dê um nome a cada ${what}.`);
      else if (seen.has(n)) fail(key(r.id), `“${clean(r.name)}” está repetido.`);
      seen.add(n);
    }
  };
  const title = clean(w.title) || "Tipo";
  const { word, one, many } = flavorTalk(title);

  /** linha em branco não conta (a loja abriu e não usou) */
  const flavor = (list: PriceList) => {
    const rows = list.rows.filter((r) => clean(r.name) || r.price.trim());
    if (!rows.length) fail(list.rows[0] ? nameKey(list.rows[0].id) : "charge", `Coloque pelo menos ${one}, ou responda que o preço é um só.`);
    if (rows.length > MAX_FLAVOR_CHOICES) fail("charge", `São até ${MAX_FLAVOR_CHOICES} ${many} por item.`);
    names(rows, word);
    return { id: w.flavorId, name: title, ...(w.flavorAxis ? { axis: w.flavorAxis } : {}), items: rows.map((r) => ({ ...r, name: clean(r.name), price: price(priceKey(r.id), r.price, clean(r.name) && ` de ${clean(r.name)}`) })) };
  };
  const done = (built: { price: number; options: OptionGroup[]; measure?: Measure } | null, reason: () => string | null): Resolved => {
    if (!Object.keys(errors).length && !built) fail("charge", reason() ?? "Confira os preços deste item.");
    if (!built || Object.keys(errors).length) return { ok: false, errors };
    if (built.options.length > MAX_OPTION_GROUPS) return { ok: false, errors: { options: `São até ${MAX_OPTION_GROUPS} grupos de opções por item. Tire um em “Opções e adicionais”.` } };
    const options = parseOptionGroups(built.options);
    // a limpeza não pode tirar nada: sumiria um sabor sem a loja saber
    const size = (list: readonly OptionGroup[]) => list.reduce((n, g) => n + 1 + g.choices.length, 0);
    if (size(options) !== size(built.options)) return { ok: false, errors: { charge: "Não deu para salvar as opções deste item. Recarregue a página e tente de novo." } };
    return { ok: true, price: built.price, priceType: chargePriceType(w.mode), measure: built.measure ?? null, options };
  };

  // papel e preço por medida só valem no jeito que os criou
  const plain = others.filter((g) => g.role !== "pack").map((g): OptionGroup => ({ id: g.id, name: g.name, min: g.min, max: g.max, choices: g.choices.map((c) => ({ id: c.id, name: c.name, price: c.price, ...(c.minutes ? { minutes: c.minutes } : {}), ...(c.off ? { off: true } : {}), ...(c.was ? { was: c.was } : {}) })), ...(g.axis ? { axis: g.axis } : {}), ...(g.lib ? { lib: g.lib } : {}) }));

  switch (w.mode) {
    case "quote":
      // o valor de referência só informa: nunca entra em conta
      return done({ price: w.quote.on ? (price(PRICE, w.quote.price) ?? 0) : 0, options: plain }, () => null);
    case "fixed":
    case "from": {
      if (!w.fixed.on) {
        const v = price(PRICE, w.fixed.price, "", w.mode === "fixed");
        return done(v == null ? null : { price: v, options: plain }, () => null);
      }
      const form = { price: null, flavor: flavor(w.fixed), rest: plain };
      return done(buildFlavors(form), () => fixedError(form));
    }
    case "measure": {
      const m = w.measure;
      const measure = parseMeasure(m);
      if (!measure) fail("charge", "Confira o pedido mínimo e de quanto em quanto aumenta.");
      const used = m.finishes.filter((x) => clean(x.name) || x.price.trim());
      names(used, "material");
      if (used.length > MAX_OPTION_CHOICES) fail("charge", `São até ${MAX_OPTION_CHOICES} materiais por item.`);
      const form = {
        measure: measure ?? defaultMeasure("kg"),
        flavor: m.on ? flavor(m) : null,
        price: m.on ? null : price(PRICE, m.price),
        finishes: used.map((x): Finish => ({ id: x.id, name: clean(x.name), how: x.how, price: x.how === "included" ? 0 : (price(priceKey(x.id), x.price, clean(x.name) && ` de ${clean(x.name)}`) ?? 0) })),
        // o que já somava por kg num grupo mudado por fora continua somando
        rest: others.filter((g) => g.role !== "pack").map((g) => (g.role && m.on ? { ...g, role: undefined } : g)),
      };
      return done(buildMeasure(form), () => measureError(form));
    }
    case "qty": {
      const q = w.qty;
      // com sabores o preço fica nos grupos: linha sem nome, mas com preço em algum deles, também conta
      const priced = (p: PackRow) => (q.on ? q.tiers.some((t) => t.prices[p.id]?.trim()) : p.price.trim());
      const packs = q.packs.filter((p) => clean(p.name) || priced(p));
      if (!packs.length) fail("charge", "Coloque pelo menos uma quantidade.");
      names(packs, "quantidade");
      const ids = new Set(q.packs.map((p) => p.id));
      const base = { id: q.id, name: clean(q.name) || PACK_GROUP, rest: plain };
      const cleanPack = ({ own: _own, price: _price, ...p }: PackRow) => {
        void _own;
        void _price;
        return { ...p, name: clean(p.name) };
      };
      if (!q.on) {
        const form = { ...base, flavor: null, packs: packs.map((p) => ({ ...cleanPack(p), price: price(priceKey(p.id), p.price, clean(p.name) && ` de ${clean(p.name)}`) })) };
        return done(buildPacks(form), () => packError(form));
      }
      const used = q.tiers.filter((t) => t.items.length || clean(t.name) || Object.values(t.prices).some((v) => v.trim()));
      if (!used.length) fail(itemsKey(q.tiers[0]?.key ?? ""), `Coloque pelo menos ${one}, ou responda que o preço é um só.`);
      const seen = new Set<string>();
      const tiers = used.map((t) => {
        const at = clean(t.name) || (used.length > 1 && t.items[0] ? `${clean(t.items[0].name)}…` : "");
        if (!t.items.length) fail(itemsKey(t.key), `Coloque pelo menos ${one}${clean(t.name) ? ` em ${clean(t.name)}` : ""}.`);
        for (const i of t.items) {
          const n = fold(i.name);
          if (!n) fail(itemsKey(t.key), `Dê um nome a cada ${word}.`);
          else if (seen.has(n)) fail(itemsKey(t.key), `“${clean(i.name)}” está repetido.`);
          seen.add(n);
        }
        if (Object.entries(t.prices).some(([k, v]) => v.trim() && !ids.has(k))) fail("charge", "Há preço de uma quantidade que não está mais na lista. Recarregue a página e tente de novo.");
        return {
          name: clean(t.name),
          items: t.items.map((i) => ({ ...i, name: clean(i.name) })),
          prices: Object.fromEntries(packs.map((p) => [p.id, price(tierKey(t.key, p.id), t.prices[p.id] ?? "", ` de ${clean(p.name) || "cada quantidade"}${at ? ` em ${at}` : ""}`)])),
        };
      });
      const form = { ...base, packs: packs.map(cleanPack), flavor: { id: w.flavorId, name: title, tiers } };
      if (seen.size > MAX_FLAVOR_CHOICES) fail("charge", `São até ${MAX_FLAVOR_CHOICES} ${many} por item.`);
      return done(buildPacks(form), () => packError(form));
    }
  }
}

/* ------------------------------ prévia ------------------------------ */

const filled = (text: string) => (readPrice(text) ?? 0) > 0;

/**
 * Preço da prévia com o que já dá para mostrar: o que falta preencher fica de fora, em vez de apagar tudo.
 * null = ainda não há preço nenhum
 */
export function previewPrice(f: ChargeForm, trade: ChargeTrade, promo: number | null): ShownPrice | null {
  const w = chargeWire(f, trade);
  const rows = (l: PriceList) => l.rows.filter((r) => filled(r.price)).map((r) => ({ ...r, name: r.id }));
  if (w.mode === "fixed" || w.mode === "from") w.fixed = { ...w.fixed, rows: rows(w.fixed) };
  if (w.mode === "measure") w.measure = { ...w.measure, rows: rows(w.measure), finishes: [] };
  if (w.mode === "qty") {
    const q = w.qty;
    const tiers = q.tiers.filter((t) => q.packs.some((p) => filled(t.prices[p.id] ?? "")));
    const packs = q.packs.filter((p) => (q.on ? tiers.length > 0 && tiers.every((t) => filled(t.prices[p.id] ?? "")) : filled(p.price)));
    const ids = new Set(packs.map((p) => p.id));
    w.qty = {
      ...q,
      packs: packs.map((p) => ({ ...p, name: clean(p.name) || "Quantidade" })),
      tiers: tiers.map((t) => ({ ...t, items: [{ id: `v_${t.key}`, name: t.key }], prices: Object.fromEntries(Object.entries(t.prices).filter(([k]) => ids.has(k))) })),
    };
    // nomes repetidos ainda na digitação não impedem a prévia
    const seen = new Set<string>();
    w.qty.packs = w.qty.packs.filter((p) => !seen.has(fold(p.name)) && seen.add(fold(p.name)));
  }
  if (w.mode === "quote" && !filled(w.quote.price)) w.quote = { on: false, price: "" };
  const r = resolveCharge(w, []);
  if (!r.ok) return null;
  return shownPrice({ price: r.price, promoPrice: promo, priceType: r.priceType, options: r.options, measure: r.measure });
}

/** O preço em que a promoção vale (o do sabor mais barato, quando muda); 0 = ainda não há */
export function basePrice(f: ChargeForm): number {
  if (f.mode === "qty" || f.mode === "quote") return 0;
  const list = f.mode === "measure" ? f.measure : f.fixed;
  const all = (list.on ? list.rows.map((r) => r.price) : [list.price]).map(readPrice).filter((v): v is number => v != null);
  return all.length ? Math.min(...all) : 0;
}
