import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { PACK_PRESETS, type ChargeMode } from "@/lib/charge-mode";
import { isGoods } from "@/components/painel/charge/form";
import { money, parseMoney } from "@/lib/format";
import { UNIT, type MeasureUnit } from "@/lib/measure";
import { plain } from "./suggest";
import { OK, draftAfter, packKey, type ItemAsk, type ItemDraft, type ItemFix, type ItemVerdict, type ItemWrong } from "./types";

/* ==========================================================================
   Do diagnóstico ("isto é por quantidade") ao conserto com as perguntas. As
   regras e a IA passam por aqui: o que não está escrito pela loja nunca entra
   no conserto, vira pergunta.
   ========================================================================== */

/** Tudo o que a loja escreveu no item, sem acento */
export const itemText = (d: ItemDraft) => plain(`${d.name}\n${d.description}`);

const MONEY = String.raw`r\$ ?(\d[\d.]*(?:,\d{1,2})?)(?!\d)`;
const cents = (text: string): number | null => {
  const v = parseMoney(text.replace(/[.,]$/, ""));
  return v > 0 ? v : null;
};
/** Os valores escritos no item ("R$ 12,00"), em centavos */
export const pricesIn = (text: string): number[] => [...text.matchAll(new RegExp(MONEY, "g"))].flatMap((m) => cents(m[1]) ?? []);

/* ------------------------------ quantidades ------------------------------ */

const UNITS_NAME = new Map(PACK_PRESETS.map((p) => [p.units, p.name]));
export const packName = (units: number) => UNITS_NAME.get(units) ?? `${units} unidades`;
const PIECES = "(?:unidades?|unids?|uns?|und|pecas?|doces|docinhos|salgados|salgadinhos|brigadeiros)";
const WORDS: readonly [RegExp, number][] = [
  [/\bmeio cento\b/, 50],
  // "10 por cento" é desconto
  [/(?<!meio )(?<!\d ?por )\bcentos?\b|\bcentenas?\b/, 100],
  [/\bmeia duzia\b/, 6],
  [/(?<!meia )\bduzias?\b/, 12],
];

const MINIMUM = new RegExp(String.raw`\b(?:minim[oa]|a partir de|partir de|acima de|no minimo)(?: (?:e|de|do|por|pedido|encomenda|compra)){0,3}:? (\d{1,4}) ?${PIECES}\b`);

/** Pedido mínimo escrito em unidades: "Pedido mínimo de 25 unidades", "a partir de 25 un" */
export function minUnits(text: string): number | null {
  for (const line of text.split(/\n|[.;!](?!\d)/)) {
    // "Desconto a partir de 10 unidades" e "mínimo de 10 para entrega" falam de outra coisa
    if (/\b(descontos?|atacado|promoc\w*|gratis|brindes?|fretes?|entreg\w+)\b/.test(line)) continue;
    // "a partir de 3 unidades sai por R$ 7,00 cada": preço melhor para quem leva mais
    if (!/\bminim[oa]\b/.test(line) && /r\$|\b(sai|saem|cada|leve|levando|ganh\w+)\b/.test(line)) continue;
    const m = MINIMUM.exec(line);
    const n = m ? Number(m[1]) : 0;
    if (n >= 2 && n <= 1000) return n;
  }
  return null;
}

/** "R$ 1,20 cada", "R$ 7,00 a unidade": o preço é de um, não do pacote */
const NOT_EACH = String.raw`(?![.,]?\d)(?! ?(?:cada|\/ ?(?:un|cada|peca)|(?:a|por|o) (?:unid|un\b|peca|doce|salgad)))`;

