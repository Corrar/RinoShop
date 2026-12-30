import { MAX_MONEY_CENTS, money } from "@/lib/format";
import type { TradePack } from "@/lib/trade-packs";
import { serviceIn } from "../trade";
import { MAX_DEEDS, checkDeed, minutesText, nameProblem } from "./check";
import { readDeeds } from "./read";
import type { Deed, DeedItem, DeedPlace, PriceLock } from "./types";

/* ==========================================================================
   O que o Assistente já traz pronto quando a tela abre: o tempo e o retorno que
   a profissão costuma usar (trade-packs) e o texto da loja, quando está vazio.
   Preço, horário e fato nunca saem daqui: o que falta, ele pergunta. Puro.
   ========================================================================== */

/** quanto dura depende do que o cliente pede */
const NO_TIME: ReadonlySet<PriceLock | null> = new Set<PriceLock>(["course", "measure", "quote", "month"]);
const SHOWN = 4;

/** Só o que a loja já mostra: os nomes dos itens e como pedir */
function aboutText(items: readonly DeedItem[], place: DeedPlace): string | null {
  // em farmácia, citar item pode virar propaganda de remédio
  const names = place.pharmacy ? [] : items.filter((i) => !nameProblem(i.name, place)).map((i) => i.name.trim());
  if (!names.length) return null;
  const first = names.slice(0, SHOWN);
  const list = names.length > SHOWN ? `${first.join(", ")} e mais` : first.length > 1 ? `${first.slice(0, -1).join(", ")} e ${first.at(-1)}` : first[0];
  return `Aqui você encontra ${list}. ${place.serves ? `Escolha o serviço e ${place.timed ? "marque seu horário" : "peça"} por aqui.` : "Escolha e faça seu pedido por aqui."}`;
}

export function readyDeeds(place: DeedPlace, pack: TradePack | null): Deed[] {
  const on = place.items.filter((i) => i.on);
  const about = place.about.trim() ? null : aboutText(on, place);
  const usual = place.serves && pack ? on.filter((i) => !NO_TIME.has(i.lock)).flatMap((i): Deed[] => {
    const s = serviceIn(pack, i.name);
    return [
      ...(s?.durationMin && i.minutes == null ? [{ kind: "time" as const, id: i.id, from: null, to: s.durationMin }] : []),
      ...(s?.returnDays && i.returnDays == null ? [{ kind: "return" as const, id: i.id, from: null, to: s.returnDays }] : []),
    ];
  }) : [];
  return [...(about ? [{ kind: "about" as const, from: place.about, to: about }] : []), ...usual].filter((d) => checkDeed(d, place).ok).slice(0, MAX_DEEDS);
}

/** o nome inteiro cabe num botão no celular */
const SHORT = 20;
/** Um pouco acima do preço de agora, em número redondo: 180 → 200, 35 → 40 */
function roundUp(cents: number): number {
  const step = cents < 2_000 ? 100 : cents < 10_000 ? 500 : 2_000;
  return (Math.floor(cents / step) + 1) * step;
}
export type OrderExample = { label: string; text: string };
/** O que dá para pedir agora, com os itens e a agenda desta loja. Vai para a caixa: quem envia é a pessoa, com o valor dela */
export function orderExamples(place: DeedPlace): OrderExample[] {
  const free = place.items.filter((i) => i.on && i.name.trim().length <= SHORT && !nameProblem(i.name, place));
  const raise = (i: DeedItem) => `Mude ${i.name.trim()} para ${money(roundUp(i.price)).replace(/,00$/, "")}`;
  const drop = (i: DeedItem) => `${place.serves ? "Esconda" : "Acabou"} ${i.name.trim()}`;
  // só mostra o que ele mesmo entende: uma ordem, no item certo
  const reads = (text: string, id: string) => {
    const r = readDeeds(text, place);
    const [d] = r?.deeds ?? [];
    return Boolean(r && !r.missed && !r.asks.length && r.deeds.length === 1 && "id" in d && d.id === id);
  };
  const item = free.find((i) => !i.lock && i.price > 0 && roundUp(i.price) <= MAX_MONEY_CENTS && reads(raise(i), i.id));
  const other = place.agenda ? undefined : free.find((i) => i !== item && place.items.length > 1 && reads(drop(i), i.id));
  const price = item && raise(item);
  const away = place.agenda ? "Fecho sexta à tarde" : other && drop(other);
  return [price, away].flatMap((text) => (text ? [{ label: text, text }] : []));
}

/** Uma linha por item: "Consulta: dura 1h · volta em 30 dias" */
export type ReadyRow = { title: string; text: string };
export function readyRows(deeds: readonly Deed[], place: DeedPlace): ReadyRow[] {
  const rows = new Map<string, string[]>();
  const say = (title: string, text: string) => rows.set(title, [...(rows.get(title) ?? []), text]);
  for (const d of deeds) {
    if (d.kind === "about") say("Texto da loja", d.to);
    if (d.kind !== "time" && d.kind !== "return") continue;
    const name = place.items.find((i) => i.id === d.id)?.name;
    if (name && d.to) say(name, d.kind === "time" ? `dura ${minutesText(d.to)}` : `volta em ${d.to} dias`);
  }
  return [...rows].map(([title, text]) => ({ title, text: text.join(" · ") }));
}
