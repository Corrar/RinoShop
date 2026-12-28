/* "Não consegui entregar": tipos e frases que as telas e o servidor usam (sem nada de servidor aqui) */

export const FAIL_REASONS = ["NO_ANSWER", "ADDRESS", "REFUSED", "OTHER"] as const;
export type FailReason = (typeof FAIL_REASONS)[number];
/** Resposta da loja. BACK = o pedido já está de volta com ela */
export const FAIL_ANSWERS = ["RETRY", "RETURN", "BACK"] as const;
export type FailAnswer = (typeof FAIL_ANSWERS)[number];
export const FAIL_NOTE_MAX = 140;

/** Para quem entrega escolher */
export const FAIL_LABEL: Record<FailReason, string> = {
  NO_ANSWER: "O cliente não atende",
  ADDRESS: "Não achei o endereço",
  REFUSED: "O cliente não quis receber",
  OTHER: "Outro motivo",
};

/** WAITING = a loja ainda não respondeu */
export type FailState = "WAITING" | FailAnswer;
/** Quem entrega. BACK não chega aqui: o pedido já saiu da lista dele */
export type DeliveryFailView = { reason: FailReason; /** o que ele mesmo escreveu, para corrigir sem perder */ note: string | null; state: "WAITING" | "RETRY" | "RETURN" };
/** Quadro da loja */
export type BoardFail = { reason: FailReason; note: string | null; state: FailState; tries: number };
/** Cliente: o motivo só quando ele pode ajudar. Tentar de novo volta a ser uma entrega comum, e não aparece */
export type CustomerFail = { state: "WAITING" | "RETURN" | "BACK"; reason: "NO_ANSWER" | "ADDRESS" | null };

/** Para a loja, no aviso e no quadro */
export function failText(courier: string, f: Pick<BoardFail, "reason" | "note" | "tries">): string {
  const what: Record<FailReason, string> = {
    NO_ANSWER: "não conseguiu entregar: o cliente não atende",
    ADDRESS: "não conseguiu entregar: não achou o endereço",
    REFUSED: "não conseguiu entregar: o cliente não quis receber",
    OTHER: "não conseguiu entregar",
  };
  return `${courier} ${what[f.reason]}${f.tries > 1 ? ` (${f.tries}ª vez)` : ""}.${f.note ? ` “${f.note}”` : ""}`;
}
