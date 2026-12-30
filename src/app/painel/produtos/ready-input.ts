import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { typedMoneyError } from "@/lib/typed-money";
import type { ReadyMenu } from "@/lib/ready-items";

type MenuKey = ReadyMenu["key"];

/** O que a lista pronta manda ao servidor (preços em centavos, já conferidos pela pessoa) */
export type ReadyInput = {
  items: { menu: MenuKey; id: string; /** null = duração em branco: a loja não vende */ prices: (number | null)[] }[];
  /** itens que a pessoa escreveu */
  extra: { menu: MenuKey; name: string; price: number }[];
  /** a pessoa escolheu ligar "presta serviços" na tela */
  turnOnServices?: boolean;
};

export const READY_EXTRA_MAX = 10;
/** itens da lista por envio: cabe "Marcar todos" nas duas abas */
export const READY_ITEMS_MAX = 40;

export type ExtraRow = { id: string; menu: MenuKey; name: string; price: string };
export const slotKey = (menu: MenuKey, id: string, slot: number) => `${menu}/${id}/${slot}`;
export const rowKey = (menu: MenuKey, id: string) => `${menu}/${id}`;

/** "Marcar todos" da aba aberta; com todos marcados, desmarca. A outra aba fica como está */
export function pickAll(menu: ReadyMenu, picked: ReadonlySet<string>): Set<string> {
  const next = new Set(picked);
  const keys = menu.rows.map((r) => rowKey(menu.key, r.id));
  const all = keys.every((k) => next.has(k));
  for (const k of keys) if (all) next.delete(k); else next.add(k);
  return next;
}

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
      const cents: (number | null)[] = [];
      // por mês: basta uma duração com preço
      const some = r.slots.some((slot, i) => slot.example === null && prices[slotKey(m.key, r.id, i)]?.trim());
      for (const [i, slot] of r.slots.entries()) {
        const text = prices[slotKey(m.key, r.id, i)] ?? "";
        if (some && slot.example === null && !text.trim()) {
          cents.push(null);
          continue;
        }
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
