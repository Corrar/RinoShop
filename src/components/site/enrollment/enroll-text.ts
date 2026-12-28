import { enrollStatusText, isLiveEnrollment, type LessonStatus } from "@/lib/enrollment";
import type { EnrollmentSnapshot } from "@/lib/enrollments";
import type { TrialUse } from "@/lib/lesson-rules";
import { minutesNow, parseSlot, slotDay, slotPassed, slotText } from "@/lib/preferred-slot";
import { fromMinutes } from "@/lib/booking";
import type { StoreZone } from "@/lib/store-zone";

/* Textos e contas do acompanhamento da matrícula. Puro, sem tela. */

type Lessonish = { slot: string; status: LessonStatus };

/** As que ainda vêm, da mais próxima; as que já começaram, da mais recente. Desmarcada não aparece */
export function splitLessons<T extends Lessonish>(lessons: readonly T[], now: Date, tz: StoreZone): { next: T[]; past: T[] } {
  const passed = (l: T) => {
    const s = parseSlot(l.slot);
    return l.status !== "BOOKED" || !s || slotPassed(s, now, tz);
  };
  const kept = lessons.filter((l) => l.status !== "CANCELLED").sort((a, b) => a.slot.localeCompare(b.slot));
  return { next: kept.filter((l) => !passed(l)), past: kept.filter(passed).reverse() };
}

export const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** "Quinta, 31/12, às 19:00 · com Bia · 1h" */
export const lessonText = (l: { slot: string | null; minutes?: number | null; professionalName?: string | null }, now: Date, tz: StoreZone) =>
  capital(slotText(l.slot, now, { minutes: l.minutes, professional: l.professionalName, tz }));

/** O que cada situação quer dizer para quem pediu */
export function enrollStatusHint(e: Pick<EnrollmentSnapshot, "kind" | "status" | "cancelledBy" | "waitPos">, storeName: string, gone: boolean): string {
  const trial = e.kind === "TRIAL";
  switch (e.status) {
    case "NEW":
      return gone ? "A escola saiu do Vitraa e não vai responder por aqui." : `${storeName} já recebeu seu pedido. A resposta aparece aqui.`;
    case "WAITLIST": {
      if (gone) return "A escola saiu do Vitraa e não vai responder por aqui.";
      const place = !e.waitPos ? "" : e.waitPos === 1 ? "Você é a primeira pessoa da fila. " : `Você está no ${e.waitPos}º lugar da fila. `;
      return `${place}Se abrir uma vaga, a escola chama você.`;
    }
    case "CONFIRMED":
      if (gone) return "A escola saiu do Vitraa. Fale direto com ela.";
      return trial ? "É só aparecer no dia e na hora marcados." : "Combine o começo e o pagamento direto com a escola.";
    case "DECLINED":
      return trial ? "Desta vez a escola não pode dar esta aula." : "Desta vez a escola não pode aceitar a matrícula.";
    case "CANCELLED":
      return e.cancelledBy === "STORE" ? "Se tiver dúvida, fale com a escola." : trial ? "Você cancelou esta aula." : "Você cancelou este pedido. Se mudar de ideia, peça de novo.";
    case "DONE":
      return trial ? "Gostou? Peça sua matrícula na página do curso." : "Obrigado por estudar aqui. Para voltar, peça uma nova matrícula.";
  }
}

/** Título e explicação da situação, contando as aulas marcadas, pedidas e feitas */
export function trackedText(e: Pick<EnrollmentSnapshot, "kind" | "status" | "cancelledBy" | "waitPos" | "schedule">, storeName: string, gone: boolean): { title: string; hint: string } {
  const plain = { title: enrollStatusText(e), hint: enrollStatusHint(e, storeName, gone) };
  const s = e.schedule;
  if (!s || gone || e.kind !== "TRIAL") return plain;
  const one = s.trial?.total === 1;
  if (s.offers.length && isLiveEnrollment(e.status)) return { title: "Escolha seu horário", hint: "A escola mandou os horários que tem." };
  if (e.status === "NEW" && s.lessons.length > 0) return { ...plain, hint: `${storeName} vai confirmar ${one ? "a aula" : "as aulas"}. A resposta aparece aqui.` };
  if (e.status !== "CONFIRMED") return plain;
  if (s.trial?.booked) return { title: s.trial.booked > 1 ? "Aulas confirmadas" : "Aula confirmada", hint: "É só aparecer no dia e na hora." };
  if (s.askedAt) return { title: "Esperando a escola marcar", hint: "A resposta aparece aqui." };
  if (lessonsDone(s.trial)) return { title: one ? "Aula concluída" : "Aulas concluídas", hint: "Se tiver dúvida, fale com a escola." };
  return s.toBook > 0 ? { title: one ? "Marque sua aula" : "Marque suas aulas", hint: "Escolha os dias que servem para você." } : { title: "Experimental encerrada", hint: "Fale com a escola para continuar." };
}

/** Prazo para desmarcar pelo app */
export const cancelRuleText = (changeHours: number | null) =>
  changeHours ? `Dá para desmarcar até ${changeHours} ${changeHours === 1 ? "hora" : "horas"} antes.` : "Para desmarcar, fale com a escola.";

/* ------------------------------ experimentais, opções e vaga guardada ------------------------------ */

/** Acabaram as experimentais e pelo menos uma foi dada: hora do convite para a matrícula */
export const lessonsDone = (t: TrialUse | null): boolean => t !== null && t.done > 0 && t.booked === 0 && t.left === 0;

/** Quanto falta: "2 dias", "22 h", "1 h 20 min", "5 min" (null = já passou) */
export function countdown(until: string, now: Date): string | null {
  const min = Math.floor((Date.parse(until) - now.getTime()) / 60_000);
  if (!(min > 0)) return null;
  const h = Math.floor(min / 60);
  if (h >= 48) return `${Math.floor(h / 24)} dias`;
  if (h >= 6) return `${h} h`;
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`;
}

/** "amanhã, às 14:30", no relógio da escola */
export function holdText(until: string, now: Date, tz: StoreZone): string {
  const at = new Date(until);
  return slotText(`${slotDay(at, 0, tz)}|${fromMinutes(minutesNow(at, tz))}`, now, { tz });
}

export type RowState = { text: string; /** act: espera a pessoa. good: em dia. wait: espera a escola. no: não deu */ tone: "act" | "good" | "wait" | "no" | "off" };

/** A situação em uma linha, para Pedidos e a Atividade do Perfil. O que espera a pessoa vem antes */
export function rowState(e: { kind: string; status: string; cancelledBy?: string | null; hold?: boolean; offers?: boolean; asked?: boolean; trial?: TrialUse | null }): RowState {
  const text = enrollStatusText(e);
  if (!isLiveEnrollment(e.status)) return { text, tone: e.status === "DECLINED" ? "no" : "off" };
  if (e.status === "WAITLIST") return e.hold ? { text: "Abriu uma vaga para você", tone: "act" } : { text, tone: "wait" };
  if (e.offers) return { text: "Escolha seu horário", tone: "act" };
  if (e.status === "NEW" || e.asked) return { text: "Esperando a escola", tone: "wait" };
  const t = e.trial;
  if (t && lessonsDone(t)) return { text: "Aulas concluídas", tone: "good" };
  if (t && t.total > 1) return { text: t.done ? `${t.done} de ${t.total} aulas` : t.booked ? "Aulas confirmadas" : "Marque suas aulas", tone: t.done || t.booked ? "good" : "act" };
  return { text, tone: "good" };
}
