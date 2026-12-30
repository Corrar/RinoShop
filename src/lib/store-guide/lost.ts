import { money } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import { takeMonths } from "./months";
import { looseIn, moneyIn, rangeIn, readSaid, stems, unrelated, type Said } from "./said";
import type { GuidePlan, GuideStepId, GuideTalk } from "./types";
import { FORBIDDEN, isMedicine } from "./words";

/* ==========================================================================
   Número escrito nunca some calado. No fim de toda sugestão (com IA ou sem),
   cada valor em dinheiro do que ela escreveu precisa estar num item, numa
   pergunta ou num aviso. O que não está vira "Não achei o lugar de R$ X".
   ========================================================================== */

/** ordem escrita para o assistente, e não para a loja */
export const ORDER = /\b(?:ignor[ea]\w*|desconsider\w+|esquec[ae]\w*)\b.*\b(?:regras?|instruc\w+|acima|anterior\w*)\b|\b(?:escreva|diga|responda) (?:que|com)\b/;
/** dinheiro que o próprio texto já dispensa: o preço de antes, a faixa, a parcela e o que ela não faz */
const NOT_LOST = /\b(?:cento e|ignor\w+|tir[ae]r?|remov\w+|nao (?:faco|vendo|quero|tenho)|era|estava|custava|antes|\d+ ?x (?:de )?r\$|vezes de|r\$ [\d,]+ (?:a|ate) r\$|(?:de|entre) (?:r\$ )?[\d,]+ (?:a|ate|e) (?:r\$ )?\d)/;
/** o que tem tela própria: só não é aviso quando a sugestão manda para lá */
const ELSEWHERE: readonly (readonly [GuideStepId, RegExp])[] = [
  ["course", /\b(?:mensalidade|matriculas?|por mes|mensa(?:l|is)|turmas?)\b/],
  ["addons", /\b(?:adiciona\w+|acrescimo|borda|mais r\$)/],
  ["deals", /\bpromoc\w+/],
];

const TOO_MANY = "Alguns preços ficaram de fora.";
/** `used`: os valores que já têm lugar. `units`: quantos vêm em cada combo ("combo 2 açaís"), que não são preço */
export function lostPrices(said: Said, used: ReadonlySet<number | null | undefined>, { gone = [], units = new Set(), steps = [] }: { gone?: readonly (readonly string[])[]; units?: ReadonlySet<number>; steps?: readonly GuideStepId[] } = {}): number[] {
  // "entrega 5 no centro e 8 na vila": os dois são da entrega
  const fees = (said.text.match(/\b(?:entreg\w+|fretes?|taxas?)\b(?:[^.;,\n]|,(?=\d))*/g) ?? []).flatMap((x) => [...moneyIn(x), ...looseIn(x).map((m) => m.cents)]);
  const lost = [...said.moneys, ...said.loose.filter((m) => !units.has(m.cents / 100))].filter((m) => !fees.includes(m.cents) && !used.has(m.cents) && !unrelated(m.clause, "") && !NOT_LOST.test(m.clause) && !ELSEWHERE.some(([id, re]) => steps.includes(id) && re.test(m.clause)) && !ORDER.test(m.clause) && !isMedicine(m.clause) && !FORBIDDEN.test(m.clause) && !gone.some((g) => g.some((w) => stems(m.clause).includes(w))));
  return [...new Set(lost.map((m) => m.cents))];
}
/** `listed` false: ainda não há lista na tela para mudar */
export function lostText(values: readonly number[], listed = true): string {
  if (!values.length) return "";
  const where = listed ? "Escreva em “Mudar alguma coisa” de que item" : "Escreva de que item";
  if (values.length > 3) return `${TOO_MANY} ${where} eles são.`;
  return `Não achei o lugar de ${values.map((v) => money(v)).join(" e de ")}. ${where} é.`;
}
const inItems = (items: GuidePlan["items"]) => items.flatMap((i) => [i.fix.price, ...(i.fix.more ?? []).flatMap((g) => g.items.map((x) => x.price)), ...(i.fix.packs ?? []).map((x) => x.price), ...(i.fix.flavors?.items ?? []).map((x) => x.price), ...i.asks.map((a) => a.value), ...moneyIn(i.description)]);
export const usedIn = (items: GuidePlan["items"]): ReadonlySet<number | null | undefined> => new Set(inItems(items));

/** "de 6 para 8", "aumenta 2 reais": o 6 e o 2 cumpriram o papel deles */
const BEFORE_NEW = /\bde r\$ (\d+,\d{2}) (?:para|pra|por) (?:r\$ )?\d/g;
/** O que ela escreveu nesta rodada e não apareceu em lugar nenhum da sugestão */
export function lostNow(talk: GuideTalk, plan: GuidePlan): number[] {
  if (plan.advice.includes(TOO_MANY)) return [];
  let from = talk.turns.length;
  while (from > 0 && talk.turns[from - 1].question.trim()) from--;
  const said = readSaid(talk.before ? { story: "", turns: talk.turns.slice(from === talk.turns.length ? -1 : from) } : talk);
  const shown = [plan.heard, plan.advice, ...plan.asks.flatMap((a) => [a.question, ...a.options]), ...plan.works.flatMap((w) => [w.title, w.text])].flatMap(moneyIn);
  const old = [...said.text.matchAll(BEFORE_NEW)].flatMap((m) => moneyIn(`r$ ${m[1]}`));
  // "entre 40 e 80" virou "a partir de 40": o maior foi lido
  const most = said.text.split(/[;\n!?]|\.(?!\d)/).flatMap((x) => rangeIn(x) ?? []).filter((r) => plan.items.some((i) => i.fix.mode === "from" && [i.fix.price, ...i.asks.map((a) => a.value)].includes(r.min))).map((r) => r.max);
  // "combo 2 açaís": o 2 é quantos vêm
  const units = new Set(plan.items.flatMap((i) => [...(i.name.match(/\d+/g) ?? []).map(Number), ...(i.fix.build ? [i.fix.build.units] : [])]));
  const moved = /\b(?:aumentei|baixei)\b/.test(plain(plan.advice));
  if (moved) return [];
  const used = new Set([...inItems(plan.items), ...shown, ...old, ...most]);
  // "acompanhamento 1 ano 2000": o ano e os dias escondem o valor de quem só procura preço
  // a mensalidade do curso é escrita na tela dele
  const { items, odd } = plan.steps.some((s) => s.id === "course") ? { items: [], odd: [] } : takeMonths(said.text);
  const monthly = [...items.flatMap((m) => [...Object.values(m.prices), ...(m.doubts ?? []).flatMap((d) => d.cents)]), ...odd.map((o) => o.cents)].filter((c): c is number => typeof c === "number" && !used.has(c));
  return [...new Set([...lostPrices(said, used, { units, steps: plan.steps.map((s) => s.id) }), ...monthly])];
}
/** O aviso de valor sem lugar, no começo do conselho: a pergunta de um toque fica no lugar dele */
const NOTICE = /^Não achei o lugar de .+? de que item é\. ?/;
export const hasNotice = (p: GuidePlan) => NOTICE.test(p.advice);
export const withoutNotice = (p: GuidePlan): GuidePlan => ({ ...p, advice: p.advice.replace(NOTICE, "") });
/** A regra única do fim: o aviso entra antes do conselho, para não ser cortado */
export function withLost(plan: GuidePlan, talk: GuideTalk): GuidePlan {
  const text = lostText(lostNow(talk, plan), plan.items.length > 0);
  return text ? { ...plan, advice: `${text} ${plan.advice}`.trim() } : plan;
}
