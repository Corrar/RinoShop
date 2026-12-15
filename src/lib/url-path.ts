/** Troca barras invertidas (cruas ou %5C) por "/", junta barras repetidas e tira a do fim.
 *  Devolve null quando o caminho não tem barra invertida (nada a fazer). */
export function normalizeBackslashes(pathname: string): string | null {
  if (!/%5c|\\/i.test(pathname)) return null;
  const out = pathname.replace(/%5c|\\/gi, "/").replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");
  return out || "/";
}
