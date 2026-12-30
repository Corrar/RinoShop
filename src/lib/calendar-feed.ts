/**
 * Agenda da loja em iCalendar (RFC 5545): os atendimentos aceitos com dia e período,
 * para o lojista assinar no Google Agenda, no iPhone ou no Outlook. Puro (sem servidor).
 */
import { orderNumber } from "./constants";
import { phone } from "./format";
import { parseSlot } from "./preferred-slot";
import { DEFAULT_SLOT_MINUTES } from "./booking";
import { DEFAULT_ZONE, ZONE_UTC_HOURS, type StoreZone } from "./store-zone";
import { NO_CHOICE, unitParts, unitTitle } from "./order-units";
import { answerText, type Answered } from "./service-questions";

export type CalendarItem = { name: string; qty: number; note: string; options: { name: string; id?: string; unit?: string }[]; units?: string[]; answers?: Answered[] };
export type CalendarOrder = {
  id: string;
  number: number | null;
  preferredSlot: string | null;
  customerName: string;
  customerPhone: string;
  address: string;
  mode: string | null;
  items: CalendarItem[];
  updatedAt: Date;
  /** hora marcada: duração do atendimento e quem atende */
  slotMinutes?: number | null;
  professionalName?: string | null;
  /** fuso da cidade da loja */
  tz?: StoreZone;
  /** loja de saúde: respostas, observação e WhatsApp do cliente ficam só no painel */
  discreet?: boolean;
};

/** Período → horas na cidade da loja (início, fim). "ANY" é dia inteiro. */
const PERIOD_HOURS = { MORNING: [8, 12], AFTERNOON: [13, 18], EVENING: [18, 21] } as const;
/** tamanho máximo do texto no link "Adicionar ao Google Agenda" */
const LINK_DETAILS_MAX = 600;

const pad = (n: number, len = 2) => String(n).padStart(len, "0");
export const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const dateStamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;

/** Texto livre dentro de uma propriedade: nada do que o cliente digitou vira outra linha */
export function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    // controles (C0, C1) e os separadores de linha Unicode: nenhum deles pode sobrar no arquivo
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, "");
}

/** Dobra a linha em pedaços de até 75 octetos (continuação começa com espaço), sem partir um caractere */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    // as linhas de continuação gastam 1 octeto com o espaço inicial
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.map((p, i) => (i ? ` ${p}` : p)).join("\r\n");
}

/** Início e fim do evento: período (ou hora marcada) em UTC, ou as datas (fim exclusivo) de um dia inteiro */
export function slotTimes(slot: string | null | undefined, minutes?: number | null, tz: StoreZone = DEFAULT_ZONE): { allDay: boolean; start: string; end: string } | null {
  const s = parseSlot(slot);
  if (!s) return null;
  const offset = ZONE_UTC_HOURS[tz];
  const [y, m, d] = s.day.split("-").map(Number);
  if (s.time !== undefined) {
    const startMin = Number(s.time.slice(0, 2)) * 60 + Number(s.time.slice(3, 5));
    const len = minutes && minutes > 0 ? minutes : DEFAULT_SLOT_MINUTES;
    const at = (min: number) => utcStamp(new Date(Date.UTC(y, m - 1, d, offset, min)));
    return { allDay: false, start: at(startMin), end: at(startMin + len) };
  }
  if (s.period === "ANY") return { allDay: true, start: dateStamp(new Date(Date.UTC(y, m - 1, d))), end: dateStamp(new Date(Date.UTC(y, m - 1, d + 1))) };
  const [from, to] = PERIOD_HOURS[s.period];
  return {
    allDay: false,
    start: utcStamp(new Date(Date.UTC(y, m - 1, d, from + offset))),
    end: utcStamp(new Date(Date.UTC(y, m - 1, d, to + offset))),
  };
}

/**
 * Texto digitado por loja ou cliente numa linha só. "<" e ">" viram aspas angulares: o Google
 * Agenda mostra HTML na descrição, e um cliente não pode plantar um link disfarçado ali.
 */
export const oneLine = (s: string) => s.replace(/</g, "‹").replace(/>/g, "›").replace(/\s+/g, " ").trim();

/** "#0012 Lavagem completa +1 — Ana" */
export function eventTitle(o: Omit<CalendarOrder, "updatedAt">): string {
  const first = o.items[0]?.name ? oneLine(o.items[0].name) : "Atendimento";
  const more = o.items.length > 1 ? ` +${o.items.length - 1}` : "";
  const who = oneLine(o.customerName);
  const pro = o.professionalName ? oneLine(o.professionalName) : "";
  return `${orderNumber(o.number)} ${first}${more}${who ? ` — ${who}` : ""}${pro ? ` · ${pro}` : ""}`.trim();
}

