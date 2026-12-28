import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { sendEmail } from "./email";
import { lessonCancelable } from "./enrollment";
import { customerRow, tellCustomer } from "./enrollment-notify";
import { parseLessonRules } from "./lesson-rules";
import { bookingOf } from "./orders";
import { slotInstant } from "./scheduled-order";
import { dueSlotReminder, nextSlotReminder } from "./slot-change";
import { slotSoonText } from "./slot-reminder";
import { storeZone } from "./store-zone";

/**
 * Lembrete de aula para o aluno, na véspera e 2 horas antes: as mesmas contas do horário marcado (slot-change.ts).
 * Tudo é lido na hora de avisar: a aula pode ter mudado ou sido desmarcada depois de a mensagem ir para a fila.
 */

const select = {
  id: true,
  slot: true,
  minutes: true,
  status: true,
  professionalName: true,
  dayRemindedAt: true,
  hourRemindedAt: true,
  updatedAt: true,
  enrollmentId: true,
  enrollment: { select: { status: true, courseName: true, studentName: true } },
  store: { select: { state: true, deletedAt: true, lessonRules: true, offersServices: true, booking: true, category: { select: { slug: true } } } },
} satisfies Prisma.CourseLessonSelect;
type Row = Prisma.CourseLessonGetPayload<{ select: typeof select }>;
const load = (id: string) => db.courseLesson.findUnique({ where: { id }, select });

/** A aula como o relógio dos lembretes lê; null = não lembra (não confirmada, escola que desligou ou saiu) */
function slotted(l: Row) {
  if (l.status !== "BOOKED" || l.enrollment.status !== "CONFIRMED" || l.store.deletedAt || !parseLessonRules(l.store.lessonRules).pilot.remind) return null;
  // marcada, trocada ou confirmada (lessonsBooked) agora há pouco: a pessoa acabou de saber
  return { status: "ACCEPTED", preferredSlot: l.slot, slotMinutes: l.minutes, acceptedAt: l.updatedAt, slotDayRemindedAt: l.dayRemindedAt, slotHourRemindedAt: l.hourRemindedAt, tz: storeZone(l.store.state) };
}

/** Quando avisar de novo desta aula; null = não tem mais o que avisar */
export async function nextLessonReminder(lessonId: string, now = new Date()): Promise<Date | null> {
  const l = await load(lessonId);
  const s = l && slotted(l);
  return s ? nextSlotReminder(s, now) : null;
}

/**
 * Manda o lembrete que está na hora. A marca vai antes do envio, e só se a aula ainda for no mesmo horário: duas
 * mensagens juntas avisam uma vez. Se nada chegou, a marca sai; com `retry`, a falha sobe para a fila tentar de novo.
 */
export async function remindLesson(lessonId: string, now = new Date(), { retry = false, mailer = sendEmail } = {}): Promise<boolean> {
  const l = await load(lessonId);
  const s = l && slotted(l);
  const kind = s && dueSlotReminder(s, now);
  if (!l || !kind) return false;
  const mark = kind === "day" ? "dayRemindedAt" : "hourRemindedAt";
  // `updatedAt` diz desde quando a pessoa sabe da aula: a marca não pode mexer nele
  const keep = { updatedAt: l.updatedAt };
  const mine = await db.courseLesson.updateMany({ where: { id: l.id, slot: l.slot, status: "BOOKED", [mark]: null }, data: { [mark]: now, ...keep } });
  if (!mine.count) return false;
  const unmark = () => db.courseLesson.updateMany({ where: { id: l.id, slot: l.slot, [mark]: now }, data: { [mark]: null, ...keep } });
  try {
    const e = await customerRow(l.enrollmentId);
    if (!e) return false;
    const left = Math.max(60, Math.floor((slotInstant(l.slot, s.tz)!.getTime() - now.getTime()) / 1000));
    const about = `${l.enrollment.studentName.trim().split(/\s+/)[0]}: ${l.enrollment.courseName}${l.professionalName ? ` com ${l.professionalName}` : ""}.`;
    const told = await tellCustomer(
      e,
      {
        title: `${slotSoonText(l.slot, now, s.tz)} · ${e.store.name}`,
        body: `${about}${lessonCancelable(l, bookingOf(l.store).changeHours, now, s.tz) ? "\nNão vai poder ir? Toque para avisar." : ""}`,
        button: "Ver minha aula",
        key: `lembra-${kind}-${l.id}-${l.slot}`,
        tag: `lembra-${l.id}`,
        // depois da hora da aula o lembrete não serve para nada
        ttl: Math.min(left, kind === "day" ? 12 * 3600 : 2 * 3600),
      },
      mailer,
    );
    if (told === "sent") return true;
    await unmark();
    if (told === "failed" && retry) throw new Error("lembrete de aula: nenhum aviso saiu");
    return false;
  } catch (e) {
    await unmark();
    throw e;
  }
}
