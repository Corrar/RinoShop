/* Código de entrega: tipos e frases que as telas e o servidor usam (sem nada de servidor aqui) */

/** Quantos números tem o código */
export const CODE_LENGTH = 6;

export const ASK_REASONS = ["NO_CODE", "LEFT_WITH"] as const;
/** Por que o entregador pede para a loja confirmar */
export type AskReason = (typeof ASK_REASONS)[number];
export const LEFT_WITH_MAX = 60;

/** O que o entregador sabe: quantas tentativas tem e se já pediu ajuda à loja. O código, nunca */
export type DeliveryHandoff = { triesLeft: number; asked: AskReason | null };
export type BoardHandoff = { /** ninguém confirmou ainda */ waiting: boolean; asked: AskReason | null; leftWith: string | null; via: "CODE" | "STORE" | null; by: string | null };

export const wrongCodeText = (triesLeft: number) =>
  triesLeft > 0 ? `Código errado. Confira com o cliente: ${triesLeft === 1 ? "resta 1 tentativa" : `restam ${triesLeft} tentativas`}.` : LOCKED_TEXT;
export const LOCKED_TEXT = "Acabaram as tentativas. Peça para a loja confirmar a entrega.";

/** Para a loja: o que o entregador contou */
export function askText(courier: string, asked: AskReason, leftWith: string | null): string {
  return asked === "LEFT_WITH" ? `${courier} deixou o pedido com ${leftWith || "outra pessoa"}.` : `${courier} está com o cliente e não conseguiu usar o código.`;
}

/** Depois de entregue, no pedido da loja */
export const confirmedText = (h: Pick<BoardHandoff, "via" | "by">) =>
  h.via === "CODE" ? "Entrega confirmada com o código do cliente." : h.via === "STORE" ? `Entrega confirmada pela loja${h.by ? ` (${h.by})` : ""}, sem o código.` : null;
