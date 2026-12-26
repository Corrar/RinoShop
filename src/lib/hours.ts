import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { safeJson } from "./utils";

/** { "0": [["08:00","12:00"],["14:00","18:00"]], "1": [...] }  0 = domingo */
export type OpeningHours = Record<string, [string, string][]>;

export function parseHours(raw: string | null | undefined): OpeningHours {
  return safeJson<OpeningHours>(raw, {});
}

/** O lojista desligou os sete dias: a loja está fechada (diferente de {}, que é horário não informado) */
export const CLOSED_WEEK: OpeningHours = { "0": [], "1": [], "2": [], "3": [], "4": [], "5": [], "6": [] };

/** Fechada todos os dias: não há quando atender, então não entra pedido, nem agendado nem encomenda */
export function neverOpens(hours: OpeningHours | string | null | undefined): boolean {
  const days = Object.values(typeof hours === "object" && hours ? hours : parseHours(hours));
  return days.length === 7 && days.every((slots) => !slots?.length);
}

/** Dia da semana (0 = domingo) e minutos do dia no relógio da cidade da loja */
export function zonedClock(at = new Date(), tz: StoreZone = DEFAULT_ZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
  return { day, minutes: h * 60 + m };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export type OpenState = { open: boolean; label: string };

export const NO_HOURS_LABEL = "Horário não informado";

/** Fechada pelo horário cadastrado (loja sem horário não conta como fechada para pedidos) */
export const closedByHours = (s: { open: boolean; openLabel: string }) => !s.open && s.openLabel !== NO_HOURS_LABEL;

/** A loja não informou o horário: não dá para dizer que está fechada (nem aberta) */
export const unknownHours = (s: { open: boolean; openLabel: string }) => !s.open && s.openLabel === NO_HOURS_LABEL;

/** Linha de horário da página da loja: a pausa vale também para quem não informou o horário; fechada tem o aviso dela */
export const hoursRow = (s: { open: boolean; openLabel: string; acceptingOrders: boolean; garage?: boolean }) =>
  !s.acceptingOrders && !s.garage && !closedByHours(s) ? "paused" : s.open ? "open" : "other";

/** Depois de "Aberta agora": "até 22:00" ou "24 horas", sem repetir o "Aberto" do rótulo */
export const untilText = (openLabel: string) => openLabel.replace(/^Aberto /, "");

/** Aberta e recebendo pedidos: é o que "aberta agora" quer dizer nas listas (a loja pode pausar os pedidos) */
export const openNow = (s: { open: boolean; paused?: boolean }) => s.open && !s.paused;

/** "Aberta" | "Pedidos pausados" | "Fechada" | "Horário não informado" (rótulo curto das listas) */
export const openWord = (s: { open: boolean; openLabel: string; paused?: boolean }) =>
  s.paused && !closedByHours(s) ? "Pedidos pausados" : s.open ? "Aberta" : unknownHours(s) ? "Horário não informado" : "Fechada";

/** Abertas, sem horário informado, com os pedidos pausados e fechadas pelo horário (cada grupo na ordem em que veio) */
export function groupByOpen<T extends { open: boolean; openLabel: string; paused?: boolean }>(stores: readonly T[]) {
  return {
    open: stores.filter(openNow),
    unknown: stores.filter((s) => unknownHours(s) && !s.paused),
    paused: stores.filter((s) => s.paused && !closedByHours(s)),
    closed: stores.filter(closedByHours),
  };
}

export function openState(raw: string | null | undefined, at = new Date(), tz: StoreZone = DEFAULT_ZONE): OpenState {
  const hours = parseHours(raw);
  if (Object.keys(hours).length === 0) return { open: false, label: NO_HOURS_LABEL };
  const { day, minutes } = zonedClock(at, tz);
  const today = hours[String(day)] ?? [];
  // turno de ontem que atravessou a meia-noite (ex.: sex 18:00–02:00, agora é sáb 01:00)
  for (const [a, b] of hours[String((day + 6) % 7)] ?? []) {
    const start = toMin(a);
    const end = toMin(b);
    if (end <= start && minutes < end) return { open: true, label: `Aberto até ${b}` };
  }
  for (const [a, b] of today) {
    if (a === b) return { open: true, label: "Aberto 24 horas" };
    const start = toMin(a);
    let end = toMin(b);
    if (end <= start) end += 24 * 60; // vira a madrugada
    if (minutes >= start && minutes < end) return { open: true, label: `Aberto até ${b}` };
  }
  // ainda abre hoje?
  const later = today.find(([a]) => toMin(a) > minutes);
  if (later) return { open: false, label: `Abre hoje às ${later[0]}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const slots = hours[String(d)];
    if (slots?.length) {
      const name = i === 1 ? "amanhã" : ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d];
      return { open: false, label: `Abre ${name} às ${slots[0][0]}` };
    }
  }
  return { open: false, label: "Sem previsão para abrir" };
}
