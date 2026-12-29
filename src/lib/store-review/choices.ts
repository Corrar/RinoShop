import { buildFits } from "@/lib/build";
import { parseOptionGroups } from "@/lib/cart";
import { comboEligible, parseComboItems, type SaleRow } from "@/lib/combo";
import { plain } from "@/lib/item-check/suggest";
import { cleanPriceType } from "@/lib/price-type";
import { normalize } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";

/* ==========================================================================
   As escolhas do cardápio que atrapalham: combo que o cliente monta uma vez só,
   a mesma escolha duas vezes e combo que só está escrito. Sem banco e sem IA.
   ========================================================================== */

export type OnceItem = { id: string; name: string; /** quantos vêm */ units: number };
export type RepeatedItem = { id: string; name: string; /** o nome que se repete */ group: string; times: number; /** o cliente é obrigado a escolher nos dois */ both: boolean };
export type WrittenCombo = { id: string; name: string; /** itens do cardápio citados */ items: string[] };
export type ChoicePoints = { once: OnceItem[]; repeated: RepeatedItem[]; written: WrittenCombo[] };

/* ------------------------------ escolha repetida ------------------------------ */

type Named = { name: string; min: number };
/** O nome que mais se repete nos grupos do item */
export function sameName(groups: readonly Named[]): Pick<RepeatedItem, "group" | "times" | "both"> | null {
  const seen = new Map<string, Named[]>();
  for (const g of groups) if (normalize(g.name)) seen.set(normalize(g.name), [...(seen.get(normalize(g.name)) ?? []), g]);
  const same = [...seen.values()].filter((l) => l.length > 1).map((l) => ({ group: l[0].name.trim(), times: l.length, both: l.filter((g) => g.min > 0).length > 1 }));
  return same.sort((a, b) => Number(b.both) - Number(a.both) || b.times - a.times)[0] ?? null;
}

/** O pior primeiro: quem obriga a escolher duas vezes */
export const repeatedChoices = (rows: readonly SaleRow[]): RepeatedItem[] =>
  rows
    .flatMap((p) => {
      const same = p.available ? sameName(parseOptionGroups(p.options)) : null;
      return same ? [{ id: p.id, name: p.name.trim(), ...same }] : [];
    })
    .sort((a, b) => Number(b.both) - Number(a.both));

/* ------------------------------ combo escrito ------------------------------ */

const COMBO = /\b(?:combos?|combinho|kits?|promo\w*|dupla|casal|trio|ofertas?)\b/;
/** "1x X-Burguer", "2 sucos": quantidade antes do nome */
const COUNT = /^(\d{1,2}|uma?|dois|duas|tres) ?x? +(?=[a-z])/;
const NUMBER: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3 };
const SHORT: Record<string, string> = { refri: "refrigerante", refris: "refrigerante", fritas: "frita", burger: "burguer" };
const LINK = new Set(["de", "da", "do", "com", "e"]);
/** depois do nome só pode sobrar o tamanho: "refri lata" é o "Refrigerante lata 350 ml" */
const SIZE = /^(?:\d+|ml|l|lt|litros?|g|kg|un|unidades?|pequen[oa]|medi[oa]|grande)$/;
const flat = (s: string) => plain(s).replace(/[^a-z0-9+,\n-]+/g, " ").trim();
const words = (s: string) =>
  flat(s).split(/[\s+,-]+/).filter((w) => w && !LINK.has(w)).map((w) => SHORT[w] ?? (w.length > 3 ? w.replace(/([rz])es$/, "$1").replace(/([^s])s$/, "$1") : w));

type Part = { row: SaleRow; count: number };
/** Os itens do cardápio citados no trecho; null = tem parte que não é do cardápio, ou não é uma lista do que vem */
function partsOf(text: string, menu: readonly { row: SaleRow; words: string[] }[], combo: boolean): Part[] | null {
  const lines = text.split("\n").map((l) => flat(l.replace(/^[^:]{0,20}:/, "")).replace(COMBO, " ").trim());
  const pieces = lines.flatMap((l) => l.split(/ *[+,] *| e (?=[a-z0-9])/)).map((p) => p.trim()).filter(Boolean);
  // sem "combo" no nome, só vale com cara de lista: "1x isto + 1x aquilo"
  if (!combo && !(text.includes("+") && pieces.some((p) => COUNT.test(p)))) return null;
  const out: Part[] = [];
  for (const piece of pieces) {
    const m = COUNT.exec(piece);
    const count = m ? (NUMBER[m[1]] ?? Number(m[1])) : 1;
    const own = words(m ? piece.slice(m[0].length) : piece);
    if (!own.length) continue;
    const starts = menu.filter((x) => own.every((w, i) => x.words[i] === w));
    const hit = starts.find((x) => x.words.length === own.length) ?? starts.find((x) => x.words.slice(own.length).every((w) => SIZE.test(w)));
    if (!hit) return null;
    out.push({ row: hit.row, count });
  }
  return out;
}

/** "1x X-Burguer + 1x refri lata" escrito, com os dois no cardápio e escolha em pelo menos um: ligando, o cliente escolhe */
export function writtenCombos(rows: readonly SaleRow[], kind: StoreKind): WrittenCombo[] {
  if (kind === "service") return [];
  const menu = rows.filter((p) => p.available && comboEligible(p)).map((row) => ({ row, words: words(row.name) })).filter((x) => x.words.length);
  return rows.flatMap((p) => {
    // com escolhas próprias, a loja já resolveu do jeito dela
    if (!p.available || p.course != null || p.requiresPrescription || cleanPriceType(p.priceType) !== "FIXED" || parseComboItems(p.comboItems).length || parseOptionGroups(p.options).length) return [];
    const others = menu.filter((x) => x.row.id !== p.id);
    const combo = COMBO.test(normalize(p.name));
    const parts = [p.description ?? "", p.name].map((t) => partsOf(t, others, combo)).find((l) => l && l.reduce((n, x) => n + x.count, 0) > 1);
    if (!parts?.some((x) => buildFits(x.row, kind))) return [];
    return [{ id: p.id, name: p.name.trim(), items: [...new Set(parts.map((x) => x.row.name.trim()))] }];
  });
}

/** `once`: o que o conferente já sabe (e a loja não disse que está certo). Quem tem escolha repetida arruma ela antes */
export function choicePoints(rows: readonly SaleRow[], kind: StoreKind, once: readonly OnceItem[]): ChoicePoints {
  const repeated = repeatedChoices(rows);
  return { once: once.filter((o) => !repeated.some((r) => r.id === o.id)), repeated, written: writtenCombos(rows, kind) };
}
