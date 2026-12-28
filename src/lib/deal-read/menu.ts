import { cutText } from "@/lib/cut-text";
import { normalize } from "@/lib/utils";
import { MAX_MENU_ITEMS, MAX_MENU_SECTIONS } from "./limits";

/** O cardápio da loja, numerado: o modelo responde com os números, nunca com nome solto. */

export type MenuItem = { id: string; name: string; section: string };
export type DealMenu = {
  /** todos os itens da loja */
  items: MenuItem[];
  /** todas as seções, na ordem do cardápio. O número da seção é a posição + 1; o modelo vê as primeiras MAX_MENU_SECTIONS */
  sections: string[];
  /** os itens que o modelo vê; o número do item é a posição + 1 */
  sent: MenuItem[];
  /** a lista não coube inteira */
  partial: boolean;
};

export const sameSection = (a: string, b: string) => normalize(a) === normalize(b);
/** numa linha só, para um nome não virar outra linha da lista */
export const oneLine = (s: string, max: number) => cutText(s.replace(/[\s\p{Cc}]+/gu, " ").trim(), max).trim();

export function readMenu(list: readonly MenuItem[]): DealMenu {
  const items = list.map(({ id, name, section }) => ({ id, name, section: section.trim() }));
  const bySection = new Map<string, number[]>();
  items.forEach((it, i) => bySection.set(normalize(it.section), [...(bySection.get(normalize(it.section)) ?? []), i]));
  const sections = [...bySection.values()].map(([first]) => items[first].section).filter(Boolean);
  let sent = items;
  if (items.length > MAX_MENU_ITEMS) {
    // cardápio grande: um pouco de cada seção, para nenhuma ficar sem exemplo
    const picked: number[] = [];
    const lists = [...bySection.values()];
    for (let round = 0; picked.length < MAX_MENU_ITEMS; round++) for (const l of lists) if (l[round] !== undefined && picked.length < MAX_MENU_ITEMS) picked.push(l[round]);
    sent = picked.sort((a, b) => a - b).map((i) => items[i]);
  }
  return { items, sections, sent, partial: sent.length < items.length || sections.length > MAX_MENU_SECTIONS };
}

/** O cardápio como o modelo lê */
export function menuText(m: DealMenu): string {
  if (!m.items.length) return "O cardápio desta loja ainda não tem itens.";
  const number = new Map(m.sections.slice(0, MAX_MENU_SECTIONS).map((s, i) => [normalize(s), i + 1]));
  const lines = ["Seções:", ...m.sections.slice(0, MAX_MENU_SECTIONS).map((s, i) => `${i + 1}. ${oneLine(s, 60)}`), "", "Itens:"];
  m.sent.forEach((it, i) => {
    const s = number.get(normalize(it.section));
    lines.push(`${i + 1}. ${oneLine(it.name, 70)}${s ? ` (seção ${s})` : ""}`);
  });
  if (m.partial) lines.push("", "A lista não cabe inteira aqui: o que estiver na promoção e não estiver nela vai em missing.");
  return lines.join("\n");
}
