import { changeUnit, chargeWire, noStock, readCharge, resolveCharge, splitNames, switchMode, type ChargeForm } from "@/components/painel/charge/form";
import { MAX_FLAVOR_CHOICES, MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { chargeMode, chargeName, flavorPlural, type ChargeMode, type ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput, money, parseMoney } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import { UNIT, parseMeasure, type Measure, type MeasureUnit } from "@/lib/measure";
import { packText, type PriceType } from "@/lib/price-type";
import { startQuestions } from "@/lib/quote-questions";
import { parseQuestions, type ServiceQuestion } from "@/lib/service-questions";
import { cleanServiceKind } from "@/lib/service-kinds";
import { typedMoneyError } from "@/lib/typed-money";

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
};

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
};
export type ItemVerdict = { ok: true } | ItemWrong;

export const OK: ItemVerdict = { ok: true };

/* ------------------------------ produto → rascunho ------------------------------ */

/** O que o conferente lê de um produto, como vem do banco ou do que o formulário vai gravar */
export type ItemRow = { name: string; description: string | null; price: number; priceType?: string | null; measure?: unknown; options: unknown; questions?: unknown };

export function draftOf(p: ItemRow, trade: ChargeTrade): ItemDraft {
  const options = parseOptionGroups(p.options);
  const mode = chargeMode(p);
  const pack = mode === "qty" ? options.find((g) => g.role === "pack") : undefined;
  const flavor = options.find((g) => g.role === "flavor");
  const cheapest = (packId: string) => (flavor ? Math.min(...flavor.choices.map((c) => c.by?.[packId] ?? c.price)) : 0);
  return {
    name: p.name.trim(),
    description: (p.description ?? "").trim(),
    trade,
    mode,
    price: p.price,
    unit: mode === "measure" ? (parseMeasure(p.measure)?.unit ?? null) : null,
    packs: (pack?.choices ?? []).map((c) => ({ name: c.name, ...(c.units ? { units: c.units } : {}), price: p.price + c.price + cheapest(c.id) })),
    flavors: flavor ? { title: flavor.name, names: flavor.choices.map((c) => c.name) } : null,
    groups: options.filter((g) => !g.role).map((g) => ({ name: g.name, max: g.max, choices: g.choices.map((c) => c.name) })),
    questions: parseQuestions(p.questions).map((q) => q.label),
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
  const out: ItemFix = { ...fix, ...(fix.packs ? { packs: fix.packs.map((p) => ({ ...p })) } : {}), ...(fix.flavors ? { flavors: { ...fix.flavors, items: [...fix.flavors.items] } } : {}) };
  for (const ask of asks) {
    const given = Object.hasOwn(answers, ask.key) ? answers[ask.key] : undefined;
    const text = (typeof given === "string" ? given : ask.value != null ? centsToInput(ask.value) : "").trim();
    if (ask.kind === "names") {
      const seen = new Set<string>();
      const names = splitNames(text).filter((n) => !seen.has(fold(n)) && seen.add(fold(n)));
      const many = flavorPlural(fold(out.flavors?.title ?? "sabor")).replace("opçãos", "opções");
      if (names.length < 2) errors[ask.key] = many === "opções" ? "Escreva pelo menos duas opções." : `Escreva pelo menos dois ${many}.`;
      else if (names.length > MAX_OPTION_CHOICES) errors[ask.key] = `São até ${MAX_OPTION_CHOICES} por item. Tire ${names.length - MAX_OPTION_CHOICES}.`;
      else if (out.flavors) out.flavors.items = names.map((name) => ({ name }));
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
  return { ok: true, fix: out };
}

/* ------------------------------ conserto → formulário ------------------------------ */

/** A parte do cadastro que o conserto muda */
export type FixTarget = { form: ChargeForm; /** os outros grupos de opções */ rest: OptionGroup[]; questions: ServiceQuestion[] };

/** Grupo comum de escolha ("Sabor", 1 a 3), com ids que ainda não existem no item */
function choiceGroup(f: NonNullable<ItemFix["flavors"]>, used: ReadonlySet<string>): OptionGroup {
  let n = 0;
  const id = () => {
    let next = "";
    do next = `ck_${++n}`;
    while (used.has(next));
    return next;
  };
  return { id: id(), name: f.title, min: 1, max: Math.max(1, Math.min(f.max, f.items.length)), choices: f.items.slice(0, MAX_OPTION_CHOICES).map((i) => ({ id: id(), name: i.name, price: 0 })) };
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
  const service = cleanServiceKind(trade) != null;
  const questions = fix.mode === "quote" ? (now.questions.length ? now.questions : startQuestions(trade, name)) : was === "quote" && !service ? [] : now.questions;
  return { form, rest, questions };
}

/* ------------------------------ conserto → produto ------------------------------ */

/** O que o conserto lê e grava de um produto salvo. Foto, seção, destaque, nome e descrição não entram */
export type FixRow = { name: string; price: number; priceType: string; promoPrice: number | null; measure: unknown; options: unknown; questions: unknown; serves: number | null; leadTimeDays: number | null; stock: number | null };
export type FixData = { price: number; priceType: PriceType; promoPrice: number | null; measure: Measure | null; options: OptionGroup[]; questions: ServiceQuestion[]; serves: number | null; leadTimeDays: number | null; stock: number | null };

/** As mesmas regras do "Salvar" do cadastro. O conserto precisa estar completo (completeFix) */
export function fixProduct(p: FixRow, fix: ItemFix, trade: ChargeTrade): { ok: true; data: FixData } | { ok: false; message: string } {
  const options = parseOptionGroups(p.options);
  const read = readCharge({ price: p.price, priceType: p.priceType, measure: p.measure, options }, trade);
  const next = fixForm({ ...read, questions: parseQuestions(p.questions) }, fix, trade, p.name);
  if (next.rest.length > MAX_OPTION_GROUPS) return { ok: false, message: `São até ${MAX_OPTION_GROUPS} grupos de opções por item. Tire um no cadastro do item.` };
  const charge = resolveCharge(chargeWire(next.form, trade), next.rest);
  if (!charge.ok) return { ok: false, message: Object.values(charge.errors)[0] ?? "Confira os preços deste item." };
  // última trava: preço por sabor, material ou adicional da loja nunca some num conserto
  const kept = new Set(charge.options.flatMap((g) => g.choices.map((c) => c.id)));
  const unit = parseMeasure(p.measure)?.unit;
  // "+ R$ 10 por kg" só vale na mesma medida
  const samePer = fix.mode === "measure" && charge.measure?.unit === unit;
  if (options.some((g) => g.choices.some((c) => !kept.has(c.id) || (c.per && c.price > 0 && !samePer)))) return { ok: false, message: "Este conserto apagaria opções do item. Abra o cadastro dele para mudar." };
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
      promoPrice: quote || fix.mode === "qty" || p.promoPrice == null || p.promoPrice >= charge.price ? null : p.promoPrice,
      serves: byAmount || quote ? null : p.serves,
      // o prazo do orçamento sai na resposta da loja
      leadTimeDays: quote ? null : p.leadTimeDays,
      // por kg, medida ou quantidade não há controle de estoque
      stock: byAmount ? null : p.stock,
    },
  };
}

/** O que o jeito novo não tem e sai do item, dito antes de a loja tocar em "Arrumar". null = nada sai */
export function fixLoses(p: Pick<FixRow, "promoPrice" | "stock" | "serves">, fix: Pick<ItemFix, "mode">): string | null {
  const [byAmount, quote] = [noStock(fix.mode), fix.mode === "quote"];
  const out = [...(p.promoPrice != null && (quote || fix.mode === "qty") ? ["a promoção"] : []), ...(p.stock != null && byAmount ? ["o estoque"] : []), ...(p.serves != null && (byAmount || quote) ? ["quantas pessoas serve"] : [])];
  if (!out.length) return null;
  return `${out.length > 1 ? "Saem" : "Sai"} deste item: ${out.length > 1 ? `${out.slice(0, -1).join(", ")} e ${out.at(-1)}` : out[0]}.`;
}

/* ------------------------------ antes e depois ------------------------------ */

/** O rascunho como fica depois do conserto (completo ou não), para mostrar o depois */
export function draftAfter(d: ItemDraft, fix: ItemFix): ItemDraft {
  const priced = Boolean(fix.flavors?.items.length) && fix.flavors!.items.every((i) => i.price != null);
  const quoteLeft = d.mode === "quote" && fix.mode !== "quote" && cleanServiceKind(d.trade) == null;
  const prices = priced ? fix.flavors!.items.map((i) => i.price!) : [];
  return {
    ...d,
    mode: fix.mode,
    price: priced ? Math.min(...prices) : (fix.price ?? (fix.mode === "quote" || d.mode === "quote" || (d.mode === "qty") !== (fix.mode === "qty") ? 0 : d.price)),
    unit: fix.mode === "measure" ? (fix.unit ?? d.unit) : null,
    packs: fix.mode === "qty" ? (fix.packs?.map((p) => ({ name: p.name, units: p.units, price: p.price ?? 0 })) ?? d.packs) : [],
    flavors: priced ? { title: fix.flavors!.title, names: fix.flavors!.items.map((i) => i.name) } : d.flavors,
    groups: fix.flavors && !priced ? [...d.groups, { name: fix.flavors.title, max: fix.flavors.max, choices: fix.flavors.items.map((i) => i.name) }] : d.groups,
    questions: quoteLeft ? [] : fix.mode === "quote" && !d.questions.length ? startQuestions(d.trade, d.name).map((q) => q.label) : d.questions,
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
};

export function itemLook(d: ItemDraft): ItemLook {
  const choices = [...(d.flavors ? [{ title: d.flavors.title, names: d.flavors.names, max: 1 }] : []), ...d.groups.map((g) => ({ title: g.name, names: g.choices, max: g.max }))];
  const packs = d.packs.map((p) => ({ name: p.name, price: p.price > 0 ? money(p.price) : "" }));
  const base = { how: chargeName(d.mode, d.trade), packs, choices, questions: d.questions };
  if (d.mode === "quote") return { ...base, price: d.price > 0 ? `Sob orçamento · a partir de ${money(d.price)}` : "Sob orçamento" };
  if (d.mode === "qty") {
    const low = d.packs.filter((p) => p.price > 0).sort((a, b) => a.price - b.price)[0];
    return { ...base, price: low ? `${d.packs.length > 1 ? "a partir de " : ""}${money(low.price)} ${packText(low.name)}` : "" };
  }
  if (d.price <= 0) return { ...base, price: d.mode === "fixed" ? "Grátis" : "" };
  if (d.mode === "measure") return { ...base, price: `${money(d.price)} ${UNIT[d.unit ?? "kg"].price}` };
  return { ...base, price: `${d.mode === "from" || d.flavors ? "a partir de " : ""}${money(d.price)}` };
}

/** O depois: igual a itemLook, mas preço que falta fica "" (e não "Grátis") */
export function lookAfter(d: ItemDraft, fix: ItemFix): ItemLook {
  const after = draftAfter(d, fix);
  const look = itemLook(after);
  return after.price <= 0 && after.mode === "fixed" ? { ...look, price: "" } : look;
}
