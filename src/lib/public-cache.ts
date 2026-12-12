import "server-only";
import { revalidatePath as nextRevalidatePath } from "next/cache";

/*
 * Cache curto, em memória, dos dados públicos que são iguais para todo visitante
 * (categorias com contagem, cards das lojas). Cada página pública consultava isso a cada
 * acesso; agora o servidor reaproveita por alguns segundos. Qualquer alteração que chama
 * `revalidatePath` (painel, admin) limpa tudo na hora, então quem edita vê o resultado.
 * Em várias instâncias (Vercel), as outras ficam no máximo TTL segundos atrasadas.
 */
const TTL_MS = 20_000;
type Entry = { at: number; value: Promise<unknown> };
// no globalThis: páginas e ações do servidor enxergam o mesmo cache mesmo que o módulo carregue duas vezes
const g = globalThis as unknown as { __publicCache?: Map<string, Entry> };
const store = (g.__publicCache ??= new Map<string, Entry>());

export function memo<T>(key: string, fn: () => Promise<T>, ttlMs = TTL_MS): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = fn();
  store.set(key, { at: Date.now(), value });
  // erro não fica guardado
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  return value;
}

// outros caches (ex.: índice da busca) se inscrevem para serem limpos junto
const gl = globalThis as unknown as { __publicCacheListeners?: Set<() => void> };
const listeners = (gl.__publicCacheListeners ??= new Set());
export function onPublicCacheClear(fn: () => void) {
  listeners.add(fn);
}

export function clearPublicCache() {
  store.clear();
  for (const fn of listeners) fn();
}

/** Igual ao do Next, e também limpa o cache em memória dos dados públicos */
export function revalidatePath(...args: Parameters<typeof nextRevalidatePath>) {
  clearPublicCache();
  return nextRevalidatePath(...args);
}
