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
export type BikeView = { km: number | null; /** "AAAA-MM-DD" da anotação */ kmDay: string | null; /** centavos de gasolina por km; null = faltam anotações */ perKm: number | null; care: Care; today: string };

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

export type CareStatus = { state: "none" | "ok" | "soon" | "late"; text: string };
const SOON_DAYS = 30;

export function careStatus(kind: CareKind, care: KmCare | DateCare | undefined, km: number | null, today: string): CareStatus {
  if (!care) return { state: "none", text: "Sem lembrete" };
  if ("due" in care) {
    const left = (Date.parse(care.due) - Date.parse(today)) / 86_400_000;
    if (left < 0) return { state: "late", text: `Venceu em ${dayText(care.due)}` };
    return { state: left <= SOON_DAYS ? "soon" : "ok", text: left === 0 ? "Vence hoje" : `Vence em ${dayText(care.due)}` };
  }
  if (km === null) return { state: "none", text: "Anote os km da moto" };
  const left = care.last + care.every - km;
  if (left <= 0) return { state: "late", text: left === 0 ? "Está na hora" : `Passou ${kmText(-left)}` };
  return { state: left <= care.every / 10 ? "soon" : "ok", text: `${left === 1 ? "Falta" : "Faltam"} ${kmText(left)}` };
}

/** Uma linha para o Início: só o que passou ou está perto, o mais urgente primeiro */
export function bikeAlert(care: Care, km: number | null, today: string): string | null {
  const near = CARE_KINDS.map((kind) => ({ kind, ...careStatus(kind, care[kind], km, today) })).filter((s) => s.state === "soon" || s.state === "late");
  const first = near.find((s) => s.state === "late") ?? near[0];
  if (!first) return null;
  return `${CARES[first.kind].label}: ${first.text.charAt(0).toLowerCase()}${first.text.slice(1)}${near.length > 1 ? `. E mais ${near.length - 1}` : ""}`;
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
