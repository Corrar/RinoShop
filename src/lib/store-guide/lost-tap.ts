import { moneyIn } from "./said";
import type { GuideTalk, GuideTurn } from "./types";

/* ==========================================================================
   As perguntas de um toque sobre o valor sem lugar, e a leitura do toque.
   Quem monta a pergunta é lost-ask.ts; aqui fica o texto dela, num lugar só.
   ========================================================================== */

export const OUT = "Deixar fora";
export const SAME = "Deixar como está";
export const NOBODY = "Nenhum deles";
export const entersAsk = (name: string, price: string) => `${name} por ${price} entra na lista?`;
export const costsAsk = (name: string, prices: readonly string[]) => `${name}: o preço é ${prices.join(" ou ")}?`;
export const whoseAsk = (price: string) => `${price} é de qual item?`;

const PRICE = String.raw`R\$\s?[\d.]+,\d{2}`;
const ENTERS = new RegExp(`^(.+) por (${PRICE}) entra na lista\\?$`);
const COSTS = new RegExp(`^(.+): o preço é ${PRICE}(?: ou ${PRICE})*\\?$`);
const WHOSE = new RegExp(`^(${PRICE}) é de qual item\\?$`);
export const isLostQuestion = (q: string): boolean => [ENTERS, COSTS, WHOSE].some((re) => re.test(q));

/** O toque como pedido de mudança; null = ela deixou como estava; undefined = a pergunta não é daqui */
export function readTap({ question, answer }: GuideTurn): { text: string; sure: "new" | "change" } | null | undefined {
  const enters = ENTERS.exec(question);
  if (enters) return answer.startsWith("Sim") ? { text: `coloca ${enters[1]} por ${enters[2]}`, sure: "new" } : null;
  const costs = COSTS.exec(question);
  if (costs) return moneyIn(answer).length === 1 ? { text: `${costs[1]} agora = ${answer}`, sure: "change" } : null;
  const whose = WHOSE.exec(question);
  if (whose) return answer && answer !== NOBODY ? { text: `${answer} agora = ${whose[1]}`, sure: "change" } : null;
  return undefined;
}
/** A última coisa que ela fez foi tocar numa destas perguntas */
export const isLostTap = ({ turns, before }: GuideTalk): boolean => {
  const last = turns.at(-1);
  return Boolean(before && last?.answer.trim() && isLostQuestion(last.question));
};
