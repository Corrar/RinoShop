import { plain } from "@/lib/item-check/suggest";
import { STORE_BUSY } from "@/lib/store-busy";
import type { Deed, DeedReply } from "./types";

/* ==========================================================================
   "Desfaz", escrito na conversa: volta a última ordem feita nesta visita, com
   as mesmas ordens contrárias do botão Desfazer. Fica só na tela. Puro.
   ========================================================================== */

export const NO_UNDO = "Não tem nada para desfazer aqui. Escreva como você quer que fique.";
export const MORE_UNDO = "Desfiz só a última. Escreva desfaz de novo para voltar a de antes.";

const START = "(?:(?:opa|ops|nao|errei|ai|por favor|eu|quero|queria|pode|agora|entao|me enganei) )*";
const BACK = "(?:desfaz|desfazer|desfaca|volta(?:r)?(?: tudo)? (?:como|ao que) (?:estava|era)|deixa(?:r)?(?: tudo)? como (?:estava|era))";
const END = "(?: (?:isso|isto|tudo|ess[ae]|est[ae]|[ao]|que|voce|fez|ultima|ultimo|mudanca|mudancas|alteracao|ordem|por favor|agora|ai))*";
const UNDO = new RegExp(`^${START}${BACK}${END}$`);
const words = (said: string) => plain(said).replace(/[^a-z0-9?]+/g, " ").replace(/ ?\?/g, "?").trim();

/** Só o pedido de desfazer, sem dizer outra coisa: "desfaz a consulta" fala de um item, e "tem como desfazer?" é dúvida */
export const isUndo = (said: string) => UNDO.test(words(said).replace(/^voce /, "").replace(/^(pode .+)\?$/, "$1"));
export const undoesAll = (said: string) => /\btudo\b/.test(words(said));

/** Esta ordem sai da pilha? Com a loja ocupada nada voltou: "desfaz" de novo tenta a mesma, e não a de antes dela */
export const undoSpent = (reply: Pick<DeedReply, "done" | "problems">): boolean => reply.done !== null || !reply.problems.includes(STORE_BUSY);

/** O botão Desfazer já voltou esta: sai da pilha (a mais nova primeiro) */
export function dropUndo(stack: readonly Deed[][], undo: readonly Deed[]): Deed[][] {
  const same = JSON.stringify(undo);
  const at = stack.findLastIndex((u) => JSON.stringify(u) === same);
  return stack.filter((_, i) => i !== at);
}
