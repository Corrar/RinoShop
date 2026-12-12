/**
 * Manda para /api/erro um erro que derrubou uma tela no navegador.
 * Erro com `digest` veio do servidor e já foi registrado lá: não repete.
 */
export function reportClientError(error: unknown) {
  if (typeof window === "undefined") return;
  if (error && typeof error === "object" && "digest" in error && (error as { digest?: unknown }).digest) return;
  const e = error instanceof Error ? error : null;
  const body = JSON.stringify({
    message: (e ? `${e.name}: ${e.message}` : String(error)).slice(0, 1000),
    path: window.location.pathname.slice(0, 500),
    stack: e?.stack?.slice(0, 4000),
  });
  try {
    const sent = navigator.sendBeacon?.("/api/erro", new Blob([body], { type: "application/json" }));
    if (!sent) void fetch("/api/erro", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  } catch {
    /* sem rede: paciência */
  }
}