/** Texto do evento (linhas separadas por \n; o escape é feito na hora de montar o arquivo) */
export function eventDescription(o: Omit<CalendarOrder, "updatedAt">, panelUrl: string): string {
  const lines: string[] = [];
  for (const it of o.items) {
    const { general, units } = unitParts(it);
    const names = (options: typeof general) => options.map((x) => oneLine(x.name)).join(", ");
    lines.push(`${it.qty}x ${oneLine(it.name)}${general.length ? ` (${names(general)})` : ""}`);
    for (const u of units) lines.push(`  ${unitTitle(oneLine(u.name), it.qty)}: ${names(u.options) || NO_CHOICE}`);
    if (o.discreet) continue;
    for (const a of it.answers ?? []) lines.push(`  ${oneLine(answerText(a))}`);
    if (it.note) lines.push(`  Obs.: ${oneLine(it.note)}`);
  }
  lines.push("");
  lines.push(`Cliente: ${oneLine(o.customerName)}`);
  if (o.customerPhone && !o.discreet) lines.push(`WhatsApp: ${phone(o.customerPhone)}`);
  if (o.mode === "DELIVERY" && o.address) lines.push(`Endereço: ${oneLine(o.address)}`);
  if (o.professionalName) lines.push(`Profissional: ${oneLine(o.professionalName)}`);
  lines.push("");
  lines.push(parseSlot(o.preferredSlot)?.time ? "Horário marcado pelo cliente." : "É a preferência do cliente: confirme o dia e o horário com ele.");
  lines.push(`Pedido no Vitraa: ${panelUrl}`);
  return lines.join("\n");
}

/** O arquivo .ics inteiro (CRLF, linhas dobradas). Pedido sem dia fica de fora. */
export function buildCalendar(storeName: string, orders: CalendarOrder[], panelUrl: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE): string {
  const out: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vitraa//Agenda da loja//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(`Vitraa · ${oneLine(storeName)}`)}`,
    `X-WR-TIMEZONE:${tz}`,
    // sugere ao programa de agenda buscar de novo a cada hora
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const o of orders) {
    const t = slotTimes(o.preferredSlot, o.slotMinutes, o.tz);
    if (!t) continue;
    out.push("BEGIN:VEVENT");
    out.push(`UID:pedido-${o.id.replace(/[^A-Za-z0-9_-]/g, "")}@vitraa.com.br`);
    out.push(`DTSTAMP:${utcStamp(now)}`);
    out.push(`LAST-MODIFIED:${utcStamp(o.updatedAt)}`);
    out.push(t.allDay ? `DTSTART;VALUE=DATE:${t.start}` : `DTSTART:${t.start}`);
    out.push(t.allDay ? `DTEND;VALUE=DATE:${t.end}` : `DTEND:${t.end}`);
    out.push(`SUMMARY:${icsEscape(eventTitle(o))}`);
    out.push(`DESCRIPTION:${icsEscape(eventDescription(o, panelUrl))}`);
    if (o.mode === "DELIVERY" && o.address) out.push(`LOCATION:${icsEscape(oneLine(o.address))}`);
    out.push(`URL:${panelUrl}`);
    out.push("STATUS:CONFIRMED");
    out.push("TRANSP:OPAQUE");
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return out.map(icsFold).join("\r\n") + "\r\n";
}

/** Link que abre o Google Agenda com o evento deste pedido preenchido */
export function googleCalendarLink(o: Omit<CalendarOrder, "updatedAt">, panelUrl: string): string | null {
  const t = slotTimes(o.preferredSlot, o.slotMinutes, o.tz);
  if (!t) return null;
  // o endereço tem limite prático: pedido muito grande vai resumido, sempre com o link do painel
  const full = eventDescription(o, panelUrl);
  const details = full.length <= LINK_DETAILS_MAX ? full : `${full.slice(0, LINK_DETAILS_MAX).trimEnd()}…\n\nPedido no Vitraa: ${panelUrl}`;
  const p = new URLSearchParams({ action: "TEMPLATE", text: eventTitle(o), dates: `${t.start}/${t.end}`, details });
  if (o.mode === "DELIVERY" && o.address) p.set("location", oneLine(o.address));
  if (!t.allDay) p.set("ctz", o.tz ?? DEFAULT_ZONE);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
