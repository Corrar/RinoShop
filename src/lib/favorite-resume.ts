import { safeNext } from "@/app/(auth)/safe-next";

/* Coração tocado sem conta: a pessoa entra e volta para a mesma lista, com a loja salva */

/** parâmetro do endereço de volta: a loja que falta salvar */
export const RESUME = "favoritar";
const MARK = "vitraa_favoritar";

type Address = { pathname: string; search: string; hash: string };

/** Tela de entrar que devolve a pessoa a esta mesma lista, com a busca e os filtros */
export function favoriteLogin(here: Address, storeId: string): string {
  const q = new URLSearchParams(here.search);
  q.set(RESUME, storeId);
  // endereço comprido demais a tela de entrar recusa: aí vai sem a busca, mas com a loja
  const next = safeNext(`${here.pathname}?${q}`) ?? `${here.pathname}?${RESUME}=${storeId}`;
  return `/entrar?${new URLSearchParams({ next, motivo: "favorito" })}`;
}

/** O endereço sem o pedido de salvar (null = não havia pedido) */
export function cleanAddress(here: Address): string | null {
  const q = new URLSearchParams(here.search);
  if (!q.has(RESUME)) return null;
  q.delete(RESUME);
  return here.pathname + (q.size ? `?${q}` : "") + here.hash;
}

/** Guarda o toque nesta aba: sem isso, um link com ?favoritar= mandado por outra pessoa salvaria a loja */
export function markFavorite(storeId: string, source?: string) {
  try {
    sessionStorage.setItem(MARK, JSON.stringify({ storeId, source }));
  } catch {
    /* navegador sem armazenamento: depois de entrar, a pessoa toca no coração de novo */
  }
}

/** O toque guardado desta loja, que vale uma vez só (null = não foi nesta aba) */
export function takeFavorite(storeId: string): { source?: string } | null {
  try {
    const mark = JSON.parse(sessionStorage.getItem(MARK) ?? "null") as { storeId: string; source?: string } | null;
    if (mark?.storeId !== storeId) return null;
    sessionStorage.removeItem(MARK);
    return { source: mark.source };
  } catch {
    return null;
  }
}
