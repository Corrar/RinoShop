import { z } from "zod";
import { toMinutes } from "@/lib/booking";
import { money } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import { normalize } from "@/lib/utils";
import { MAX_DEEDS, realDay, turnsOf, weekdayName } from "./check";
import { isNear, proofOf, settle } from "./read";
import type { Deed, DeedItem, DeedPlace, DeedRead } from "./types";
import { readClock, readWhen } from "./when";

/* ==========================================================================
   A IA devolve as mesmas ordens que as regras. Aqui ela só aponta: o item tem
   de ser da loja, o valor tem de estar escrito e o dia tem de existir. O que
   não se prova cai fora; o resto passa por check.ts. Regras puras.
   ========================================================================== */

const time = z.string().regex(/^([01]?\d|2[0-4]):[0-5]\d$/);
/** O formato que a IA responde. `value`: reais, minutos ou dias, conforme `do` */
export const aiDeedSchema = z.object({
  do: z.enum(["price", "time", "return", "name", "hide", "show", "add", "close", "hours"]),
  item: z.string().max(80).nullish(),
  name: z.string().max(80).nullish(),
  value: z.number().min(0).max(1_000_000).nullish(),
  minutes: z.number().int().nullish(),
  months: z.array(z.object({ months: z.number().int(), value: z.number().min(0).max(1_000_000) })).max(4).nullish(),
  day: z.string().max(10).nullish(),
  endDay: z.string().max(10).nullish(),
  weekday: z.number().int().min(0).max(6).nullish(),
  start: time.nullish(),
  end: time.nullish(),
});
export type AiDeed = z.infer<typeof aiDeedSchema>;

