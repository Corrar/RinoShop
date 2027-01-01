import { PRICES_PER_READ, TEXT_PER_READ } from "./limits";

/** Texto de página ou colado (cardápio digital, site, lista de WhatsApp), dividido em partes que cabem numa leitura. */

/** linha sem fim (texto colado sem quebras) é cortada num espaço */
const MAX_LINE = 2_000;
/** "18,00", "1.250,00", "R$ 18" ou "18.00" */
const PRICE = /R\$ {0,3}\d|(?<![\d.,])\d{1,3}(?:\.\d{3}){0,3},\d{2}(?!\d)|(?<![\d.,])\d{1,5}\.\d{2}(?![\d.,])/;
export const hasPrice = (line: string) => PRICE.test(line);

function wrap(line: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (line.length - at > MAX_LINE) {
    const space = line.lastIndexOf(" ", at + MAX_LINE);
    const to = space > at + MAX_LINE / 2 ? space : at + MAX_LINE;
    out.push(line.slice(at, to));
    at = to;
  }
  return [...out, line.slice(at)];
}

/** As partes, só cortando entre linhas; juntar as primeiras e dividir de novo dá as mesmas */
export function splitText(text: string): string[] {
  const parts: string[] = [];
  let [lines, size, prices]: [string[], number, number] = [[], 0, 0];
  const close = () => {
    if (lines.length) parts.push(lines.join("\n"));
    [lines, size, prices] = [[], 0, 0];
  };
  for (const line of text.split(/\r\n|\r|\n/).flatMap(wrap)) {
    if (!line.trim()) continue;
    const price = hasPrice(line) ? 1 : 0;
    if (size + line.length > TEXT_PER_READ || prices + price > PRICES_PER_READ) close();
    lines.push(line);
    size += line.length + 1;
    prices += price;
  }
  close();
  return parts;
}

/** O título da seção que a parte continua ("" = nenhum): a linha "# Lanches" do site, ou "LANCHES" e "Lanches:" no texto colado */
export function sectionBefore(parts: readonly string[], i: number): string {
  for (let p = i - 1; p >= 0; p--) {
    const title = parts[p].split("\n").findLast((l) => !hasPrice(l) && l.length <= 80 && (l.startsWith("# ") || /:\s*$/.test(l) || (/\p{Lu}{3}/u.test(l) && l === l.toUpperCase())));
    if (title) return title;
  }
  return "";
}

/** A marca que liga a foto da página ao item */
export const photoMark = (n: number) => `[foto ${n}]`;
export const hasPhotoMarks = (text: string) => /\[foto \d{1,3}\]/.test(text);
