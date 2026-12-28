import "server-only";
import type { Prisma } from "@prisma/client";
import { classWhen } from "./course";
import { db } from "./db";
import { emailEnabled, type sendEmail } from "./email";
import { pacedMailer, queuedMailer } from "./email-pace";
import { slotNow } from "./enrollment-access";
import { customerRow, tellCustomer, type CustomerRow } from "./enrollment-notify";
import { inBackground } from "./google-wallet-sync";
import { nextLessonReminder, remindLesson } from "./lesson-reminder";
import { parseLessonRules } from "./lesson-rules";
import { orderSlotDateText, slotDay } from "./preferred-slot";
import { MAX_DELAY_S, queueOn, SWEEP_S, sendToQueue, type Send } from "./scheduled-queue";
import { classChangeText, type ClassMoment } from "./school-pilot";
import { holdDeadlines, passSeats, takeHeldSeat, tellSeatTaken, waitingClasses } from "./seat-queue";
import { storeZone } from "./store-zone";
import { endTrial } from "./trial-ended";

/**
 * Piloto automático da escola. Cada chave está em parseLessonRules(store.lessonRules).pilot. A marca vai para o banco
 * antes do envio: cada aviso sai uma vez. Sem função nem cron novos: os lembretes de aula e o prazo da vaga guardada
 * usam a fila de scheduled-queue.ts; o resto, e o que a fila perder, é da passada da manhã (/api/cron/resumo-do-dia).
 */

/* ------------------------------ mensagens da fila ------------------------------ */

const LESSON = "aula:";
const CLASS = "turma:";
export const isSchoolMessage = (id: string) => id.startsWith(LESSON) || id.startsWith(CLASS);

/** Marca o próximo lembrete da aula. O que está mais longe fica para a passada diária do dia */
async function queueLesson(lessonId: string, now: Date, send: Send, within = MAX_DELAY_S): Promise<boolean> {
  const next = await nextLessonReminder(lessonId, now);
  const wait = next && Math.ceil((next.getTime() - now.getTime()) / 1000);
  if (!wait || wait > within) return false;
  await send(LESSON + lessonId, wait);
  return true;
}
/** A fila entrega um pouco depois do prazo: antes dele a vaga ainda é da pessoa */
const AFTER_HOLD_S = 30;
const queueClass = (classId: string, next: Date, now: Date, send: Send) => send(CLASS + classId, Math.min(MAX_DELAY_S, Math.max(0, Math.ceil((next.getTime() - now.getTime()) / 1000)) + AFTER_HOLD_S));

/**
 * A fila entregou. Nada do que está na mensagem vale: a aula pode ter mudado ou sido desmarcada, e a vaga pode já ter
 * dono. Erro sobe, para a fila tentar de novo.
 */
export async function handleSchoolMessage(id: string, now = new Date(), send: Send = sendToQueue): Promise<"sent" | "requeued" | "skipped"> {
  if (id.startsWith(CLASS)) {
    const classId = id.slice(CLASS.length);
    const { held, until } = await passSeats(classId, now);
    // as outras vagas guardadas têm a mensagem delas
    if (until) await queueClass(classId, until, now, send);
    return held ? "sent" : "skipped";
  }
  const lessonId = id.slice(LESSON.length);
  const sent = await remindLesson(lessonId, now, { retry: true });
  // na véspera ainda falta o de 2 horas antes; e a aula pode ter ido para mais tarde
  const next = await queueLesson(lessonId, now, send);
  return sent ? "sent" : next ? "requeued" : "skipped";
}

/* ------------------------------ o que acontece durante o dia ------------------------------ */

/** Nunca lança: roda depois da resposta, e a passada diária refaz */
async function quietly(name: string, job: () => Promise<unknown>): Promise<void> {
  try {
    await job();
  } catch (e) {
    console.error("piloto da escola:", name, e);
  }
}

