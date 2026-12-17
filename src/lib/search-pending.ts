/**
 * Busca nova a caminho: a página de resultados escurece a lista antiga e mostra
 * "Buscando…" até o resultado chegar (antes, o "Não achamos nada" da busca anterior
 * ficava na tela 1–3 s e parecia a resposta da busca nova).
 */
export const SEARCH_START = "vitraa:search-start";

/** termo da busca para onde o endereço leva, ou null se não for uma busca diferente da atual */
export function pendingSearchTerm(to: string, here: string): string | null {
  let a: URL, b: URL;
  try {
    a = new URL(to, "https://x");
    b = new URL(here, "https://x");
  } catch {
    return null;
  }
  if (a.pathname !== "/buscar") return null;
  const norm = (u: URL) => {
    const s = new URLSearchParams(u.search);
    s.sort();
    return s.toString();
  };
  if (b.pathname === "/buscar" && norm(a) === norm(b)) return null;
  return a.searchParams.get("q") ?? "";
}

/** avisa a página de resultados; devolve se é mesmo uma busca nova (algo vai carregar) */
export function announceSearch(to: string): boolean {
  const term = pendingSearchTerm(to, window.location.pathname + window.location.search);
  if (term === null) return false;
  window.dispatchEvent(new CustomEvent(SEARCH_START, { detail: term }));
  return true;
}

export type PendingState = { key: string; pending: { term: string; from: string } | null };

/**
 * Endereço mudou (resultado chegou, Voltar, outra busca): o aviso some de vez.
 * Antes ele só ficava escondido e voltava ao apertar Voltar para a busca anterior.
 */
export function settlePending(s: PendingState, key: string): PendingState {
  return s.key === key ? s : { key, pending: null };
}
