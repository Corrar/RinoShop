import { icsEscape, icsFold, oneLine, slotTimes, utcStamp } from "@/lib/calendar-feed";
import { itemKey, type MyAgendaItem } from "@/lib/my-agenda";

/**
 * "Pôr na minha agenda": o horário do cliente no Google Agenda, no iPhone ou no Outlook. Só vai o serviço, a loja, o
 * endereço dela e a página do Vitraa: nem o nome de quem marcou, nem o de quem atende, nem a chave do pedido.
 */

/** A página que o evento abre. Pedido feito sem conta precisa da chave, que não sai daqui: abre a agenda do aparelho */
export const eventPage = (site: string, orderId: string, mine: boolean): string => (mine ? `${site}/pedido/${orderId}` : `${site}/agenda`);

const times = (i: MyAgendaItem) => (i.time ? slotTimes(`${i.day}|${i.time}`, i.minutes, i.tz) : null);
const title = (i: MyAgendaItem) => `${oneLine(i.services)} · ${oneLine(i.store.name)}`;
/** atendimento no endereço do cliente: nenhum endereço vai no evento */
const place = (i: MyAgendaItem) => (i.mode !== "DELIVERY" && i.store.address ? oneLine(`${i.store.name}, ${i.store.address}`) : null);
const details = (i: MyAgendaItem, page: string) => `${i.status === "NEW" ? "A loja ainda vai confirmar.\n" : ""}Para ver ou mudar o horário: ${page}`;

/** null = sem hora marcada */
export function customerGoogleLink(i: MyAgendaItem, page: string): string | null {
  const t = times(i);
  if (!t) return null;
  const p = new URLSearchParams({ action: "TEMPLATE", text: title(i), dates: `${t.start}/${t.end}`, details: details(i, page), ctz: i.tz });
  const where = place(i);
  if (where) p.set("location", where);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** O arquivo do evento. Remarcou e pôs de novo: o mesmo UID com SEQUENCE maior (os minutos de agora) troca o evento antigo */
export function customerIcs(i: MyAgendaItem, page: string, now = new Date()): string | null {
  const t = times(i);
  if (!t) return null;
  const where = place(i);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Vitraa//Minha agenda//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:horario-${itemKey(i).replace(/[^A-Za-z0-9_-]/g, "")}@vitraa.com.br`,
    `DTSTAMP:${utcStamp(now)}`,
    `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
    `DTSTART:${t.start}`,
    `DTEND:${t.end}`,
    `SUMMARY:${icsEscape(title(i))}`,
    `DESCRIPTION:${icsEscape(details(i, page))}`,
    ...(where ? [`LOCATION:${icsEscape(where)}`] : []),
    `URL:${page}`,
    `STATUS:${i.status === "NEW" ? "TENTATIVE" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(icsFold).join("\r\n") + "\r\n";
}
