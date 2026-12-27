/**
 * O que a impressora conta sobre ela mesma. Vale só para avisar: silêncio, ruído e número que não está no manual
 * são "não sei" (null), e "não sei" sempre imprime. Muita impressora barata não responde nada.
 */
export type Problem = "paper" | "cover" | "jam" | "pause";
export type Status = { problem: Problem | null; low: boolean };

/** Perguntas sem letra visível: em quem não conhece o comando, nada sai no papel */
export const askEscpos = (n: 1 | 2 | 4) => Uint8Array.of(0x10, 0x04, n);
export const ASK_TSPL = Uint8Array.of(0x1b, 0x21, 0x3f);

/** toda resposta certa ao DLE EOT tem este desenho de bits */
const valid = (b: number | null): b is number => b !== null && (b & 0x93) === 0x12;
const both = (b: number, bits: number) => (b & bits) === bits;

/** DLE EOT: `general` (1), `cause` (2: tampa e fim do papel) e `paper` (4: sensores do rolo) */
export function readEscpos(general: number | null, cause: number | null, paper: number | null): Status | null {
  if (!valid(general)) return null;
  const c = valid(cause) ? cause : 0x12;
  const p = valid(paper) ? paper : 0x12;
  return { problem: c & 0x04 ? "cover" : both(p, 0x60) || c & 0x20 ? "paper" : null, low: both(p, 0x0c) };
}

/** <ESC>!? da TSC. O bit 8 é falta de fita, que a etiqueta térmica não usa */
export function readTspl(b: number | null): Status | null {
  if (b === null || !(b < 0x06 || (b > 0x07 && b < 0x0e) || b === 0x10 || b === 0x20)) return null;
  return { problem: b & 0x01 ? "cover" : b & 0x04 ? "paper" : b & 0x02 ? "jam" : b & 0x10 ? "pause" : null, low: false };
}

export const PROBLEM_TEXT: Record<Problem, string> = {
  paper: "Acabou o papel da impressora. Coloque mais papel.",
  cover: "A tampa da impressora está aberta. Feche para continuar.",
  jam: "O papel enroscou na impressora. Abra e solte o papel.",
  pause: "A impressora está em pausa. Aperte o botão dela.",
};
