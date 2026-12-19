/**
 * Quanto do aviso de carregamento mostrar, pelo tempo que a página nova está levando:
 * - "bar": só a barra fina no topo (navegação rápida nem chega a ver mais nada);
 * - "screen": a tela de carregamento com a marca, para quem esperaria olhando a página velha;
 * - "slow": a mesma tela avisando que está demorando, com "Tentar de novo".
 */
export type LoadingStage = "bar" | "screen" | "slow";

export const LOADING_SCREEN_AFTER_MS = 900;
/** o esqueleto da página nova (loading.tsx) já mostra que está carregando: a tela espera mais */
export const LOADING_SCREEN_OVER_SKELETON_MS = 2_000;
export const LOADING_SLOW_AFTER_MS = 10_000;

export function loadingStage(elapsedMs: number, opts: { skeleton?: boolean } = {}): LoadingStage {
  const screenAt = opts.skeleton ? LOADING_SCREEN_OVER_SKELETON_MS : LOADING_SCREEN_AFTER_MS;
  if (!Number.isFinite(elapsedMs) || elapsedMs < screenAt) return "bar";
  return elapsedMs < LOADING_SLOW_AFTER_MS ? "screen" : "slow";
}