/** Quantidades que a loja escreveu, da menor para a maior, com o preço quando ele está do lado */
export function packsIn(text: string): { units: number; price?: number }[] {
  const out = new Map<number, number | undefined>();
  const min = minUnits(text);
  if (min) out.set(min, undefined);
  for (const [re, units] of WORDS) if (re.test(text)) out.set(units, undefined);
  // "50 unidades R$ 40", "cento: R$ 130", "R$ 130 o cento"
  const noun = String.raw`(meio cento|cento|meia duzia|duzia|\d{1,4} ?${PIECES})`;
  const unitsOf = (s: string) => WORDS.find(([re]) => re.test(s))?.[1] ?? Number.parseInt(s, 10);
  const set = (word: string, price: string) => {
    const [u, v] = [unitsOf(word), cents(price)];
    if (u >= 2 && u <= 1000 && v) out.set(u, v);
  };
  for (const m of text.matchAll(new RegExp(String.raw`\b${noun}(?: por| sai(?: por| a)?| custa)? ?[:=-]? ?${MONEY}${NOT_EACH}`, "g"))) set(m[1], m[2]);
  for (const m of text.matchAll(new RegExp(String.raw`${MONEY} (?:o|a|por|cada|no|na) ${noun}\b`, "g"))) set(m[2], m[1]);
  return [...out].sort((a, b) => a[0] - b[0]).map(([units, price]) => ({ units, ...(price ? { price } : {}) }));
}

/* ------------------------------ montar ------------------------------ */

/** O que está errado e para onde vai, antes de virar conserto */
export type Finding = {
  mode: ChargeMode;
  reason: string;
  confidence: "high" | "medium";
  unit?: MeasureUnit;
  /** preço escrito pela loja; `confirm`: pode ser de outra coisa, a loja confirma */
  price?: { cents: number; confirm: boolean };
  /** `confirm`: o preço veio da referência do orçamento */
  packs?: { units: number; price?: number; confirm?: boolean }[];
  /** names vazio = perguntar quais são */
  flavors?: ItemFix["flavors"];
  /** vem mais de um: o cliente monta cada um */
  build?: ItemFix["build"];
};

const PLURAL: Record<string, string> = { Sabor: "os sabores", Cor: "as cores", Tamanho: "os tamanhos", Modelo: "os modelos", Complemento: "os complementos", Adicional: "os adicionais" };
const namesAsk = (title: string, max: number, known: number): ItemAsk => ({
  key: "flavors",
  label: PLURAL[title] ? `Quais são ${PLURAL[title]}?` : "Quais são as opções?",
  kind: "names",
  // o teto do app é "quantos quiser": não é um limite que a loja disse
  hint: max > 1 && max < MAX_OPTION_CHOICES ? `Separe por vírgula. O cliente escolhe até ${max}.` : "Separe por vírgula.",
  required: known === 0,
});

/** "R$ 23,00 é o preço de uma fatia?" ou "Qual é o preço de uma fatia?" */
function priceAsk(d: ItemDraft, f: Finding, value: number | undefined): ItemAsk {
  const n = plain(d.name);
  const one = /^(mini )?fatias?\b/.test(n) ? "de uma fatia" : /^(mini )?pedacos?\b/.test(n) ? "de um pedaço" : f.mode === "measure" ? `d${UNIT[f.unit ?? "kg"].price.startsWith("cada") ? `e ${UNIT[f.unit ?? "kg"].price}` : UNIT[f.unit ?? "kg"].price}` : f.mode === "from" ? "do mais barato" : "de um";
  return value != null
    ? { key: "price", label: `${money(value)} é o preço ${one}?`, kind: "money", hint: "Se não for, escreva o certo.", value, required: true }
    : { key: "price", label: `Qual é o preço ${one}?`, kind: "money", required: true };
}

