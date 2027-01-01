/** Letras de uma página: códigos do HTML ("&ccedil;") e a codificação dos bytes. */

/** os nomes dos acentos, na ordem da tabela Latin-1 a partir do "à" (as maiúsculas ficam 32 posições antes) */
const LATIN = "agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(" ");
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "", ordf: "ª", ordm: "º", deg: "°", middot: "·", bull: "•", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  frac12: "½", frac14: "¼", frac34: "¾", sup2: "²", sup3: "³", times: "×", laquo: "«", raquo: "»", euro: "€", reg: "®", trade: "™", copy: "©",
};
LATIN.forEach((name, i) => {
  NAMED[name] = String.fromCharCode(0xe0 + i);
  if (name !== "divide") NAMED[name[0].toUpperCase() + name.slice(1)] = String.fromCharCode(0xc0 + i);
});

export const decodeText = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z]{2,8}\d{0,2}));?/g, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 31 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : " ";
  });

/** Numa linha só, sem espaço sobrando */
export const oneLine = (s: string) => decodeText(s).replace(/\s+/g, " ").trim();

/** Os bytes em letras: vale o que o servidor diz, depois o que a página diz. Site antigo ainda usa Latin-1 */
export function pageText(bytes: Uint8Array, type: string): string {
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const charset = /charset=["']?([\w-]{1,40})/i.exec(type)?.[1] ?? /<meta[^>]{0,200}charset=["']?([\w-]{1,40})/i.exec(start)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
