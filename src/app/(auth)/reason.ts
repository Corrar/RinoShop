import type { Provider } from "@/lib/oauth";
import { withProvider } from "@/lib/password-off";

/** Por que a pessoa chegou em entrar/cadastrar: muda o texto da tela e segue junto nos links entre elas */
export type AuthReason = "favorito" | "pedido";

export const authReason = (raw: unknown): AuthReason | null => (raw === "favorito" || raw === "pedido" ? raw : null);

/** "?next=…&motivo=…" para trocar de tela sem perder o destino nem o motivo ("" = nada a levar) */
export function authQuery({ next, reason }: { next?: string; reason: AuthReason | null }, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...(next ? { next } : {}), ...(reason ? { motivo: reason } : {}), ...extra });
  return params.size ? `?${params}` : "";
}

/** O motivo pelo destino: na volta do Google ou da Apple só resta o destino, guardado na tentativa */
const reasonOf = (next: string): AuthReason | null =>
  /[?&]favoritar=/.test(next) ? "favorito" : /^\/pedido\/[^/?#]+\/guardar(\?|$)/.test(next) ? "pedido" : null;

/** Tela de entrar depois de um login com Google ou Apple que não deu certo: o destino e o motivo continuam */
export const loginErrorHref = (code: string, next: string | null): string => `/entrar${authQuery({ next: next ?? undefined, reason: next ? reasonOf(next) : null }, { erro: code })}`;

/**
 * Senha errada. Quem entrou com Google ou Apple pode ter ficado sem senha (social-login.ts), e o caminho vai
 * no texto de todo mundo: só nessas contas, revelaria quem tem conta.
 */
export function wrongPasswordText(providers: readonly Provider[]): string {
  const base = "E-mail ou senha incorretos.";
  if (!providers.length) return base;
  const by = providers.length > 1 ? "Google ou Apple" : withProvider[providers[0]];
  return `${base} Se você já entrou com ${by}, use o mesmo botão ou crie uma senha em “Esqueci minha senha”.`;
}