/** Depois de marcar, trocar ou confirmar aulas: conta desde agora que a pessoa sabe delas e programa os lembretes. Quem chama: S */
export async function lessonsBooked(lessonIds: string[], now = new Date(), send: Send = sendToQueue): Promise<void> {
  const ids = [...new Set(lessonIds)];
  if (ids.length) await quietly("aulas combinadas", () => db.courseLesson.updateMany({ where: { id: { in: ids }, status: "BOOKED" }, data: { updatedAt: now } }));
  if (!queueOn(send)) return;
  for (const id of ids) await quietly("programar lembrete", () => queueLesson(id, now, send));
}

/** Abriu vaga na turma (cancelou, recusou, encerrou, aumentou as vagas): guarda para o primeiro da espera e avisa. Quem chama: S e D */
export async function seatFreed(classId: string, now = new Date(), send: Send = sendToQueue): Promise<void> {
  await quietly("vaga aberta", async () => {
    const { until } = await passSeats(classId, now);
    if (until && queueOn(send)) await queueClass(classId, until, now, send);
  });
}

/** Uma aula foi dada, faltou ou foi desmarcada: se era a última experimental, manda o convite. Quem chama: S */
export async function lessonClosed(enrollmentId: string, now = new Date()): Promise<void> {
  await quietly("fim das experimentais", () => endTrial(enrollmentId, now));
}

/** "Quero a vaga": sai da espera e vira pedido novo, esperando a escola confirmar. Fora do prazo, EnrollError */
export async function claimSeat(a: { id: string; token: string | null; viewerId: string | null }, now = new Date(), send: Send = sendToQueue): Promise<{ changed: boolean }> {
  const r = await takeHeldSeat(a, now, async (classId, until) => {
    if (queueOn(send)) await quietly("prazo da vaga", () => queueClass(classId, until, now, send));
  });
  if (r.changed) inBackground(() => tellSeatTaken(a.id));
  return r;
}

/* ------------------------------ a turma mudou ------------------------------ */

/** Aluno da turma que não tem por onde receber o aviso: a escola fala com ele */
export type ClassNotice = { enrollmentId: string; studentName: string; phone: string; /** conversa pronta para o WhatsApp */ message: string };

/** Avisos ligados neste aparelho, na conta, ou e-mail da conta */
export async function reachable(rows: CustomerRow[]): Promise<(e: CustomerRow) => boolean> {
  const users = rows.flatMap((e) => e.userId ?? []);
  const devices = new Set((await db.pushSubscription.findMany({ where: { userId: { in: users } }, distinct: ["userId"], select: { userId: true } })).map((p) => p.userId));
  return (e) => e.watches.length > 0 || (e.userId !== null && (devices.has(e.userId) || Boolean(emailEnabled() && e.user?.active && e.user.email)));
}
/** quantos por vez: a turma inteira não espera um celular lento */
const AT_ONCE = 8;

/**
 * Mudou dia, hora ou começo da turma: avisa quem estuda nela, quem espera vaga e quem tem experimental marcada nela, e
 * devolve na hora quantos vão receber (`told`) e quem não tem por onde (`notices`). `before`: como a turma era (SavedClass.before)
 */
