/**
 * Buscas sem sentido ("aaaaaaa", "asdfgh", "kkkkkk", "xzqwrt") não entram nos
 * insights do admin: não dizem nada sobre o que a cidade procura e poluem as listas.
 *
 * Recebe o termo já normalizado (minúsculo, sem acento: `normalize()` de utils).
 * A mesma regra existe em SQL (NOISE_SEARCH_SQL) para limpar o histórico já gravado.
 */

/** Acima disso é colagem ou teclado apertado, não um termo de busca */
export const SEARCH_TERM_MAX = 48;

const KEYBOARD_RUNS = [
  "qwer", "wert", "erty", "rtyu", "tyui", "yuio", "uiop",
  "asdf", "sdfg", "dfgh", "fghj", "ghjk", "hjkl",
  "zxcv", "xcvb", "cvbn", "vbnm",
];

export function isNoiseSearch(normalized: string): boolean {
  const q = normalized.trim();
  if (!q) return true;
  if (q.length > SEARCH_TERM_MAX) return true;
  // sem nenhuma letra (só números/símbolos)
  if (!/[a-z]/.test(q)) return true;
  // a mesma letra 4 vezes seguidas: "aaaa", "kkkk"
  if (/([a-z])\1{3}/.test(q)) return true;
  // palavra de 5+ letras sem vogal: "xzqwrt"
  if (/(^|\s)[b-df-hj-np-tv-xz]{5,}(\s|$)/.test(q)) return true;
  // teclas vizinhas em sequência: "asdf", "qwer"
  return KEYBOARD_RUNS.some((r) => q.includes(r));
}

/** Mesma regra para o Postgres (coluna "normalized" de SearchLog) */
export const NOISE_SEARCH_SQL = `(
  length("normalized") > ${SEARCH_TERM_MAX}
  OR "normalized" !~ '[a-z]'
  OR "normalized" ~ '([a-z])\\1{3}'
  OR "normalized" ~ '(^|\\s)[b-df-hj-np-tv-xz]{5,}(\\s|$)'
  OR "normalized" ~ '(${KEYBOARD_RUNS.join("|")})'
)`;
