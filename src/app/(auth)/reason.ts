/** Por que a pessoa chegou em entrar/cadastrar: muda o texto da tela e segue junto nos links entre elas */
export type AuthReason = "favorito" | "pedido";

export const authReason = (raw: unknown): AuthReason | null => (raw === "favorito" || raw === "pedido" ? raw : null);

/** "?next=…&motivo=…" para trocar de tela sem perder o destino nem o motivo ("" = nada a levar) */
export function authQuery({ next, reason }: { next?: string; reason: AuthReason | null }, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...(next ? { next } : {}), ...(reason ? { motivo: reason } : {}), ...extra });
  return params.size ? `?${params}` : "";
}