export async function classTimeChanged(classId: string, before: ClassMoment, now = new Date()): Promise<{ told: number; notices: ClassNotice[] }> {
  const c = await db.courseClass.findUnique({ where: { id: classId }, select: { days: true, start: true, end: true, startsOn: true, store: { select: { name: true, state: true } } } });
  const nobody = { told: 0, notices: [] };
  if (!c) return nobody;
  const tz = storeZone(c.store.state);
  const today = slotDay(now, 0, tz);
  // a de hoje que já passou não é "a próxima"
  const hour = slotNow(now, tz);
  const text = classChangeText(before, { when: classWhen(c), startsOn: c.startsOn }, today);
  if (!text) return nobody;
  const people = await db.enrollment.findMany({
    where: { classId, OR: [{ kind: "ENROLL", status: { in: ["NEW", "WAITLIST", "CONFIRMED"] } }, { kind: "TRIAL", status: { in: ["NEW", "CONFIRMED"] }, lessons: { some: { status: "BOOKED", slot: { gt: hour } } } }] },
    orderBy: { studentName: "asc" },
    select: { id: true, studentName: true, guardianName: true, customerPhone: true, courseName: true, lessons: { where: { status: "BOOKED", slot: { gt: hour } }, orderBy: { slot: "asc" }, take: 1, select: { slot: true } } },
  });
  const rows = (await Promise.all(people.map((p) => customerRow(p.id)))).filter((e): e is CustomerRow => e !== null);
  const can = await reachable(rows);
  const say = (p: (typeof people)[number]) => `${text}${p.lessons[0] ? ` Sua próxima aula: ${orderSlotDateText({ preferredSlot: p.lessons[0].slot, tz })}.` : ""}`;
  const mailer = queuedMailer(2);
  // o horário no nome do aviso: voltar atrás e mudar de novo também precisa chegar
  const key = `turma-${now.getTime()}`;
  const tell = async (e: CustomerRow) => {
    const p = people.find((x) => x.id === e.id)!;
    await tellCustomer(e, { title: `Mudou o horário de ${p.courseName}`, body: `${say(p)}\n${c.store.name}`, key, everyone: true }, mailer).catch((err) => console.error("turma mudou: aviso", e.id, err));
  };
  const told = rows.filter(can);
  if (told.length)
    inBackground(async () => {
      for (let i = 0; i < told.length; i += AT_ONCE) await Promise.all(told.slice(i, i + AT_ONCE).map(tell));
    });
  const missed = new Set(rows.filter((e) => !can(e)).map((e) => e.id));
  const notices = people
    .filter((p) => missed.has(p.id))
    .map((p) => ({
      enrollmentId: p.id,
      studentName: p.studentName,
      phone: p.customerPhone,
      message: `Oi, ${(p.guardianName || p.studentName).trim().split(/\s+/)[0]}! Aqui é ${c.store.name}. O horário de ${p.courseName}${p.guardianName ? ` de ${p.studentName.trim().split(/\s+/)[0]}` : ""} mudou. ${say(p)}`,
    }));
  return { told: told.length, notices };
}

/* ------------------------------ passada da manhã ------------------------------ */

type Options = { storeIds?: string[]; send?: Send; budgetMs?: number };
type Pass = { now: Date; storeIds: string[] | undefined; send: Send; mailer: typeof sendEmail; more: () => boolean };

/** Aulas de ontem para trás que ninguém marcou: vira dada. Só na matrícula confirmada, e na escola que deixou ligado */
async function closeLessons({ now, storeIds, more }: Pass): Promise<number> {
  let closed = 0;
  let after = "";
  while (more()) {
    const rows: Prisma.CourseLessonGetPayload<{ select: { id: true; slot: true; store: { select: { state: true; lessonRules: true } } } }>[] = await db.courseLesson.findMany({
      // o dia de São Paulo é o mais adiantado; o de cada loja é conferido embaixo
      where: { id: { gt: after }, status: "BOOKED", slot: { lt: slotDay(now, 0) }, enrollment: { status: "CONFIRMED" }, store: { deletedAt: null }, ...(storeIds ? { storeId: { in: storeIds } } : {}) },
      orderBy: { id: "asc" },
      take: 500,
      select: { id: true, slot: true, store: { select: { state: true, lessonRules: true } } },
    });
    if (!rows.length) break;
    after = rows[rows.length - 1].id;
    const ids = rows.filter((l) => l.slot.slice(0, 10) < slotDay(now, 0, storeZone(l.store.state)) && parseLessonRules(l.store.lessonRules).pilot.autoDone).map((l) => l.id);
    // a escola pode estar marcando a falta neste instante
    if (ids.length) closed += (await db.courseLesson.updateMany({ where: { id: { in: ids }, status: "BOOKED" }, data: { status: "DONE" } })).count;
  }
  return closed;
}