/** As ordens da IA, provadas no texto e conferidas na loja. null = nenhuma vale */
export function aiDeeds(raw: unknown, said: string, place: DeedPlace): DeedRead | null {
  const proof = proofOf(said);
  if (!proof || !Array.isArray(raw)) return null;
  const has = (word: string) => [...proof.words].some((w) => isNear(w, word));
  const itemOf = (name: string | null | undefined): DeedItem | null => {
    const found = place.items.filter((i) => normalize(i.name) === normalize(name ?? ""));
    // o nome precisa ser um só na loja, e a pessoa precisa ter falado dele
    return found.length === 1 && [...(proofOf(found[0].name)?.words ?? [])].some(has) ? found[0] : null;
  };
  const wrote = (kind: "money" | "time" | "days", n: number) => proof.values.some((v) => v.kind === kind && v.n === n);
  const { clock, rest } = readClock(proof.text);
  const when = readWhen(rest, place.today);
  const spans = when?.kind === "dates" ? when.spans : when?.kind === "week" && when.scope !== "all" ? [{ day: when.day, endDay: when.day }] : [];
  // "às 5" pode ser às 17h: a IA escolhe, o número é o que a pessoa escreveu
  const late = (h: number | null) => (h != null && h > 0 && h < 720 ? [h, h + 720] : [h]);
  const hours = new Set([...clock.turns.flat().flatMap(late), ...late(clock.from), ...late(clock.until), ...(clock.period ? { manha: [0, 720], tarde: [720, 1080], noite: [1080, 1440] }[clock.period] : [])]);

  const read = (d: AiDeed): Deed | null => {
    const item = itemOf(d.item);
    const cents = Math.round((d.value ?? -1) * 100);
    switch (d.do) {
      case "price": return item && wrote("money", cents) ? { kind: "price", id: item.id, from: item.price, to: cents } : null;
      case "time": return item && d.value && wrote("time", d.value) ? { kind: "time", id: item.id, from: item.minutes, to: d.value } : null;
      case "return": return item && d.value && wrote("days", d.value) ? { kind: "return", id: item.id, from: item.returnDays, to: d.value } : null;
      case "name": return item && d.name && [...(proofOf(d.name)?.words ?? [""])].every((w) => proof.words.has(w)) ? { kind: "name", id: item.id, from: item.name, to: d.name.trim() } : null;
      case "hide": case "show": return item ? { kind: "show", id: item.id, from: item.on, to: d.do === "show" } : null;
      case "add": {
        const months = d.months?.length ? d.months.map((m) => ({ months: m.months, price: Math.round(m.value * 100) })) : null;
        const written = months ? months.every((m) => wrote("money", m.price) && wrote("days", m.months * 30)) : wrote("money", cents);
        if (!d.name || !written || !(proofOf(d.name)?.words.size) || ![...proofOf(d.name)!.words].every((w) => proof.words.has(w)) || place.clothes || (d.minutes && !wrote("time", d.minutes))) return null;
        return { kind: "add", name: d.name.trim(), price: months ? Math.min(...months.map((m) => m.price)) : cents, priceType: "FIXED", minutes: d.minutes ?? null, returnDays: null, months };
      }
      case "close": {
        const [day, endDay] = [d.day ?? "", d.endDay ?? d.day ?? ""];
        const [start, end] = [d.start ? toMinutes(d.start) : 0, d.end ? toMinutes(d.end) : 1440];
        if (!realDay(day) || !realDay(endDay) || !spans.some((s) => s.day === day && s.endDay === endDay) || ![start, end].every((h) => h === 0 || h === 1440 || hours.has(h)) || (start === 0 && end === 1440 && hours.size > 2)) return null;
        return { kind: "close", day, endDay, start, end };
      }
      case "hours": {
        if (d.weekday == null || !when || when.kind !== "week" || when.scope !== "all" || !when.days.includes(d.weekday) || !plain(said).includes(plain(weekdayName(d.weekday))) || !d.start || !d.end) return null;
        return hours.has(toMinutes(d.start)) && hours.has(toMinutes(d.end)) ? { kind: "hours", weekday: d.weekday, from: turnsOf(place.hours, d.weekday), to: [[d.start.padStart(5, "0"), d.end.padStart(5, "0")]] } : null;
      }
    }
  };
  /** dois preços na frase: o texto prova os números, não de quem é cada um */
  const mixed = (kind: "money" | "time" | "days") => new Set(proof.values.filter((v) => v.kind === kind).map((v) => v.n)).size > 1;
  const twice = (d: Deed) => (d.kind === "price" || d.kind === "add" ? mixed("money") : d.kind === "time" ? mixed("time") : d.kind === "return" && mixed("days"));
  const deeds = raw.slice(0, MAX_DEEDS).flatMap((x) => {
    const p = aiDeedSchema.safeParse(x);
    return (p.success && read(p.data)) || [];
  });
  const told = (...codes: string[]) => codes.some((c) => proof.told.has(c));
  /** o verbo que a pessoa usou manda fazer isto mesmo? */
  const sure = (d: Deed) =>
    twice(d) ? false
    : d.kind === "show" ? (d.to ? told("SHO") : told("HID", "ERA") || (!place.serves && told("END")))
    : d.kind === "add" ? told("ADD", "PUT")
    // "não atendo sexta": esta ou toda?
    : d.kind === "close" ? told("SHUT", "OPEN") && !(when?.kind === "week" && when.scope === "?")
    : d.kind === "hours" ? told("SHUT", "OPEN", "CHG", "PUT")
    : proof.told.size > 0;
  const out = deeds.length ? settle(deeds, place, sure) : null;
  if (!out) return null;
  // "dia 5" e "às 8" também são números soltos: na agenda não dá para cobrar preço que faltou
  const agenda = deeds.some((d) => d.kind === "close" || d.kind === "hours");
  // ordem que não se provou, ou preço escrito que nenhuma usou (nem é o de agora): a tela diz que sobrou uma parte
  const used = new Set(deeds.flatMap((d) => (d.kind === "price" ? [d.from, d.to] : d.kind === "add" ? [d.price, ...(d.months ?? []).map((m) => m.price)] : [])));
  const left = agenda ? [] : [...new Set(proof.values.filter((v) => v.kind === "money" && v.n > 0 && !used.has(v.n)).map((v) => money(v.n)))];
  return { ...out, missed: out.missed || deeds.length < raw.length || left.length > 0 || (!agenda && proof.values.some((v) => v.kind === "money" && v.n === 0 && !used.has(0))), ...(left.length ? { left } : {}) };
}
