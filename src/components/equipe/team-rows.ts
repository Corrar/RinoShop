import { filterPieces, soldNow, type PieceRow } from "@/components/painel/pieces/list";

/* As peças na página da equipe. Regras puras, sem React */

/** Fora de venda por escolha da loja: ainda tem unidade, ou não conta quantas tem */
export const pausedPiece = (p: Pick<PieceRow, "available" | "stock">) => soldNow(p) && p.stock !== 0;

/** À venda e as pausadas, na ordem da loja. Vendida só aparece quando a pessoa procura: ao cliente que pergunta, dá para responder */
export const teamPieces = (list: readonly PieceRow[], q: string): PieceRow[] =>
  q.trim() ? filterPieces(list, "venda", q) : list.filter((p) => !soldNow(p) || pausedPiece(p));

/** `sell` conta unidade; `switch` só liga e desliga, como nas outras lojas; `sold` repor é com o dono */
export const teamAction = (p: PieceRow): "sell" | "switch" | "sold" =>
  soldNow(p) ? (pausedPiece(p) ? "switch" : "sold") : p.kind === "grid" || p.kind === "single" ? "sell" : "switch";
