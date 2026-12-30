import { dayText, isDayKey } from "./rules";

/** A moto de quem entrega: km, lembretes e gasolina por km. Tipos e contas, sem servidor (a tela usa). Só a própria pessoa vê */

export const KM_MAX = 999_999;
export const EVERY_MIN = 100;
export const EVERY_MAX = 50_000;

/** km: troca que se repete por distância; date: papel que vence */
export const CARES = {
  OIL: { label: "Troca de óleo", by: "km" },
  CHAIN: { label: "Corrente e relação", by: "km" },
  BRAKES: { label: "Freios", by: "km" },
  TIRES: { label: "Pneus", by: "km" },
  LICENSE: { label: "Licenciamento", by: "date" },
  INSURANCE: { label: "Seguro da moto", by: "date" },
} as const;
export type CareKind = keyof typeof CARES;
export const CARE_KINDS = Object.keys(CARES) as CareKind[];
export const isCareKind = (k: unknown): k is CareKind => typeof k === "string" && Object.hasOwn(CARES, k);

/** a cada quantos km, e com quantos foi feito da última vez */
export type KmCare = { every: number; last: number };
export type DateCare = { due: string };
export type Care = Partial<Record<CareKind, KmCare | DateCare>>;
/** km de hoje: `guess` = calculado pelo ritmo (km por dia) das anotações */
export type Odo = { km: number | null; guess: boolean; pace: number | null };
export type Mark = { day: string; km: number };
export type BikeView = { /** o último que a pessoa anotou */ km: number | null; now: Odo; /** "AAAA-MM-DD" da anotação */ kmDay: string | null; /** centavos de gasolina por km; null = faltam anotações */ perKm: number | null; care: Care; today: string };

export const isKm = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= KM_MAX;
export const kmText = (n: number) => `${n.toLocaleString("pt-BR")}\u00a0km`;
/** "18.420 km" → 18420; vazio = null; o que não é km = NaN */
export function parseKm(typed: string): number | null {
  const s = typed.replace(/km/i, "").trim();
  if (!s) return null;
  return /^(\d{1,6}|\d{1,3}\.\d{3})$/.test(s) ? Number(s.replace(".", "")) : NaN;
}

/** O valor do lembrete, se tem a forma certa para o tipo */
export function careValue(kind: CareKind, v: unknown): KmCare | DateCare | null {
  if (!v || typeof v !== "object") return null;
  const { every, last, due } = v as Record<string, unknown>;
  if (CARES[kind].by === "date") return typeof due === "string" && isDayKey(due) ? { due } : null;
  return isKm(last) && Number.isInteger(every) && (every as number) >= EVERY_MIN && (every as number) <= EVERY_MAX ? { every: every as number, last } : null;
}
export function careOf(json: unknown): Care {
  if (!json || typeof json !== "object") return {};
  const out: Care = {};
  for (const kind of CARE_KINDS) {
    const v = careValue(kind, (json as Record<string, unknown>)[kind]);
    if (v) out[kind] = v;
  }
  return out;
}

/* ---------- km de hoje ---------- */

const DAY = 86_400_000;
const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const plus = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const MARKS = 12;

export function marksOf(json: unknown): Mark[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((m) => (m && typeof m === "object" && typeof m.day === "string" && isDayKey(m.day) && isKm(m.km) ? [{ day: m.day, km: m.km }] : []));
}

/** `exact`: a pessoa disse quanto a moto tem agora, e o que não combina sai. Sem ele (gasto), só entra o que cabe na ordem */
export function addMark(marks: Mark[], m: Mark, exact = false): Mark[] {
  const rest = marks.filter((x) => x.day !== m.day);
  const before = rest.filter((x) => x.day < m.day);
  const after = rest.filter((x) => x.day > m.day);
  if (exact) return [...before.filter((x) => x.km <= m.km), m].slice(-MARKS);
  const same = marks.find((x) => x.day === m.day);
  if ((same && same.km > m.km) || before.some((x) => x.km > m.km) || after.some((x) => x.km < m.km)) return marks;
  return [...before, m, ...after].slice(-MARKS);
}

