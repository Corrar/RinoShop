// Decide se o deploy pode aplicar migrations no banco configurado.
// Só produção migra: preview da Vercel (VERCEL_ENV != production) e preview do
// Render (IS_PULL_REQUEST=true, inclusive Preview Environments) apontam para o
// mesmo DATABASE_URL quando não há banco separado, então não podem mexer nele.
// SKIP_MIGRATIONS=1 desliga em qualquer lugar.

/** @param {Record<string, string | undefined>} env @returns {{ ok: boolean, reason?: string }} */
export function migrationGuard(env) {
  if (env.SKIP_MIGRATIONS === "1" || env.SKIP_MIGRATIONS === "true") return { ok: false, reason: "SKIP_MIGRATIONS ligado" };
  if (env.VERCEL_ENV && env.VERCEL_ENV !== "production") return { ok: false, reason: `deploy de ${env.VERCEL_ENV} na Vercel` };
  if (env.IS_PULL_REQUEST === "true") return { ok: false, reason: "preview de pull request no Render" };
  return { ok: true };
}
