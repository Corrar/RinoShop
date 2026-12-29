import { splitNames } from "@/components/painel/charge/form";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { extraText, itemLook, moreKey, packKey, typedNames, type ItemAnswers, type ItemAsk, type ItemLook, type ItemWrong } from "./types";

/** O que vale no campo agora: o que a loja digitou ou, sem mexer, o que já veio escrito */
export const answerOf = (ask: ItemAsk, answers: ItemAnswers): string => (Object.hasOwn(answers, ask.key) ? answers[ask.key] : ask.value != null ? centsToInput(ask.value) : "");

/** O "fica assim" enquanto a loja responde. Só para mostrar: quem confere e grava é completeFix, no servidor */
export function answeredLook(after: ItemLook, { fix, asks }: Pick<ItemWrong, "fix" | "asks">, answers: ItemAnswers): ItemLook {
  const ask = (key: string) => asks.find((a) => a.key === key);
  const cents = (key: string) => {
    const a = ask(key);
    const n = a ? parseMoney(answerOf(a, answers)) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const text = (price: number, packs: { name: string; units: number; price: number }[] = []) =>
    itemLook({ name: "", description: "", trade: "food", mode: fix.mode, price, unit: fix.unit ?? null, packs, flavors: null, groups: [], questions: [] }).price;

  let { price, packs, choices } = after;
  if (ask("price")) price = cents("price") ? text(cents("price")) : "";
  if (fix.packs) {
    // quantidade que pode ficar em branco só aparece quando a loja põe o preço
    const list = fix.packs.map((p) => ({ ...p, price: p.price ?? cents(packKey(p.units)) })).filter((p) => p.price > 0 || ask(packKey(p.units))?.required);
    price = text(0, list);
    packs = list.map((p) => ({ name: p.name, price: p.price > 0 ? money(p.price) : "" }));
  }
  const flavors = ask("flavors");
  if (flavors && fix.flavors) {
    const seen = new Set<string>();
    const names = splitNames(answerOf(flavors, answers)).filter((n) => !seen.has(n.toLocaleLowerCase("pt-BR")) && seen.add(n.toLocaleLowerCase("pt-BR")));
    choices = choices.map((c) => (c.title === fix.flavors!.title && !c.names.length ? { ...c, names, max: names.length ? Math.min(c.max, names.length) : c.max } : c));
  }
  for (const [n, g] of (fix.more ?? []).entries()) {
    const own = ask(moreKey(n));
    const names = own ? typedNames(answerOf(own, answers), g.paid).map(extraText) : [];
    if (names.length) choices = choices.map((c) => (c.title === g.title && !c.names.length ? { ...c, names, max: Math.min(c.max, names.length) } : c));
  }
  // o preço de cada tamanho aparece junto do nome: é o que muda para o cliente
  const priced = new Map(fix.flavors?.items.flatMap((i) => (i.price != null ? [[i.name, `${i.name} · ${money(i.price)}`] as const] : [])));
  if (priced.size) choices = choices.map((c) => (c.title === fix.flavors!.title ? { ...c, names: c.names.map((n) => priced.get(n) ?? n) } : c));
  return { ...after, price, packs, choices };
}
