import type { ReviewFinding } from "./types";

/** Textos da revisão que a tela monta (sem regra nem banco: vai para o navegador) */
export const reviewTitle = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"} para arrumar na loja`;
export const reviewClear = (checked: number) => (checked > 1 ? `Olhei ${checked} pontos da sua loja e está tudo certo.` : "Sua loja está em ordem.");

/** O ponto resolvido com um toque, e a linha em que estava */
export type DoneFinding = { finding: ReviewFinding; at: number };
export type ReviewRow = { kind: "finding" | "done"; finding: ReviewFinding };

/** A lista com a resposta do toque no lugar do ponto resolvido, para a tela não pular */
export function withDone(findings: readonly ReviewFinding[], done: DoneFinding | null): ReviewRow[] {
  const rows: ReviewRow[] = findings.filter((f) => f.id !== done?.finding.id).map((finding) => ({ kind: "finding", finding }));
  if (done) rows.splice(done.at, 0, { kind: "done", finding: done.finding });
  return rows;
}
