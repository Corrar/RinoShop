/** Textos que a loja escreve em linhas (descrição da loja, do produto e do serviço). Sem zod: vai para o navegador. */

/** descrição do produto ou serviço (cabe a lista do que está incluso) */
export const PRODUCT_DESCRIPTION_MAX = 1000;

/** guarda as quebras de linha, sem espaço sobrando nem mais de uma linha em branco seguida */
export const cleanMultiline = (v: string) =>
  v
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** O mesmo texto em uma linha só (cartão do produto, busca, prévia do link): "Lavagem · Aspiração · Cera" */
export function oneLine(v: string) {
  let out = "";
  for (const raw of v.split(/\r\n?|\n/)) {
    // o marcador da lista ("- ", "• ") não faz falta aqui
    const line = raw.trim().replace(/^[-–•*·]\s+/, "");
    if (!line) continue;
    out += !out ? line : /[:.!?,;]$/.test(out) ? ` ${line}` : ` · ${line}`;
  }
  return out;
}
