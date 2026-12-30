/** Lojas inventadas e a escrita curta das ordens, para os testes de deeds. */
import { money } from "@/lib/format";
import { fromMinutes } from "@/lib/booking";
import type { Deed, DeedItem, DeedPlace, DeedRead } from "@/lib/store-guide/deeds/types";

/** quarta-feira */
export const TODAY = "2026-12-30";
export const item = (name: string, price: number, over: Partial<DeedItem> = {}): DeedItem => ({
  id: name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-"), name, price: price * 100, priceType: "FIXED", minutes: null, returnDays: null, on: true, empty: false, lock: null, ...over,
});
const day = (...turns: [string, string][]) => turns;
const FULL = day(["08:00", "12:00"], ["14:00", "18:00"]);
export const WEEK = { "1": FULL, "2": FULL, "3": FULL, "4": FULL, "5": FULL };
export const place = (items: DeedItem[], over: Partial<DeedPlace> = {}): DeedPlace => ({ items, hours: WEEK, today: TODAY, serves: true, agenda: true, timed: true, about: "Atendo com hora marcada no centro.", pharmacy: false, clothes: false, ...over });

export const nutri = place([
  item("Consulta", 180, { minutes: 60 }),
  item("Retorno", 80, { minutes: 30 }),
  item("Consulta online", 160, { minutes: 45 }),
  item("Plano alimentar", 120),
  item("Avaliação física", 100, { returnDays: 30 }),
  item("Acompanhamento", 500, { lock: "month" }),
  item("Palestra", 0, { priceType: "QUOTE", lock: "quote" }),
  item("Bioimpedância", 60, { on: false }),
]);
export const doces = place(
  [
    item("Bolo de pote", 12), item("Bolo de cenoura e chocolate", 60, { lock: "measure" }), item("Brigadeiro", 130, { lock: "options" }), item("Brownie", 9),
    item("Pudim", 40, { lock: "promo" }), item("Torta de limão", 70), item("Torta de morango", 85), item("Coxinha", 7), item("Água 500 ml", 4), item("Fatia de bolo", 14, { on: false }), item("Copo da felicidade", 18, { on: false, empty: true }),
  ],
  { trade: "sweets", serves: false, agenda: false, timed: false, hours: { ...WEEK, "6": [["09:00", "19:00"]] } },
);
export const barbeiro = place([item("Corte", 35, { minutes: 30 }), item("Barba", 25, { minutes: 30 }), item("Corte e barba", 55, { minutes: 60 }), item("Sobrancelha", 15), item("Pigmentação", 40, { priceType: "FROM" })], {
  hours: { "2": day(["09:00", "19:00"]), "3": day(["09:00", "19:00"]), "4": day(["09:00", "19:00"]), "5": day(["09:00", "19:00"]), "6": day(["08:00", "17:00"]) },
});
export const eletricista = place([item("Visita técnica", 80, { minutes: 60 }), item("Instalação de chuveiro", 90), item("Troca de tomada", 40, { priceType: "FROM" }), item("Troca de disjuntor", 60, { priceType: "FROM" }), item("Curso de elétrica", 200, { lock: "course" })]);
export const pet = place([item("Banho e tosa", 80, { minutes: 90 }), item("Banho", 50, { minutes: 60 }), item("Hidratação", 30), item("Corte de unhas", 15)]);

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const cash = (c: number) => money(c).replace(/^R\$\s/, "").replace(/,00$/, "");
export function short(d: Deed, at: DeedPlace): string {
  const name = "id" in d ? at.items.find((i) => i.id === d.id)!.name : "";
  const part = "start" in d && (d.start > 0 || d.end < 1440) ? ` ${fromMinutes(d.start)}-${d.end === 1440 ? "24:00" : fromMinutes(d.end)}` : "";
  switch (d.kind) {
    case "price": return `${name}=${cash(d.to)}`;
    case "time": return `${name} ${d.to ?? 0}min`;
    case "return": return `${name} ${d.to}d`;
    case "name": return `${name}>${d.to}`;
    case "show": return `${d.erase ? "x" : d.to ? "+" : "-"}${name}`;
    case "add": return `novo ${d.name}${d.priceType === "FROM" ? " desde" : ""}${d.months ? d.months.map((m) => ` ${m.months}m ${cash(m.price)}`).join("") : d.priceType === "QUOTE" ? " orçamento" : ` ${cash(d.price)}`}${d.minutes ? ` ${d.minutes}min` : ""}${d.returnDays ? ` ${d.returnDays}d` : ""}`;
    case "close": return `fecha ${d.day}${d.endDay === d.day ? "" : `~${d.endDay}`}${part}`;
    case "open": return `abre ${d.block}`;
    case "hours": return `${WD[d.weekday]} ${d.to.map((t) => t.join("-")).join("+") || "fechado"}`;
    case "about": return "texto";
    case "packs": return `${name}${d.to.map((p) => ` ${p.units}x ${cash(p.price)}`).join("")}`;
    case "months": return `${name}${d.to.map((m) => ` ${m.months}m ${cash(m.price)}`).join("")}`;
  }
}
/** null = não é ordem. "?" = pergunta, com as opções; "=" = já está assim; "~" = sobrou um pedaço */
export const brief = (r: DeedRead | null, at: DeedPlace): string | null =>
  r && [...r.deeds.map((d) => short(d, at)), ...r.asks.map((a) => `?${a.options.map((o) => o.label).join("|")}`), ...r.already.map((a) => `=${a}`), ...(r.missed ? ["~"] : [])].join("; ").replaceAll("\u00a0", " ");