/** O ritmo dos 60 dias antes da última anotação. Precisa de 5 dias entre a primeira e a última */
export function odoNow(all: Mark[], today: string): Odo {
  const marks = all.filter((m) => m.day <= today);
  const last = marks.at(-1);
  if (!last) return { km: null, guess: false, pace: null };
  const first = marks.find((m) => daysTo(m.day, last.day) <= 60)!;
  const days = daysTo(first.day, last.day);
  const rate = days >= 5 ? (last.km - first.km) / days : 0;
  // mais que isso por dia é erro de digitação ou outra moto
  const pace = rate > 0 && rate <= 400 ? rate : null;
  // sem anotação há mais de 30 dias, a moto pode estar parada: não soma mais
  const more = pace ? Math.round((pace * Math.min(30, daysTo(last.day, today))) / 10) * 10 : 0;
  return { km: Math.min(KM_MAX, last.km + more), guess: more > 0, pace };
}

/** Renovou: o mesmo dia no ano seguinte */
export const nextYear = (due: string) => `${Number(due.slice(0, 4)) + 1}${due.slice(4) === "-02-29" ? "-02-28" : due.slice(4)}`;

export type CareStatus = { state: "none" | "ok" | "soon" | "late"; text: string };
const SOON_DAYS = 30;

export function careStatus(kind: CareKind, care: KmCare | DateCare | undefined, km: number | null, today: string, odo?: Pick<Odo, "guess" | "pace">): CareStatus {
  if (!care) return { state: "none", text: "Sem lembrete" };
  if ("due" in care) {
    const left = (Date.parse(care.due) - Date.parse(today)) / 86_400_000;
    if (left < 0) return { state: "late", text: `Venceu em ${dayText(care.due)}` };
    return { state: left <= SOON_DAYS ? "soon" : "ok", text: left === 0 ? "Vence hoje" : `Vence em ${dayText(care.due)}` };
  }
  if (km === null) return { state: "none", text: "Anote os km da moto" };
  const left = care.last + care.every - km;
  if (left <= 0 && odo?.guess) return { state: "late", text: "Já deve estar na hora" };
  if (left <= 0) return { state: "late", text: left === 0 ? "Está na hora" : `Passou ${kmText(-left)}` };
  const days = odo?.pace ? Math.ceil(left / odo.pace) : 0;
  const when = days > 0 && days <= 180 ? `, lá por ${dayText(plus(today, days)).slice(0, 5)}` : "";
  return { state: left <= care.every / 10 ? "soon" : "ok", text: `${left === 1 ? "Falta" : "Faltam"} ${odo?.guess ? "cerca de " : ""}${kmText(left)}${when}` };
}

/** O que passou ou está perto */
export const nearCares = (care: Care, km: number | null, today: string, odo?: Odo) =>
  CARE_KINDS.map((kind) => ({ kind, ...careStatus(kind, care[kind], km, today, odo) })).filter((s) => s.state === "soon" || s.state === "late");
export const careLine = (s: { kind: CareKind; text: string }) => `${CARES[s.kind].label}: ${s.text.charAt(0).toLowerCase()}${s.text.slice(1)}`;

/** Uma linha para o Início, com o mais urgente */
export function bikeAlert(care: Care, km: number | null, today: string, odo?: Odo): string | null {
  const near = nearCares(care, km, today, odo);
  const first = near.find((s) => s.state === "late") ?? near[0];
  if (!first) return null;
  return `${careLine(first)}${near.length > 1 ? `. E mais ${near.length - 1}` : ""}`;
}

/** `fuel`: abastecimentos do mais antigo ao mais novo. O primeiro com km só marca a saída; troca de moto (km menor) recomeça a conta */
export function fuelPerKm(fuel: { day: string; cents: number; km: number | null }[]): number | null {
  const marks = fuel.flatMap((f, i) => (f.km === null ? [] : [{ i, km: f.km }]));
  let from = marks.length - 1;
  while (from > 0 && marks[from - 1].km < marks[from].km) from--;
  const [a, b] = [marks[from], marks.at(-1)];
  if (!a || !b || b.km - a.km < 50) return null;
  return Math.round(fuel.slice(a.i + 1, b.i + 1).reduce((n, f) => n + f.cents, 0) / (b.km - a.km));
}
