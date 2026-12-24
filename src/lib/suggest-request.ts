import type { Suggestions } from "./search";

/**
 * Chave do cache e URL do autocompletar. A cidade entra nas duas: trocar de cidade só grava
 * o cookie e atualiza a página, sem remontar a caixa de busca, e o navegador guarda a
 * resposta por alguns segundos. Sem a cidade, "pizza" mostraria as lojas da cidade antiga.
 * O servidor continua lendo a cidade do cookie; o parâmetro só separa os caches.
 */
export function suggestRequest(q: string, citySlug: string) {
  return {
    key: `${citySlug}:${q.trim().toLowerCase()}`,
    url: `/api/search/suggest?q=${encodeURIComponent(q)}&cidade=${encodeURIComponent(citySlug)}`,
  };
}

/**
 * Sugestões de uma resposta boa. Recusada (limite por minuto) ou com erro vem com listas vazias:
 * null, para a caixa não guardar "não achei nada" para esse termo.
 */
export async function readSuggestions(res: Response): Promise<Suggestions | null> {
  return res.ok ? ((await res.json()) as Suggestions) : null;
}
