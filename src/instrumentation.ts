import type { Instrumentation } from "next";
import { authSecretProblem } from "@/lib/session";

/** Roda uma vez quando o servidor sobe: sem AUTH_SECRET válido o deploy falha na hora, em vez de logins quebrarem depois. */
export function register() {
  const problem = authSecretProblem();
  if (problem) throw new Error(`[config] ${problem}`);
}

/** Erro em página, API, server action ou proxy: registra (log em JSON + /admin/erros) */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { recordError } = await import("@/lib/monitoring");
    const e = err instanceof Error ? err : null;
    await recordError({
      source: "SERVER",
      message: e ? `${e.name}: ${e.message}` : String(err),
      digest: typeof err === "object" && err && "digest" in err ? String((err as { digest?: unknown }).digest) : null,
      path: request.path,
      routePath: context.routePath,
      routeType: `${request.method} ${context.routeType}`,
      stack: e?.stack,
    });
  } catch {
    /* monitoramento nunca derruba a resposta */
  }
};
