import type { PiecePhoto } from "@/lib/piece-photos";

/** O que a tela "Novas peças" manda para o servidor, e o que volta. */
export const MAX_PIECES = 30;

export type PieceInput = {
  /** chave criada no aparelho: a mesma peça nunca entra duas vezes */
  key: string;
  name: string;
  imageUrl: string;
  /** as outras fotos; `c` = id de uma das cores da peça */
  photos?: PiecePhoto[];
  section: string;
  price: number;
  promo: number | null;
  sizes: { id: string; name: string }[];
  colors: { id: string; name: string }[];
  variants: { s: string; c: string; q: number }[];
  /** peça de tamanho único e sem cor */
  stock: number | null;
};
export type PublishResult = {
  /** chaves das peças que estão na loja (também as que já estavam) */
  saved: string[];
  /** o que impediu alguma peça, em texto para a tela */
  message?: string;
  /** já estava na loja (a resposta do primeiro envio se perdeu) com outros tamanhos ou quantidades: eles não mudam por aqui */
  check?: string;
  /** peças com problema nelas mesmas */
  refused?: { key: string; message: string }[];
};