/** O veredito com o conserto e só as perguntas que faltam. Conserto que não muda nada = está certo */
export function verdictOf(d: ItemDraft, f: Finding): ItemVerdict {
  const fix: ItemFix = { mode: f.mode };
  const asks: ItemAsk[] = [];
  const flavors = f.flavors && f.flavors.items.length <= MAX_OPTION_CHOICES ? f.flavors : undefined;
  const priced = Boolean(flavors?.items.length) && flavors!.items.every((i) => i.price != null);
  const changed = f.mode !== d.mode;
  const unitChanged = f.mode === "measure" && (f.unit ?? d.unit ?? "kg") !== d.unit;
  // um preço por sabor, por quantidade ou por material é trabalho da loja: trocar de jeito apagaria
  // menos no combo com uma quantidade só ("2 açaís"): o preço dela vira o do item
  const combo = Boolean(f.build && f.price) && d.packs.length === 1 && !d.flavors;
  if ((changed || unitChanged) && !combo && (d.flavors || d.packs.length || (d.mode === "measure" && d.groups.length))) return OK;
  // "cento" só faz sentido em doce, salgado e lembrança: nos outros a loja precisa ter escrito a quantidade
  if (changed && f.mode === "qty" && !f.packs?.length && !["sweets", "food", "retail"].includes(d.trade)) return OK;
  if (f.mode === "measure") fix.unit = f.unit ?? d.unit ?? "kg";
  if (f.mode === "qty") {
    if (changed) {
      const list: NonNullable<Finding["packs"]> = [...(f.packs ?? [])];
      if (!list.length) list.push({ units: 100 });
      const optional = new Set<number>();
      // meio cento é o tamanho que mais sai: a loja só preenche se vender
      if (isGoods(d.trade) && list.some((p) => p.units === 100) && !list.some((p) => p.units === 50)) {
        list.push({ units: 50 });
        optional.add(50);
      }
      // sem quantidade nenhuma escrita, o cento também é só uma sugestão
      if (!f.packs?.length) optional.add(100);
      fix.packs = list.sort((a, b) => a.units - b.units).map((p) => ({ name: packName(p.units), units: p.units, ...(p.price && !p.confirm ? { price: p.price } : {}) }));
      for (const p of fix.packs) {
        if (p.price) continue;
        const value = list.find((x) => x.units === p.units)?.price;
        const name = p.units === 50 ? "meio cento" : p.units === 100 ? "um cento" : p.units === 12 ? "uma dúzia" : p.units === 6 ? "meia dúzia" : `${p.units} unidades`;
        asks.push({ key: packKey(p.units), label: `Qual é o preço de ${name}?`, kind: "money", ...(value ? { value, hint: "Se não for este, escreva o certo." } : optional.has(p.units) ? { hint: "Deixe em branco se você não vende assim." } : {}), required: !optional.has(p.units) });
      }
    }
  } else if (f.mode === "quote") {
    // preço simbólico não vira valor de referência
    if (f.price && !f.price.confirm) fix.price = f.price.cents;
  } else if (!priced) {
    const price = f.price?.cents;
    if (price && !f.price!.confirm && !d.flavors) fix.price = price;
    // com um preço por sabor não há "o preço": perguntar trocaria todos por um só
    else if (!d.flavors && (changed || f.price?.confirm || unitChanged)) asks.push(priceAsk(d, f, price));
  }
  if (flavors && !(f.mode === "quote")) {
    fix.flavors = { title: flavors.title, items: flavors.items, max: Math.max(1, flavors.max) };
    if (!flavors.items.length) asks.push(namesAsk(flavors.title, flavors.max, 0));
  }
  // preço novo por escolha e cada um montado mudam a conta juntos: um conserto por vez
  if (f.build && !priced && d.canBuild?.units.includes(f.build.units) && (f.mode === "fixed" || f.mode === "from")) fix.build = f.build;
  // nada muda para o cliente: não há o que avisar
  if (JSON.stringify(draftAfter(d, fix)) === JSON.stringify(d)) return OK;
  return withCare(d, { ok: false, reason: f.reason, fix, asks, confidence: f.confidence });
}

/** O que a loja precisa conferir antes de ligar o "monta cada um". Refeito a cada leitura: o preço de uma escolha muda sem mudar o código do item */
export function withCare(d: ItemDraft, v: ItemWrong): ItemWrong {
  const care = v.fix.build && d.canBuild?.care?.[v.fix.build.units];
  const { reason, fix, asks, confidence } = v;
  return { ok: false, reason, fix, asks, confidence, ...(care ? { care } : {}) };
}
