/* ==========================================================================
   Revisão da loja: o que está atrapalhando o cliente de pedir, com o botão que
   resolve. rules.ts é pura (fatos → achados); server.ts busca os fatos.
   Desenho: docs/superpowers/specs/2026-12-29-assistente-robusto-design.md
   ========================================================================== */

/** stops: o cliente não consegue ou desiste de pedir; hurts: atrapalha; better: melhora */
export const REVIEW_WEIGHTS = ["stops", "hurts", "better"] as const;
export type ReviewWeight = (typeof REVIEW_WEIGHTS)[number];

/** O que dá para resolver com um toque, sem sair da tela. Só o que é claro e dá para desfazer */
export type ReviewAct = "off-request";

export type ReviewFinding = {
  /** único na lista; também serve de chave na tela ("sob-consulta", "sem-foto") */
  id: string;
  weight: ReviewWeight;
  /** o que está acontecendo, em uma frase curta ("12 itens sem foto") */
  title: string;
  /** o que o cliente vive por causa disso, em uma frase */
  why: string;
  /** texto do botão */
  label: string;
  /** tela que resolve; também existe quando há `act`, para quem quer ver antes */
  href: string;
  act?: ReviewAct;
  /** com `act`: o que dizer depois do toque */
  done?: string;
};

/** `checked`: quantos pontos foram olhados, para dizer "tudo certo" com número de verdade */
export type StoreReview = { findings: ReviewFinding[]; checked: number };
