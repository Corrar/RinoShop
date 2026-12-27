import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import type { ReadyMenu } from "@/lib/ready-items";

type MenuKey = ReadyMenu["key"];

/** O que a lista pronta manda ao servidor (preços em centavos, já conferidos pela pessoa) */
export type ReadyInput = {
  items: { menu: MenuKey; id: string; prices: number[] }[];
  /** itens que a pessoa escreveu */
  extra: { menu: MenuKey; name: string; price: number }[];
  /** a pessoa escolheu ligar "presta serviços" na tela */
  turnOnServices?: boolean;
};

export const READY_EXTRA_MAX = 10;

export type ExtraRow = { id: string; menu: MenuKey; name: string; price: string };
export const slotKey = (menu: MenuKey, id: string, slot: number) => `${menu}/${id}/${slot}`;
export const rowKey = (menu: MenuKey, id: string) => `${menu}/${id}`;

/** Lê a tela: o que vai para o servidor ou, faltando preço, o aviso e o primeiro campo a corrigir */
export function collectReady(
  menus: readonly ReadyMenu[],
  picked: ReadonlySet<string>,
  prices: Readonly<Record<string, string>>,
  extras: readonly ExtraRow[],
): { input: ReadyInput } | { error: string; field: string } {
  const input: ReadyInput = { items: [], extra: [] };
  const wrong = (text: string, name: string) => typedMoneyError(text, MAX_MONEY_CENTS) ?? (parseMoney(text) > 0 ? null : `Coloque o preço de ${name}.`);
  for (const m of menus)
    for (const r of m.rows) {
      if (!picked.has(rowKey(m.key, r.id))) continue;
      const cents: number[] = [];
      for (const [i, slot] of r.slots.entries()) {
        const text = prices[slotKey(m.key, r.id, i)] ?? "";
        const error = wrong(text, slot.label ? `${r.name}, ${slot.label}` : r.name);
        if (error) return { error, field: slotKey(m.key, r.id, i) };
        cents.push(parseMoney(text));
      }
      input.items.push({ menu: m.key, id: r.id, prices: cents });
    }
  for (const x of extras) {
    const name = x.name.trim();
    // linha aberta e deixada em branco não conta
    if (!name && !x.price.trim()) continue;
    if (name.length < 2) return { error: "Escreva o nome do item que você acrescentou.", field: `${x.id}/nome` };
    const error = wrong(x.price, name);
    if (error) return { error, field: `${x.id}/preco` };
    input.extra.push({ menu: x.menu, name, price: parseMoney(x.price) });
  }
  return { input };
}
