import type { Build } from "@/lib/build";
import { plain } from "./suggest";
import type { ItemDraft } from "./types";

/* ==========================================================================
   As palavras do item que vem mais de um ("Combo 2 açaís"): o nome da unidade
   no plural, a frase do aviso e a conferência do que a IA disse.
   ========================================================================== */

const PLURALS: readonly (readonly [RegExp, string])[] = [
  [/(p|c)ão$/, "$1ães"],
  [/ão$/, "ões"],
  [/[eé]l$/, "éis"],
  [/[oó]l$/, "óis"],
  [/al$/, "ais"],
  [/m$/, "ns"],
  [/([rz])$/, "$1es"],
  // "marmitex" e o que já veio no plural ficam como estão
  [/([sx])$/, "$1"],
  [/$/, "s"],
];
/** "Açaí" → "açaís", "Pastel" → "pastéis"; "X-salada" guarda a letra grande */
export function manyOf(one: string): string {
  const s = /^x-/i.test(one) ? one : one.toLocaleLowerCase("pt-BR");
  const [re, to] = PLURALS.find(([r]) => r.test(s))!;
  return s.replace(re, to);
}
/** "uma" pizza, "um" açaí. O X-salada é um lanche */
export const oneMore = (one: string): "um" | "uma" => (!/^x-/i.test(one) && /(?:a|ção|dade)$/i.test(one) ? "uma" : "um");

/** "Vêm 2 açaís, mas o cliente monta só um." Em roupa e loja comum ninguém monta: escolhe */
export function buildReason({ units, name }: Build, trade: ItemDraft["trade"]): string {
  const what = name ? `${units} ${manyOf(name)}` : `${units} unidades`;
  return `Vêm ${what}, mas o cliente ${trade === "fashion" || trade === "retail" ? "escolhe uma vez só" : `monta só ${oneMore(name || "Unidade")}`}.`;
}

/* ------------------------------ o que está escrito ------------------------------ */

const NUMBER: Record<number, string> = { 2: "2|dois|duas", 3: "3|tres", 4: "4|quatro", 5: "5|cinco", 6: "6|seis" };
/** medida, gente e o que vai dentro: contar isto não é vir mais de um */
const INSIDE =
  "(?:m?l|lt|litros?|k?g|gr|gramas?|quilos?|[cm]?m|metros?|w|v|queijos?|sabor(?:es)?|carnes?|molhos?|recheios?|ingredientes?|adiciona(?:l|is)|acompanhamentos?|complementos?|coberturas?|frutas?|ovos?|opc(?:ao|oes)|cor(?:es)?|camadas?|andar(?:es)?|fatias?|pedacos?|bolas?|pessoas?|criancas?|adultos?|amigos?|pax|dias?|horas?|h|minutos?|min|vezes|x|parcelas?|anos?|mes(?:es)?|semanas?|reais|por cento)";
/** entre a quantidade e o nome só cabe isto: "2 copos de açaí", "3 mini pizzas" */
const BETWEEN = "(?:de|do|da|mini|super|delicios[oa]s?|grandes?|pequen[oa]s?|copos?|potes?|tigelas?|barcas?)";
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A IA diz que vêm 2 copos: só vale com "2 copos" escrito no item, e nunca com o que vai dentro ("4 queijos") */
export function saidBuild(text: string, units: unknown, name: unknown): Build | null {
  const count = typeof units === "number" ? NUMBER[units] : undefined;
  const own = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (!count || own.length < 2 || own.length > 30 || new RegExp(`^${INSIDE}$`).test(plain(own))) return null;
  // o nome vem no singular, e a loja pode ter escrito no plural
  const forms = [...new Set([plain(own), plain(manyOf(own))])].map(escaped).join("|");
  if (!new RegExp(String.raw`(?<![\d.,])\b(?:${count}) ?x? (?:${BETWEEN} ){0,3}(?:${forms})\b`).test(text)) return null;
  return { units: units as number, name: own.charAt(0).toLocaleUpperCase("pt-BR") + own.slice(1) };
}

const SET = /\b(?:combo|combinho|kit|casal|dupla|trio|leve|promoc(?:ao|oes)|oferta)\b/;
const SOME = new RegExp(String.raw`(?<![\d.,])\b(?:${Object.values(NUMBER).join("|")}) ?x? (?!${INSIDE}\b)[a-z]{3,}`);
/** "Combo família, com 2 delícias geladas": parece vir mais de um, mas o nome não é conhecido. "X-tudo + 2 refris" são coisas diferentes */
export const mayBuild = (d: ItemDraft, text: string): boolean => Boolean(d.canBuild && !d.canBuild.guess) && SET.test(plain(d.name)) && !d.name.includes("+") && SOME.test(text);