/** Experimentais que acabaram: na última aula, ou porque o prazo passou */
async function inviteEnded({ now, storeIds, mailer, more }: Pass): Promise<number> {
  const rows = await db.enrollment.findMany({
    where: { kind: "TRIAL", status: "CONFIRMED", trialEndedAt: null, lessons: { some: { status: { in: ["DONE", "MISSED"] } }, none: { status: "BOOKED" } }, store: { deletedAt: null }, ...(storeIds ? { storeId: { in: storeIds } } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 1000,
    select: { id: true },
  });
  let ended = 0;
  for (const { id } of rows) {
    if (!more()) break;
    if (await endTrial(id, now, mailer)) ended++;
  }
  return ended;
}

async function moveQueues({ now, storeIds, send, mailer, more }: Pass): Promise<number> {
  let held = 0;
  for (const classId of await waitingClasses(storeIds)) {
    if (!more()) break;
    await quietly("fila de espera", async () => {
      const r = await passSeats(classId, now, mailer);
      held += r.held;
      // de novo pela versão do site que está no ar, como os lembretes
      if (queueOn(send)) for (const until of await holdDeadlines(classId, now)) await queueClass(classId, until, now, send);
    });
  }
  return held;
}

/** O lembrete que já está na hora sai daqui mesmo; os das próximas horas vão para a fila */
async function remindToday({ now, storeIds, send, mailer, more }: Pass): Promise<number> {
  const rows = await db.courseLesson.findMany({
    // até 3 dias: a véspera de uma aula de depois de amanhã também cai antes da próxima passada
    where: { status: "BOOKED", slot: { gte: slotDay(now, -1), lt: slotDay(now, 4) }, enrollment: { status: "CONFIRMED" }, store: { deletedAt: null }, ...(storeIds ? { storeId: { in: storeIds } } : {}) },
    orderBy: { slot: "asc" },
    take: 3000,
    select: { id: true },
  });
  let n = 0;
  for (const { id } of rows) {
    if (!more()) break;
    await quietly("lembrete de aula", async () => {
      const sent = await remindLesson(id, now, { mailer });
      const queued = queueOn(send) && (await queueLesson(id, now, send, SWEEP_S));
      if (sent || queued) n++;
    });
  }
  return n;
}

/** Recusou, cancelou ou terminou: quando a pessoa pode não fica guardado (rede de proteção de FORGET_SCHEDULE) */
const forgetClosed = () =>
  db.$executeRaw`
    UPDATE "Enrollment" SET "availability" = NULL, "perWeek" = NULL, "availabilityNote" = '', "askedAt" = NULL, "offers" = NULL, "offersAt" = NULL, "holdUntil" = NULL
    WHERE "status" IN ('DECLINED', 'CANCELLED', 'DONE') AND ("availability" IS NOT NULL OR "perWeek" IS NOT NULL OR "availabilityNote" <> '' OR "askedAt" IS NOT NULL OR "offers" IS NOT NULL OR "holdUntil" IS NOT NULL)`;

/** Passada diária (dentro de uma que já existe): encerra as aulas de ontem, passa a vez na fila, convites e lembretes do dia */
export async function runLessonPilot(now = new Date(), { storeIds, send = sendToQueue, budgetMs = 40_000 }: Options = {}): Promise<{ closed: number; held: number; invited: number; reminders: number }> {
  const started = Date.now();
  const pass: Pass = { now, storeIds, send, mailer: pacedMailer(), more: () => Date.now() - started < budgetMs };
  const out = { closed: 0, held: 0, invited: 0, reminders: 0 };
  // os lembretes têm hora: vão primeiro. Uma parte que falha não segura as outras
  await quietly("lembretes", async () => void (out.reminders = await remindToday(pass)));
  await quietly("aulas de ontem", async () => void (out.closed = await closeLessons(pass)));
  await quietly("convites", async () => void (out.invited = await inviteEnded(pass)));
  await quietly("filas", async () => void (out.held = await moveQueues(pass)));
  await quietly("dados de pedido encerrado", forgetClosed);
  return out;
}
