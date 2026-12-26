import { toast } from "@/components/ui/toast";

/**
 * O que a resposta de /api/painel/pedidos quer dizer. Sem sessão (401) ou sem acesso (404: saiu da
 * equipe, ou a loja foi apagada), tentar de novo não resolve; o resto passa sozinho.
 */
export type PollOutcome = "ok" | "signed-out" | "no-access" | "retry";

export const pollOutcome = (status: number): PollOutcome =>
  status >= 200 && status < 300 ? "ok" : status === 401 ? "signed-out" : status === 404 ? "no-access" : "retry";

/** A sessão acabou com o painel aberto: avisa e oferece entrar, sem trocar a tela de quem pode estar digitando */
export const toastSignedOut = (what: string, back: string) =>
  toast(`Sua sessão expirou. Entre de novo para ${what}.`, "error", { href: `/entrar?next=${encodeURIComponent(back)}`, label: "Entrar" });

/**
 * Refaz a página só se o servidor respondeu agora: sem internet, o Next troca o refresh que falhou por uma
 * navegação, e a pessoa cairia na tela de "sem conexão". Devolve se atualizou.
 */
export async function refreshWhenReachable(refresh: () => void): Promise<boolean> {
  try {
    const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout?.(10_000) });
    // uma rede com página de entrada também responde 200, mas não isto
    if (!r.ok || ((await r.json()) as { ok?: boolean })?.ok !== true) return false;
  } catch {
    return false;
  }
  refresh();
  return true;
}
