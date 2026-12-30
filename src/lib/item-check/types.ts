import { changeUnit, chargeWire, isGoods, noStock, readCharge, resolveCharge, splitNames, switchMode, type ChargeForm } from "@/components/painel/charge/form";
import { BUILD_MAX, BUILD_MIN, buildFits, buildOf, guessBuild, parseBuild, unitNames, type Build } from "@/lib/build";
import { buildCare } from "@/lib/build-care";
import { MAX_FLAVOR_CHOICES, MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { chargeMode, chargeName, flavorPlural, type ChargeMode, type ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput, money, parseMoney } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import { UNIT, parseMeasure, type Measure, type MeasureUnit } from "@/lib/measure";
import { packText, requiredExtra, type PriceType } from "@/lib/price-type";
import { startQuestions } from "@/lib/quote-questions";
import { durationText, parseQuestions, type ServiceQuestion } from "@/lib/service-questions";
import { cleanServiceKind } from "@/lib/service-kinds";
import { typedMoneyError } from "@/lib/typed-money";
import type { StoreKind } from "@/lib/verticals";
import { careOf, type ItemCare, type Profession } from "@/lib/trade-fill";

/* ==========================================================================
   O Conferente: confere se o item foi cadastrado do jeito certo de cobrar.
   Aqui ficam os formatos que todos usam (regras, IA, formulário, página de
   conferir) e as contas puras: veredito → formulário e veredito → produto.

   O caminho de um conserto:
   1. ItemVerdict traz `fix` (o que muda) e `asks` (o que só a loja sabe);
   2. completeFix(fix, asks, respostas) junta as respostas e confere cada uma;
   3. no cadastro, fixForm(...) devolve o formulário já arrumado;
      no item salvo, fixProduct(...) devolve o que gravar (a mesma conta do
      "Salvar", com resolveCharge).
   Sem servidor e sem React: serve na tela e no servidor.
   ========================================================================== */

/** O item como a loja escreveu, no formato que as regras e a IA leem. Preços em centavos */
export type ItemDraft = {
  name: string;
  description: string;
  trade: ChargeTrade;
  mode: ChargeMode;
  /** preço único, o mais barato ou, sob orçamento, o de referência; 0 = sem preço */
  price: number;
  /** só no jeito "measure" */
  unit: MeasureUnit | null;
  /** quantidades à venda ("Cento"), com o preço cheio de cada uma */
  packs: { name: string; units?: number; price: number }[];
  /** o grupo que muda o preço (sabor, tamanho…); null = o preço é um só */
  flavors: { title: string; names: string[] } | null;
  /** os outros grupos de opções do item */
  groups: { name: string; max: number; choices: string[] }[];
  /** perguntas ao cliente, só o texto */
  questions: string[];
  /** roupa com tamanho ou cor marcados (lib/variants.ts): a grade já diz tudo, e o conferente não opina */
  sized?: boolean;
  /** vem mais de um e o cliente monta cada um (lib/build.ts); ausente = item comum */
  build?: Build;
  /** ainda é comum, mas dá para montar cada um. `guess`: o que o nome diz; `units`: as quantidades que a loja não separou em grupos */
  canBuild?: { guess: Build | null; units: number[]; /** por quantidade: o que muda no preço ou nos limites ao ligar (lib/build-care.ts) */ care?: Record<number, string> };
  /** preço zero com o valor nas escolhas obrigatórias: o mínimo que elas somam */
  least?: number;
  /** serviço: o que a profissão da loja diz deste item (lib/trade-fill.ts) */
  care?: ItemCare;
};

/** O conserto. Só tem o que a loja escreveu: o que falta fica de fora e vira pergunta em `asks` */
export type ItemFix = {
  mode: ChargeMode;
  /** preço novo em centavos; ausente = o de agora (ou o que a loja responder em "price") */
  price?: number;
  /** só no jeito "measure" */
  unit?: MeasureUnit;
  /** só no jeito "qty". Sem `price`, a loja responde em `pack:<units>` */
  packs?: { name: string; units: number; price?: number }[];
  /** lista de escolha que falta no item. Com `price` em todos, o preço muda pela escolha. Lista vazia = a loja responde em "flavors" */
  flavors?: { title: string; items: { name: string; price?: number }[]; max: number; /** o preço muda pela escolha e ainda falta o de alguma: a loja responde em `opt:<nome>` */ each?: true };
  /** o cliente passa a montar cada um. Ausente = fica como está */
  build?: Build;
  /** as outras listas de cada um ("Sabor" e também "Complemento" e "Adicional"). Lista vazia = a loja responde em `more:<posição>` */
  more?: MoreGroup[];
  /** serviço: o tempo que faltava, em minutos */
  durationMin?: number;
  /** o conselho da profissão não deixa: a promoção sai */
  noPromo?: true;
};
/** `paid`: cada escolha soma o seu preço, e sem ele a loja não grava */
export type MoreGroup = { title: string; items: { name: string; price?: number }[]; max: number; paid?: true };
export const moreKey = (n: number) => `more:${n}`;
export const isMoreAsk = (a: Pick<ItemAsk, "key">) => a.key.startsWith("more:");

/** "Morango 3", "creme de avelã R$ 4,50": o nome e o preço dele */
function namePrice(text: string): { name: string; price?: number } {
  const m = /^(.*?\p{L}.*?)[\s:=+-]+(?:r\$\s*)?(\d{1,5}(?:[.,]\d{1,2})?)(?:\s*(?:reais|real))?$/iu.exec(text.trim());
  const price = m ? parseMoney(m[2]) : NaN;
  return m && Number.isFinite(price) && price <= MAX_MONEY_CENTS ? { name: m[1].trim(), price } : { name: text };
}
/** Os nomes digitados num campo, sem repetir; no grupo pago, com o preço de cada um */
export function typedNames(text: string, paid = false): { name: string; price?: number }[] {
  const seen = new Set<string>();
  return splitNames(text).map((n) => (paid ? namePrice(n) : { name: n })).filter((i) => !seen.has(fold(i.name)) && seen.add(fold(i.name)));
}

/** Pergunta curta sobre o que só a loja sabe */
export type ItemAsk = {
  /** "price", "flavors", "pack:25" ou "opt:media": a chave da resposta em ItemAnswers */
  key: string;
  label: string;
  /** money: um preço; names: nomes separados por vírgula */
  kind: "money" | "names";
  hint?: string;
  /** o que já vem escrito no campo, em centavos: a loja só confirma */
  value?: number;
  /** false = pode ficar em branco ("não vendo meio cento") */
  required: boolean;
};
/** Respostas como digitadas, por chave de ItemAsk. Sem a chave, vale o que já vinha escrito */
export type ItemAnswers = Record<string, string>;

export type ItemWrong = {
  ok: false;
  /** uma frase curta, dita ao lojista */
  reason: string;
  fix: ItemFix;
  asks: ItemAsk[];
  /** high: caso claro; medium: a IA acha, mas pode ser de propósito */
  confidence: "high" | "medium";
  /** ligar "monta cada um" muda também o preço ou os limites: a loja confere no cadastro, nada é arrumado num toque */
  care?: string;
};
export type ItemVerdict = { ok: true } | ItemWrong;

export const OK: ItemVerdict = { ok: true };

/* ------------------------------ produto → rascunho ------------------------------ */

/** O que o conferente lê de um produto, como vem do banco ou do que o formulário vai gravar */
export type ItemRow = { name: string; description: string | null; price: number; priceType?: string | null; measure?: unknown; options: unknown; questions?: unknown; build?: unknown; comboItems?: unknown; course?: unknown; requiresPrescription?: boolean; durationMin?: number | null; promoPrice?: number | null };

const kindOf = (trade: ChargeTrade): StoreKind => (!isGoods(trade) ? "service" : trade === "fashion" || trade === "retail" ? trade : "food");
// com a mesma escolha duas vezes, a loja já tentou separar: montar cada um repetiria tudo. Primeiro sai o repetido
const twice = (options: unknown) => {
  const names = parseOptionGroups(options).map((g) => plain(g.name));
  return new Set(names).size < names.length;
};
/** Dá para montar cada um neste item? E em quais quantidades, porque "Sabor do 1º açaí" já é a loja separando */
function buildPart(p: ItemRow, trade: ChargeTrade): Pick<ItemDraft, "build" | "canBuild"> {
  const build = buildOf(p, kindOf(trade));
  if (build) return { build };
  // "2 açaís" vendido por quantidade é o combo: sem o grupo da quantidade, dá para montar cada um
  const [pack, ...more] = parseOptionGroups(p.options).filter((g) => g.role === "pack").flatMap((g) => g.choices);
  if (pack && more.length) return {};
  if (pack) return buildPart({ ...p, price: p.price + pack.price, options: parseOptionGroups(p.options).filter((g) => g.role !== "pack") }, trade);
  if (!buildFits(p, kindOf(trade)) || twice(p.options)) return {};
  const units = Array.from({ length: BUILD_MAX - BUILD_MIN + 1 }, (_, i) => BUILD_MIN + i).filter((n) => guessBuild({ name: `${n} pizzas`, options: p.options }));
  if (!units.length) return {};
  const care = Object.fromEntries(units.flatMap((n) => { const c = buildCare(p, n); return c ? [[n, c]] : []; }));
  return { canBuild: { guess: guessBuild(p), units, ...(Object.keys(care).length ? { care } : {}) } };
}

/** `pro`: a profissão de quem presta serviço. Sem ela, o rascunho é o de sempre */
export function draftOf(p: ItemRow, trade: ChargeTrade, pro?: Pick<Profession, "pack" | "consult"> | null): ItemDraft {
  const options = parseOptionGroups(p.options);
  const mode = chargeMode(p);
  const pack = mode === "qty" ? options.find((g) => g.role === "pack") : undefined;
  const flavor = options.find((g) => g.role === "flavor");
  const least = p.price === 0 && (mode === "fixed" || mode === "from") ? requiredExtra(options) : 0;
  const unit = mode === "measure" ? (parseMeasure(p.measure)?.unit ?? null) : null;
  const care = pro ? careOf(p, mode, unit, pro) : null;
  const cheapest = (packId: string) => (flavor ? Math.min(...flavor.choices.map((c) => c.by?.[packId] ?? c.price)) : 0);
  return {
    name: p.name.trim(),
    description: (p.description ?? "").trim(),
    trade,
    mode,
    price: p.price,
    unit,
    packs: (pack?.choices ?? []).map((c) => ({ name: c.name, ...(c.units ? { units: c.units } : {}), price: p.price + c.price + cheapest(c.id) })),
    flavors: flavor ? { title: flavor.name, names: flavor.choices.map((c) => c.name) } : null,
    groups: options.filter((g) => !g.role).map((g) => ({ name: g.name, max: g.max, choices: g.choices.map((c) => c.name) })),
    questions: parseQuestions(p.questions).map((q) => q.label),
    ...(options.some((g) => g.axis) ? { sized: true } : {}),
    ...(least ? { least } : {}),
    ...(care ? { care } : {}),
    ...buildPart(p, trade),
  };
}

/* ------------------------------ respostas ------------------------------ */

const fold = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
export const packKey = (units: number) => `pack:${units}`;

/** "opt:media-familia": o campo de preço de cada opção */
const OPT = "opt:";
export const isOptionAsk = (a: Pick<ItemAsk, "key">) => a.key.startsWith(OPT);
/** A chave da opção em cada posição. Nomes iguais sem acento ("Côco" e "Coco") não dividem o campo */
export function optionKeys(fix: ItemFix): string[] {
  const seen = new Set<string>();
  return (fix.flavors?.items ?? []).map((o, n) => {
    const key = OPT + (plain(o.name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || n);
    const own = seen.has(key) ? `${key}-${n}` : key;
    seen.add(own);
    return own;
  });
}
/** Um campo de preço para cada opção; o que já foi dito vem escrito */
export function optionAsks(fix: ItemFix): ItemAsk[] {
  const keys = optionKeys(fix);
  return (fix.flavors?.items ?? []).map((o, n) => ({ key: keys[n], label: `Preço de ${o.name}`, kind: "money", ...(o.price != null ? { value: o.price } : {}), required: true }));
}
/** Todas as opções têm o seu preço */
export const optionsPriced = (fix: Pick<ItemFix, "flavors">) => Boolean(fix.flavors?.items.length) && fix.flavors!.items.every((i) => i.price != null);

/** O conserto com as respostas da loja, ou o erro de cada pergunta (por chave) */
export function completeFix(fix: ItemFix, asks: readonly ItemAsk[], answers: ItemAnswers = {}): { ok: true; fix: ItemFix } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const keys = optionKeys(fix);
  const out: ItemFix = { ...fix, ...(fix.packs ? { packs: fix.packs.map((p) => ({ ...p })) } : {}), ...(fix.flavors ? { flavors: { ...fix.flavors, items: [...fix.flavors.items] } } : {}), ...(fix.more ? { more: fix.more.map((g) => ({ ...g })) } : {}) };
  for (const ask of asks) {
    const given = Object.hasOwn(answers, ask.key) ? answers[ask.key] : undefined;
    const text = (typeof given === "string" ? given : ask.value != null ? centsToInput(ask.value) : "").trim();
    if (ask.kind === "names") {
      const group = isMoreAsk(ask) ? out.more?.[Number(ask.key.slice(5))] : out.flavors;
      const paid = Boolean(group && "paid" in group && group.paid);
      const names = typedNames(text, paid);
      const many = flavorPlural(fold(group?.title ?? "sabor")).replace("opçãos", "opções");
      const free = paid ? names.find((n) => n.price == null) : undefined;
      if (paid && !names.length) errors[ask.key] = "Escreva cada nome com o preço. Exemplo: morango 3,00.";
      else if (free) errors[ask.key] = `Coloque o preço de ${free.name}. Exemplo: ${fold(free.name)} 3,00.`;
      else if (names.length < 2 && !paid) errors[ask.key] = many === "opções" ? "Escreva pelo menos duas opções." : `Escreva pelo menos dois ${many}.`;
      else if (names.length > MAX_OPTION_CHOICES) errors[ask.key] = `São até ${MAX_OPTION_CHOICES} por item. Tire ${names.length - MAX_OPTION_CHOICES}.`;
      else if (group) group.items = names;
      continue;
    }
    if (!text) {
      if (ask.required) errors[ask.key] = "Coloque o preço.";
      continue;
    }
    const cents = parseMoney(text);
    const wrong = typedMoneyError(text, MAX_MONEY_CENTS) ?? (cents > 0 ? null : "O preço precisa ser maior que zero.");
    if (wrong) errors[ask.key] = wrong;
    else if (ask.key === "price") out.price = cents;
    else if (isOptionAsk(ask)) out.flavors?.items.forEach((o, n, all) => keys[n] === ask.key && (all[n] = { ...o, price: cents }));
    else {
      const pack = out.packs?.find((p) => packKey(p.units) === ask.key);
      if (pack) pack.price = cents;
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  // quantidade em branco é uma que a loja não vende
  if (out.packs) {
    out.packs = out.packs.filter((p) => p.price != null);
    const first = asks.find((a) => a.key.startsWith("pack:"));
    if (!out.packs.length && first) return { ok: false, errors: { [first.key]: "Coloque o preço de pelo menos uma quantidade." } };
  }
  if (out.flavors) {
    out.flavors.max = Math.max(1, Math.min(out.flavors.max, out.flavors.items.length));
    delete out.flavors.each;
  }
  for (const g of out.more ?? []) g.max = Math.max(1, Math.min(g.max, g.items.length));
  return { ok: true, fix: out };
}

/* ------------------------------ conserto → formulário ------------------------------ */

/** A parte do cadastro que o conserto muda */
export type FixTarget = { form: ChargeForm; /** os outros grupos de opções */ rest: OptionGroup[]; questions: ServiceQuestion[]; /** o cliente monta cada um; só volta mudado se veio, ou se o conserto liga */ build?: Build | null; /** as perguntas da profissão para quem passa a ser sob orçamento; sem elas, as do ramo */ asks?: ServiceQuestion[] };

/** Grupo comum de escolha ("Sabor", 1 a 3), com ids que ainda não existem no item */
function choiceGroup(f: Pick<MoreGroup, "title" | "items" | "max">, used: ReadonlySet<string>): OptionGroup {
  let n = 0;
  const id = () => {
    let next = "";
    do next = `ck_${++n}`;
    while (used.has(next));
    return next;
  };
  // complemento e adicional são opcionais; sabor, cor e tamanho o cliente precisa escolher
  return { id: id(), name: f.title, min: /^(?:complemento|adicional|acompanhamento|cobertura|fruta|ingrediente)/i.test(f.title) ? 0 : 1, max: Math.max(1, Math.min(f.max, f.items.length)), choices: f.items.slice(0, MAX_OPTION_CHOICES).map((i) => ({ id: id(), name: i.name, price: i.price ?? 0 })) };
}

/**
 * Passa o conserto (já completo) para o formulário de "Como você cobra?". Os grupos de opções que o item já tem ficam
 * como estão. Produto que deixa de ser orçamento perde as perguntas do orçamento, como no cadastro; serviço fica com as dele.
 * `name` escolhe as perguntas de quem passa a ser sob orçamento.
 */
export function fixForm(now: FixTarget, fix: ItemFix, trade: ChargeTrade, name = ""): FixTarget {
  const was = now.form.mode;
  let form = switchMode(now.form, fix.mode);
  let rest = now.rest;
  const priced = fix.flavors?.items.length ? fix.flavors.items.every((i) => i.price != null) : false;
  const text = fix.price != null ? centsToInput(fix.price) : null;
  switch (fix.mode) {
    case "fixed":
    case "from":
      if (priced && fix.flavors)
        form = { ...form, title: fix.flavors.title, fixed: { price: "", on: true, rows: fix.flavors.items.slice(0, MAX_FLAVOR_CHOICES).map((i, n) => ({ id: `ck_f${n + 1}`, name: i.name, price: centsToInput(i.price!) })) } };
      else if (text != null) form = { ...form, fixed: { ...form.fixed, on: false, price: text } };
      break;
    case "measure":
      form = { ...form, measure: { ...(fix.unit ? changeUnit(form.measure, fix.unit) : form.measure), ...(text != null ? { on: false, price: text } : {}) } };
      break;
    case "qty":
      if (fix.packs?.length)
        form = {
          ...form,
          qty: { ...form.qty, on: false, packs: fix.packs.map((p, n) => ({ id: `ck_q${n + 1}`, name: p.name, units: p.units, price: p.price != null ? centsToInput(p.price) : "", own: true })) },
        };
      break;
    case "quote":
      form = { ...form, quote: text != null && fix.price! > 0 ? { on: true, price: text } : { on: false, price: "" } };
      break;
  }
  if (fix.flavors?.items.length && !priced && !rest.some((g) => fold(g.name) === fold(fix.flavors!.title))) {
    const used = new Set(rest.flatMap((g) => [g.id, ...g.choices.map((c) => c.id)]));
    rest = [...rest, choiceGroup(fix.flavors, used)];
  }
  for (const g of fix.more ?? []) {
    if (!g.items.length || rest.some((x) => fold(x.name) === fold(g.title))) continue;
    rest = [...rest, choiceGroup(g, new Set(rest.flatMap((x) => [x.id, ...x.choices.map((c) => c.id)])))];
  }
  const service = cleanServiceKind(trade) != null;
  const questions = fix.mode === "quote" ? (now.questions.length ? now.questions : (now.asks ?? startQuestions(trade, name))) : was === "quote" && !service ? [] : now.questions;
  // por kg, por quantidade e sob orçamento não há o que montar um por um
  const build = fix.mode === "fixed" || fix.mode === "from" ? (fix.build ?? now.build ?? null) : null;
  return { form, rest, questions, ...(now.build !== undefined || fix.build ? { build } : {}) };
}

/* ------------------------------ conserto → produto ------------------------------ */

/** O que o conserto lê e grava de um produto salvo. Foto, seção, destaque, nome e descrição não entram */
export type FixRow = { name: string; price: number; priceType: string; promoPrice: number | null; measure: unknown; options: unknown; questions: unknown; serves: number | null; leadTimeDays: number | null; stock: number | null; build?: unknown; description?: string | null; durationMin?: number | null };
export type FixData = { price: number; priceType: PriceType; promoPrice: number | null; measure: Measure | null; options: OptionGroup[]; questions: ServiceQuestion[]; serves: number | null; leadTimeDays: number | null; stock: number | null; build: Build | null; /** só quando o conserto põe o tempo */ durationMin?: number | null };

/** As mesmas regras do "Salvar" do cadastro. O conserto precisa estar completo (completeFix) */
export function fixProduct(p: FixRow, fix: ItemFix, trade: ChargeTrade, asks?: ServiceQuestion[]): { ok: true; data: FixData } | { ok: false; message: string } {
  const options = parseOptionGroups(p.options);
  const read = readCharge({ price: p.price, priceType: p.priceType, measure: p.measure, options }, trade);
  const next = fixForm({ ...read, questions: parseQuestions(p.questions), build: parseBuild(p.build), asks }, fix, trade, p.name);
  if (next.rest.length > MAX_OPTION_GROUPS) return { ok: false, message: `São até ${MAX_OPTION_GROUPS} grupos de opções por item. Tire um no cadastro do item.` };
  const charge = resolveCharge(chargeWire(next.form, trade), next.rest);
  if (!charge.ok) return { ok: false, message: Object.values(charge.errors)[0] ?? "Confira os preços deste item." };
  // última trava: preço por sabor, material ou adicional da loja nunca some num conserto
  const kept = new Set(charge.options.flatMap((g) => g.choices.map((c) => c.id)));
  const unit = parseMeasure(p.measure)?.unit;
  // "+ R$ 10 por kg" só vale na mesma medida
  const samePer = fix.mode === "measure" && charge.measure?.unit === unit;
  // a quantidade única ("2 açaís") sai de propósito quando o cliente passa a montar cada um
  const given = fix.build ? options.filter((g) => g.role !== "pack" || g.choices.length > 1) : options;
  if (given.some((g) => g.choices.some((c) => !kept.has(c.id) || (c.per && c.price > 0 && !samePer)))) return { ok: false, message: "Este conserto apagaria opções do item. Abra o cadastro dele para mudar." };
  if (charge.priceType === "FROM" && charge.price <= 0) return { ok: false, message: "Informe o valor mínimo." };
  const byAmount = noStock(fix.mode);
  const quote = charge.priceType === "QUOTE";
  return {
    ok: true,
    data: {
      price: charge.price,
      priceType: charge.priceType,
      measure: charge.measure,
      options: charge.options,
      questions: next.questions,
      // promoção só continua se ainda for menor que o preço
      promoPrice: quote || fix.noPromo || fix.mode === "qty" || p.promoPrice == null || p.promoPrice >= charge.price ? null : p.promoPrice,
      serves: byAmount || quote ? null : p.serves,
      // o prazo do orçamento sai na resposta da loja
      leadTimeDays: quote ? null : p.leadTimeDays,
      // por kg, medida ou quantidade não há controle de estoque
      stock: byAmount ? null : p.stock,
      build: buildOf({ name: p.name, description: p.description, options: charge.options, measure: charge.measure, priceType: charge.priceType, build: next.build }, kindOf(trade)),
      ...(fix.durationMin ? { durationMin: fix.durationMin } : {}),
    },
  };
}

/** O que o jeito novo não tem e sai do item, dito antes de a loja tocar em "Arrumar". null = nada sai */
export function fixLoses(p: Pick<FixRow, "promoPrice" | "stock" | "serves" | "build">, fix: Pick<ItemFix, "mode" | "noPromo">): string | null {
  const [byAmount, quote] = [noStock(fix.mode), fix.mode === "quote"];
  const out = [...(p.promoPrice != null && (quote || fix.noPromo || fix.mode === "qty") ? ["a promoção"] : []), ...(p.stock != null && byAmount ? ["o estoque"] : []), ...(p.serves != null && (byAmount || quote) ? ["quantas pessoas serve"] : []), ...(parseBuild(p.build) && (byAmount || quote) ? ["a montagem de cada um"] : [])];
  if (!out.length) return null;
  return `${out.length > 1 ? "Saem" : "Sai"} deste item: ${out.length > 1 ? `${out.slice(0, -1).join(", ")} e ${out.at(-1)}` : out[0]}.`;
}

/* ------------------------------ antes e depois ------------------------------ */

/** "Morango · + R$ 3,00": a escolha que soma no preço */
export const extraText = ({ name, price }: { name: string; price?: number }) => (price ? `${name} · + ${money(price)}` : name);

/** O rascunho como fica depois do conserto (completo ou não), para mostrar o depois */
export function draftAfter(d: ItemDraft, fix: ItemFix): ItemDraft {
  const priced = Boolean(fix.flavors?.items.length) && fix.flavors!.items.every((i) => i.price != null);
  const quoteLeft = d.mode === "quote" && fix.mode !== "quote" && cleanServiceKind(d.trade) == null;
  const prices = priced ? fix.flavors!.items.map((i) => i.price!) : [];
  const { build: was, care, ...rest } = d;
  const { minutes, noPromo, ...held } = care ?? {};
  const left: ItemCare = { ...held, ...(minutes && !fix.durationMin ? { minutes } : {}), ...(noPromo && !fix.noPromo && fix.mode !== "quote" ? { noPromo } : {}) };
  const build = fix.mode === "fixed" || fix.mode === "from" ? (fix.build ?? was) : undefined;
  return {
    ...rest,
    mode: fix.mode,
    price: priced ? Math.min(...prices) : (fix.price ?? (fix.mode === "quote" || d.mode === "quote" || (d.mode === "qty") !== (fix.mode === "qty") ? 0 : d.price)),
    unit: fix.mode === "measure" ? (fix.unit ?? d.unit) : null,
    packs: fix.mode === "qty" ? (fix.packs?.map((p) => ({ name: p.name, units: p.units, price: p.price ?? 0 })) ?? d.packs) : [],
    flavors: priced ? { title: fix.flavors!.title, names: fix.flavors!.items.map((i) => i.name) } : d.flavors,
    groups: [
      ...d.groups,
      ...(fix.flavors && !priced ? [{ name: fix.flavors.title, max: fix.flavors.max, choices: fix.flavors.items.map((i) => i.name) }] : []),
      ...(fix.more ?? []).map((g) => ({ name: g.title, max: g.max, choices: g.items.map(extraText) })),
    ],
    questions: quoteLeft ? [] : fix.mode === "quote" && !d.questions.length ? (care?.asks ?? startQuestions(d.trade, d.name)).map((q) => q.label) : d.questions,
    ...(build ? { build } : {}),
    ...(care && Object.keys(left).length ? { care: left } : {}),
  };
}

/** O item como o cliente vê, em textos prontos para os quadros "antes" e "depois" */
export type ItemLook = {
  /** nome do jeito: "Preço fixo" */
  how: string;
  /** "R$ 23,00", "Sob orçamento", "a partir de R$ 40,00 o cento"; "" = ainda falta o preço */
  price: string;
  /** quantidades à venda; price "" = falta */
  packs: { name: string; price: string }[];
  /** listas de escolha do cliente ("Sabor", até 3); names vazio = falta a loja dizer */
  choices: { title: string; names: string[]; max: number }[];
  /** perguntas que o cliente responde escrevendo */
  questions: string[];
  /** o cliente monta cada um: "Açaí 1", "Açaí 2". Ausente = item comum */
  units?: string[];
  /** serviço em que o tempo faz falta: "1h"; "" = falta. Ausente = nada a dizer */
  time?: string;
  /** está em promoção e não pode */
  promo?: true;
};

export function itemLook(d: ItemDraft): ItemLook {
  const choices = [...(d.flavors ? [{ title: d.flavors.title, names: d.flavors.names, max: 1 }] : []), ...d.groups.map((g) => ({ title: g.name, names: g.choices, max: g.max }))];
  const packs = d.packs.map((p) => ({ name: p.name, price: p.price > 0 ? money(p.price) : "" }));
  const base = { how: chargeName(d.mode, d.trade), packs, choices, questions: d.questions, ...(d.build ? { units: unitNames(d.build, d.name) } : {}), ...(d.care?.minutes ? { time: "" } : {}), ...(d.care?.noPromo ? { promo: true as const } : {}) };
  if (d.mode === "quote") return { ...base, price: d.price > 0 ? `Sob orçamento · a partir de ${money(d.price)}` : "Sob orçamento" };
  if (d.mode === "qty") {
    const low = d.packs.filter((p) => p.price > 0).sort((a, b) => a.price - b.price)[0];
    return { ...base, price: low ? `${d.packs.length > 1 ? "a partir de " : ""}${money(low.price)} ${packText(low.name)}` : "" };
  }
  if (d.price <= 0 && d.least && d.mode !== "measure") return { ...base, price: `a partir de ${money(d.least * (d.build?.units ?? 1))}` };
  if (d.price <= 0) return { ...base, price: d.mode === "fixed" ? "Grátis" : "" };
  if (d.mode === "measure") return { ...base, price: `${money(d.price)} ${UNIT[d.unit ?? "kg"].price}` };
  return { ...base, price: `${d.mode === "from" || d.flavors ? "a partir de " : ""}${money(d.price)}` };
}

/** O depois: igual a itemLook, mas preço que falta fica "" (e não "Grátis") */
export function lookAfter(d: ItemDraft, fix: ItemFix): ItemLook {
  const after = draftAfter(d, fix);
  const look: ItemLook = { ...itemLook(after), ...(fix.durationMin ? { time: durationText(fix.durationMin).replace("≈ ", "") } : {}) };
  return after.price <= 0 && after.mode === "fixed" && !after.least ? { ...look, price: "" } : look;
}
