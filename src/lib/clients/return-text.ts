import { addDays, diffDays, WEEK_HEAD, weekdayOf } from "@/lib/calendar-grid";
import { firstName, helloName } from "@/lib/first-name";
import { slotText } from "@/lib/preferred-slot";
import { whenText } from "./forms";

/** O que a tela e o WhatsApp dizem sobre o retorno. Puro. As mensagens nunca dizem do que se trata */

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "qui, 29 de jan às 09:00", "hoje às 09:00" */
export function shortSlot(slot: string, today: string): string {
  const [day, time] = slot.split("|");
  const near = ["hoje", "amanhã"][diffDays(today, day)];
  return `${near ?? `${WEEK_HEAD[weekdayOf(day)].short.toLowerCase()}, ${Number(day.slice(8))} de ${MONTHS[Number(day.slice(5, 7)) - 1]}`} às ${time}`;
}

/** Já foi chamado por este retorno, ou há pouco pelo acompanhamento que está acabando? O chamado antigo não conta */
export function calledText(r: { returnOn: string | null; calledOn?: string | null; plan?: unknown }, today: string): string | null {
  const since = r.plan ? addDays(today, -30) : r.returnOn;
  if (!r.calledOn || !since || r.calledOn < since) return null;
  const when = whenText(r.calledOn, today);
  return `Chamado ${["hoje", "ontem"].includes(when) ? when : `há ${diffDays(r.calledOn, today)} dias`}`;
}

/** Com quem se fala. `of`: o número é do responsável, e a consulta é desta pessoa */
export type Contact = { name: string; phone: string; of?: string };

export function contactOf(c: { name: string; phone: string }, guardian: { name: string; phone: string } | null): Contact | null {
  if (c.phone) return { name: c.name, phone: c.phone };
  return guardian?.phone ? { ...guardian, of: c.name } : null;
}

const whose = (c: Contact) => {
  const first = c.of && firstName(c.of);
  return first ? ` de ${first}` : "";
};

/** `link`: a página da loja, quando dá para marcar por ela */
export const backMessage = (c: Contact, link: string | null): string =>
  `${helloName(c.name)} Já está na hora de marcar o próximo horário${whose(c)}. ${link ? `Escolha o melhor dia aqui: ${link}` : "Qual dia fica bom?"}`;

/** Todas as que vêm, uma por linha. Quem manda é a loja, pelo botão da ficha */
export const datesMessage = (c: Contact, slots: readonly string[]): string =>
  slots.length === 1
    ? markedMessage(c, slots[0])
    : [`${helloName(c.name)} ${c.of ? `Os próximos horários${whose(c)}` : "Seus próximos horários"} estão marcados:`, ...slots.map((s) => `• ${slotText(s, new Date(0))}`), "Se precisar mudar, é só avisar."].join("\n");

/** Sempre com a data: a mensagem pode ser lida no dia seguinte */
export const markedMessage = (c: Contact, slot: string): string =>
  `${helloName(c.name)} ${c.of ? `O horário${whose(c)}` : "Seu horário"} ficou marcado: ${slotText(slot, new Date(0))}. Se precisar mudar, é só avisar.`;
