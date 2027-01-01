import { z } from "zod";
import type { CardField } from "@/lib/client-card";
import { addDays, diffDays } from "@/lib/calendar-grid";
import { helloName } from "@/lib/first-name";
import { parseSlot, slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { line, lines, phone, whenText } from "./forms";
import { backMessage } from "./return-text";
import { phoneKey } from "./same-person";

/** Área Clientes: a lista que nasce dos pedidos e a ficha curta. Puro: a tela e o servidor fazem a mesma conta. */

/** Uma linha de StoreClient com `light`. `lastSeenOn`: o dia em que o retorno foi marcado */
export type LightCard = { id: string; name: string; phone: string; returnOn: string | null; lastSeenOn: string | null; calledOn: string | null; createdAt: Date; /** números que a pessoa já teve (phoneKey): os pedidos feitos com eles continuam dela */ was?: readonly string[] };
export type SeenOrder = { id: string; customerName: string; customerPhone: string; channel: string; status: string; preferredSlot: string | null; createdAt: Date; completedAt: Date | null };

export type Customer = {
  /** a ficha ou, sem ela, o pedido mais novo: o endereço da página nunca leva nome nem telefone */
  id: string;
  name: string;
  phone: string;
  /** último atendimento, "AAAA-MM-DD" */
  last: string | null;
  times: number;
  /** já tem dia marcado */
  next: string | null;
  /** quando volta; some quando a pessoa volta ou marca */
  returnOn: string | null;
  calledOn: string | null;
  /** passou da data, não marcou e não foi chamada há pouco */
  due: boolean;
};

/** Chamou, sai da fila por estes dias */
const CALL_PAUSE = 7;
/** Até quando dá para marcar a volta */
export const RETURN_LIMIT = 730;

export type Clock = { now: Date; tz: StoreZone };

/** O dia em que a pessoa foi atendida. O que a loja nunca aceitou não conta, nem a mensagem aberta no WhatsApp. Hoje, só depois de concluído: a hora passou, mas a pessoa pode ter faltado */
export function seenDay(o: SeenOrder, { now, tz }: Clock): string | null {
  if (o.channel !== "APP") return null;
  const slot = parseSlot(o.preferredSlot);
  if (o.status === "COMPLETED") {
    const done = slotDay(o.completedAt ?? o.createdAt, 0, tz);
    // concluído só no dia seguinte: vale o dia combinado
    return slot && slot.day < done ? slot.day : done;
  }
  return slot && (o.status === "ACCEPTED" || o.status === "READY") && slot.day < slotDay(now, 0, tz) ? slot.day : null;
}

/** Ainda vem, no dia pedido ou combinado (o de hoje, até a loja concluir) */
function nextDay(o: SeenOrder, { now, tz }: Clock): string | null {
  const slot = parseSlot(o.preferredSlot);
  return slot && o.channel === "APP" && ["NEW", "ACCEPTED", "READY"].includes(o.status) && slot.day >= slotDay(now, 0, tz) ? slot.day : null;
}

/** Uma pessoa, com os pedidos dela do mais novo para o mais antigo */
export function customerOf(card: LightCard | null, orders: readonly SeenOrder[], clock: Clock): Customer {
  const today = slotDay(clock.now, 0, clock.tz);
  const seen = orders.flatMap((o) => seenDay(o, clock) ?? []).sort();
  const next = orders.flatMap((o) => nextDay(o, clock) ?? []).sort()[0] ?? null;
  const since = card?.lastSeenOn ?? "";
  // veio depois de a volta ser marcada, ou fez um pedido sem dia que ainda está aberto
  const back = (seen.at(-1) ?? "") > since || orders.some((o) => o.channel === "APP" && !o.preferredSlot && slotDay(o.createdAt, 0, clock.tz) > since);
  const returnOn = card?.returnOn && !next && !back ? card.returnOn : null;
  const calledOn = card?.calledOn ?? null;
  return {
    id: card?.id ?? orders[0].id,
    name: card?.name || orders[0]?.customerName.trim() || "Sem nome",
    phone: card?.phone || orders[0].customerPhone,
    last: seen.at(-1) ?? null,
    times: seen.length,
    next,
    returnOn,
    calledOn,
    due: returnOn !== null && returnOn <= today && (!calledOn || calledOn < addDays(today, -CALL_PAUSE) || calledOn < returnOn),
  };
}

/** Todo mundo, um por telefone: quem tem dia marcado, do mais perto para o mais longe; depois, quem veio ou foi cadastrado há menos tempo. `orders` do mais novo para o mais antigo */
export function customersOf(cards: readonly LightCard[], orders: readonly SeenOrder[], clock: Clock): Customer[] {
  const groups = new Map<string, { card: LightCard | null; orders: SeenOrder[]; at: number }>();
  for (const o of orders) {
    const key = phoneKey(o.customerPhone);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.orders.push(o);
    else groups.set(key, { card: null, orders: [o], at: o.createdAt.getTime() });
  }
  const now = new Set(cards.map((c) => phoneKey(c.phone)));
  for (const c of cards) {
    const key = phoneKey(c.phone) ?? c.id;
    const old = (c.was ?? []).filter((k) => !now.has(k));
    const mine = [key, ...old].flatMap((k) => groups.get(k) ?? []);
    for (const k of old) groups.delete(k);
    const all = mine.flatMap((g) => g.orders).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    groups.set(key, { card: c, orders: all, at: (all[0] ?? c).createdAt.getTime() });
  }
  const list = [...groups.values()].sort((a, b) => b.at - a.at).map((g) => customerOf(g.card, g.orders, clock));
  return [...list.filter((c) => c.next).sort((a, b) => a.next!.localeCompare(b.next!)), ...list.filter((c) => !c.next)];
}

/** Quem chamar de volta: o atraso maior primeiro */
export const dueFirst = (list: readonly Customer[]): Customer[] => list.filter((c) => c.due).sort((a, b) => a.returnOn!.localeCompare(b.returnOn!));

/* ------------------------------ textos ------------------------------ */

/** Há quanto tempo, curto: "ontem", "há 20 dias", "há 3 meses" */
export function agoText(day: string, today: string): string {
  const n = diffDays(day, today);
  if (n < 2) return whenText(day, today);
  if (n < 60) return `há ${n} dias`;
  return n < 365 ? `há ${Math.round(n / 30.4)} meses` : n < 730 ? "há 1 ano" : `há ${Math.floor(n / 365)} anos`;
}

/** Quem senta na cadeira veio, quem encomenda pediu, e quem atende na casa da pessoa atendeu */
export type CameWord = "Veio" | "Pediu" | "Atendi";

/** "Marcado para amanhã" ou "Veio há 20 dias · 4 vezes" */
export function seenText(c: Pick<Customer, "next" | "last" | "times">, today: string, came: CameWord = "Veio"): string {
  if (c.next) return `Marcado para ${whenText(c.next, today)}`;
  if (!c.last) return "Ainda sem atendimento";
  return `${came} ${agoText(c.last, today)}${c.times > 1 ? ` · ${c.times} vezes` : ""}`;
}

/** Nunca diz do que se trata. `link`: a página da loja. `orders`: quem encomenda não marca horário */
export function callMessage(c: { name: string; phone: string }, link: string | null, orders: boolean): string {
  if (!orders) return backMessage(c, link);
  return `${helloName(c.name)} Tudo bem? Quer fazer uma nova encomenda?${link ? ` Escolha aqui: ${link}` : ""}`;
}

/* ------------------------------ a ficha ------------------------------ */

/** O que mora cifrado na ficha curta */
export const cardDataSchema = z.object({
  v: z.literal(1).default(1),
  /** pela chave do campo (client-card.ts). Os de outra profissão ficam guardados, sem aparecer */
  fields: z.record(z.string().max(20), z.string().max(120)).default({}),
  note: z.string().max(500).default(""),
  /** números antigos desta pessoa (phoneKey), para os pedidos feitos com eles não virarem outra */
  was: z.array(z.string().max(11)).max(10).default([]),
});
export type CardData = z.infer<typeof cardDataSchema>;

export const FIELD_MAX = 120;
export const NOTE_MAX = 500;
/** nome do campo no formulário: não se mistura com os outros */
export const fieldName = (key: string) => `f_${key}`;

/** Só os campos desta loja entram; o que vier a mais é ignorado */
export const cardFormSchema = (card: { fields: readonly CardField[]; note: boolean }) =>
  z
    .object({ ...Object.fromEntries(card.fields.map((f) => [fieldName(f.key), line(FIELD_MAX)])), note: card.note ? lines(NOTE_MAX) : z.unknown().transform(() => "") })
    .transform((v) => ({ fields: Object.fromEntries(card.fields.map((f) => [f.key, (v as Record<string, string>)[fieldName(f.key)]])), note: v.note }));

export const newCustomerSchema = z.object({ name: line(80).refine(Boolean, "Escreva o nome."), phone: phone.refine(Boolean, "Informe o WhatsApp.") });

export const validReturn = (day: string, today: string): boolean => day > today && diffDays(today, day) <= RETURN_LIMIT;
