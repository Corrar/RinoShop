import "server-only";
import { db } from "./db";
import { buttonEmail, emailEnabled, sendEmail } from "./email";
import { pacedMailer } from "./email-pace";
import { emailProofSelect, mailPath } from "./email-proof";
import { enrollHref, enrollPanelUrl, enrollStatusText } from "./enrollment";
import { enrollToken } from "./enrollments";
import { parseOffers } from "./lesson-context";
import { parseAvailability } from "./lesson-rules";
import { askText, lessonsText } from "./lesson-text";
import { orderSlotDateText, parseSlot, slotPassed, slotText } from "./preferred-slot";
import { deliverPush, sendPushToDesk, sendPushToUser, type DeliveryOptions, type PushPayload } from "./push";
import { rateLimit, resetRateLimit } from "./rate-limit";
import { siteUrl } from "./site";
import { storeZone } from "./store-zone";

/**
 * Avisos de matrícula e aula experimental, no jeito do orçamento (quote-notify.ts). Nenhum lança: o pedido já está
 * gravado. O e-mail à escola leva só o primeiro nome do aluno; telefone e responsável ficam no app.
 */

/** não é urgente como um pedido na cozinha: com o celular desligado, o aviso espera */
const LATER: DeliveryOptions = { ttl: 12 * 3600 };
const EMAILS_PER_HOUR = 20;
const CUSTOMER_EMAILS_DAY = 4;
const CUSTOMER_EMAILS_PER_HOUR = 60;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "Uma pessoa";
/** um por matrícula: dois pedidos não se substituem na tela do celular */
const tagOf = (id: string) => `mat-${id}`;

const deskSelect = {
  id: true,
  kind: true,
  status: true,
  cancelledBy: true,
  courseName: true,
  classText: true,
  studentName: true,
  askedAt: true,
  availability: true,
  perWeek: true,
  availabilityNote: true,
  lessonsTotal: true,
  lessons: { orderBy: { slot: "asc" }, select: { slot: true, status: true, professionalName: true } },
  storeId: true,
  store: { select: { name: true, state: true, owner: { select: { email: true, active: true } } } },
} as const;
export const deskEnrollment = (id: string) => db.enrollment.findUnique({ where: { id }, select: deskSelect });
type DeskEnrollment = NonNullable<Awaited<ReturnType<typeof deskEnrollment>>>;

/** "failed": podia ter chegado e não chegou, vale tentar de novo. "none": não há por onde avisar, ou o e-mail já foi */
export type Told = "sent" | "failed" | "none";

/** Push para dono e atendentes; se não chegou a nenhum aparelho, e-mail ao dono (um por matrícula e assunto) */
export async function tellDesk(e: DeskEnrollment, kind: string, push: Pick<PushPayload, "title" | "body">, mail: { title: string; intro: string; button: string }, mailer = sendEmail): Promise<Told> {
  const url = enrollPanelUrl(e.id);
  const { sent, errors } = await sendPushToDesk(e.storeId, { ...push, url, tag: tagOf(e.id) }, LATER).catch((err) => {
    console.error("matrícula: push da escola", err);
    return { sent: 0, errors: 1 };
  });
  if (sent) return "sent";
  if (!e.store.owner.active || !e.store.owner.email || !emailEnabled()) return errors ? "failed" : "none";
  const once = `enroll-email-once:${kind}:${e.id}`;
  if (!(await rateLimit(once, 1, 7 * 86_400)).ok) return "none";
  const m = buttonEmail({
    eyebrow: e.store.name,
    ...mail,
    url: `${siteUrl()}${url}`,
    outro: "Dica: ligue os avisos no início do painel para saber de cada pedido na hora, mesmo com a tela apagada.",
  });
  const subject = `${mail.title} · ${e.store.name}`.replace(/\s+/g, " ").slice(0, 150);
  const allowed = (await rateLimit(`enroll-email:${e.storeId}`, EMAILS_PER_HOUR, 3600)).ok;
  const mailed = allowed && (await mailer(e.store.owner.email, subject, m.html, m.text, `matricula-${kind}-${e.id}`));
  if (!mailed) await resetRateLimit(once);
  return mailed ? "sent" : "failed";
}

type WithLessons = Pick<DeskEnrollment, "lessonsTotal" | "lessons"> & { store: { state: string } };
/** As que ainda vêm, em uma linha ("" = nenhuma marcada) */
function comingText(e: WithLessons): string {
  const [now, tz] = [new Date(), storeZone(e.store.state)];
  return lessonsText(e.lessons.filter((l) => l.status === "BOOKED" && !slotPassed(parseSlot(l.slot)!, now, tz)));
}
/** "aula experimental" ou "aulas experimentais" */
const trialName = (e: Pick<WithLessons, "lessonsTotal">) => ((e.lessonsTotal ?? 1) > 1 ? "aulas experimentais" : "aula experimental");
const upper = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** Pedido novo (matrícula, espera ou experimental): avisa a escola */
export async function notifyNewEnrollment(id: string) {
  try {
    const e = await deskEnrollment(id);
    if (!e || !["NEW", "WAITLIST", "CONFIRMED"].includes(e.status)) return;
    const trial = e.kind === "TRIAL";
    const booked = trial && e.status === "CONFIRMED";
    const name = trialName(e);
    const title = trial ? (booked ? `${upper(name)} marcada${name.startsWith("aulas") ? "s" : ""}` : `Pedido de ${name}`) : e.status === "WAITLIST" ? "Entrou na lista de espera" : "Pedido de matrícula";
    const lessons = trial ? comingText(e) : "";
    // só disse quando pode: a sugestão já está montada no painel
    const asked = trial && !lessons && e.askedAt ? askText({ ...e, availability: parseAvailability(e.availability) }) : "";
    const detail = trial ? lessons || asked : e.classText;
    const call = asked ? "\nToque para ver a sugestão pronta." : e.status === "NEW" ? "\nToque para responder." : "";
    await tellDesk(
      e,
      "novo",
      { title: `${title} · ${e.store.name}`, body: `${e.studentName}: ${e.courseName}${detail ? `\n${detail}` : ""}${call}` },
      {
        title,
        intro: `${firstName(e.studentName)} ${trial ? `${booked ? "marcou" : "pediu"} ${name}` : e.status === "WAITLIST" ? "entrou na lista de espera" : "quer fazer matrícula"} em ${e.courseName} pelo Vitraa.${asked ? " A sugestão de horários já está montada: confira e confirme." : detail ? ` ${upper(detail)}.` : ""}`,
        button: asked ? "Ver a sugestão" : e.status === "NEW" ? "Ver e responder" : "Abrir no painel",
      },
    );
  } catch (err) {
    console.error("matrícula: aviso de pedido novo", err);
  }
}

/** O aluno desistiu: abre vaga ou horário. Se não chegou a nenhum aparelho, vai por e-mail */
export async function notifyEnrollmentCancelled(id: string) {
  try {
    const e = await deskEnrollment(id);
    if (!e || e.status !== "CANCELLED" || e.cancelledBy !== "CUSTOMER") return;
    const trial = e.kind === "TRIAL";
    const title = trial ? "Pedido de experimental cancelado" : "Pedido de matrícula cancelado";
    const detail = !trial ? e.classText : e.lessons.some((l) => l.status === "CANCELLED") ? "os horários das aulas" : "";
    await tellDesk(
      e,
      "cancelado",
      { title: `${title} · ${e.store.name}`, body: `${e.studentName}: ${e.courseName}${trial ? (detail ? "\nOs horários das aulas ficaram livres." : "") : detail ? `\n${detail}` : ""}` },
      { title, intro: `${firstName(e.studentName)} cancelou o pedido em ${e.courseName}.${trial ? (detail ? " Os horários das aulas ficaram livres." : "") : detail ? ` Ficou livre: ${detail}.` : ""}`, button: "Abrir no painel" },
    );
  } catch (err) {
    console.error("matrícula: aviso de cancelamento", err);
  }
}

/** O aluno desmarcou uma aula: só o aviso no aparelho, sem ficar preso na tela */
export async function notifyLessonCancelled(lessonId: string) {
  try {
    const l = await db.courseLesson.findUnique({
      where: { id: lessonId },
      select: { slot: true, minutes: true, professionalName: true, status: true, enrollmentId: true, storeId: true, store: { select: { name: true, state: true } }, enrollment: { select: { studentName: true, courseName: true } } },
    });
    if (l?.status !== "CANCELLED") return;
    await sendPushToDesk(
      l.storeId,
      {
        title: `Aula desmarcada · ${l.store.name}`,
        body: `${l.enrollment.studentName}: ${slotText(l.slot, new Date(), { minutes: l.minutes, professional: l.professionalName, tz: storeZone(l.store.state) })}`,
        url: enrollPanelUrl(l.enrollmentId),
        tag: `aula-${lessonId}`,
        quiet: true,
      },
      LATER,
    );
  } catch (err) {
    console.error("matrícula: aviso de aula", err);
  }
}

const customerSelect = {
  id: true,
  kind: true,
  status: true,
  cancelledBy: true,
  courseName: true,
  classText: true,
  lessonsTotal: true,
  lessons: { orderBy: { slot: "asc" }, select: { slot: true, status: true, professionalName: true } },
  reply: true,
  idemKey: true,
  answeredAt: true,
  userId: true,
  storeId: true,
  user: { select: { ...emailProofSelect, active: true } },
  store: { select: { name: true, state: true, deletedAt: true } },
  watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
} as const;
export const customerRow = (id: string) => db.enrollment.findUnique({ where: { id }, select: customerSelect });
export type CustomerRow = NonNullable<Awaited<ReturnType<typeof customerRow>>>;

type CustomerNews = {
  title: string;
  body: string;
  button?: string;
  path?: string;
  /** o mesmo assunto não repete o e-mail */
  key: string;
  closed?: boolean;
  /** segundos que o aviso espera o celular ligar (padrão: 12 h) */
  ttl?: number;
  /** não ocupa o lugar do aviso anterior da matrícula na tela */
  tag?: string;
  /** a turma inteira precisa saber: não para no teto de e-mails da escola por hora */
  everyone?: boolean;
};
/** Aparelhos desta matrícula; com conta, os da conta; por último, o e-mail da conta. Diz se chegou */
export async function tellCustomer(e: CustomerRow, news: CustomerNews, mailer = sendEmail): Promise<Told> {
  const url = news.path ?? enrollHref(e.id, enrollToken(e.idemKey));
  const payload: PushPayload = { title: news.title, body: news.body, url, tag: news.tag ?? tagOf(e.id), quiet: true };
  const options = news.ttl ? { ttl: news.ttl } : LATER;
  const seen = e.watches.map((w) => w.endpoint);
  const { sent, dead, errors } = e.watches.length ? await deliverPush(e.watches, payload, options) : { sent: 0, dead: [], errors: 0 };
  if (dead.length) await db.enrollmentWatch.deleteMany({ where: { id: { in: dead } } });
  if (news.closed) await db.enrollmentWatch.deleteMany({ where: { enrollmentId: e.id } });
  if (sent) return "sent";
  const missed: Told = errors ? "failed" : "none";
  if (!e.userId) return missed;
  const others = await db.pushSubscription.count({ where: { userId: e.userId, endpoint: { notIn: seen } } });
  const more = others ? await sendPushToUser(e.userId, payload, options) : { sent: 0, errors: 0 };
  if (more.sent) return "sent";
  if (!e.user?.active || !e.user.email || !emailEnabled()) return more.errors ? "failed" : missed;
  if (!(await rateLimit(`enroll-answer-email:${e.id}`, CUSTOMER_EMAILS_DAY, 86_400)).ok) return "none";
  // loja que saiu do app encerra todos de uma vez: aí cada pessoa precisa saber
  if (!e.store.deletedAt && !news.everyone && !(await rateLimit(`enroll-answer-email:store:${e.storeId}`, CUSTOMER_EMAILS_PER_HOUR, 3600)).ok) return "none";
  const m = buttonEmail({
    eyebrow: e.store.name,
    title: news.title,
    intro: news.body.replace(/\n/g, " "),
    button: news.button ?? "Abrir no Vitraa",
    url: `${siteUrl()}${mailPath(e.user, url)}`,
    outro: "Você recebeu este e-mail porque pediu matrícula ou aula experimental pelo Vitraa.",
  });
  return (await mailer(e.user.email, news.title.replace(/\s+/g, " ").slice(0, 150), m.html, m.text, `matricula-resposta-${e.id}-${news.key}`)) ? "sent" : "failed";
}

/** O que a escola fez, como a pessoa lê */
function answerNews(e: CustomerRow): { title: string; body: string } | null {
  const school = e.store.name;
  const trial = e.kind === "TRIAL";
  const several = (e.lessonsTotal ?? 1) > 1;
  const about = [e.courseName, trial ? comingText(e) : e.classText].filter(Boolean).join(" · ");
  const say = e.reply ? `\n${e.reply}` : "";
  switch (e.status) {
    case "CONFIRMED":
      return { title: trial ? `${school} confirmou ${several ? "suas aulas experimentais" : "sua aula experimental"}` : `${school} confirmou sua matrícula`, body: `${about}${say}` };
    // só volta a NEW quem a escola chamou da espera
    case "NEW":
      return e.answeredAt ? { title: `Abriu uma vaga em ${e.courseName}`, body: `${school} vai confirmar sua matrícula.${e.classText ? `\n${e.classText}` : ""}${say}` } : null;
    case "DECLINED":
      return { title: trial ? `${school} não vai poder dar ${several ? "estas aulas" : "esta aula"}` : `${school} não vai atender este pedido`, body: `${about}${say}` };
    case "CANCELLED":
      return e.cancelledBy === "STORE" ? { title: `${school} cancelou ${trial ? (several ? "as aulas experimentais" : "a aula experimental") : "sua matrícula"}`, body: `${about}${say}` } : null;
    case "DONE":
      return { title: `${enrollStatusText(e)} · ${school}`, body: `${about}${say}` };
    default:
      return null;
  }
}

/** A escola respondeu, chamou da espera ou encerrou: avisa a pessoa. Quem avisa várias seguidas passa o `mailer` com folga */
export async function notifyEnrollmentCustomer(id: string, mailer = sendEmail) {
  try {
    const e = await customerRow(id);
    const news = e && answerNews(e);
    if (!news) return;
    await tellCustomer(e, { ...news, key: `${e.answeredAt?.getTime() ?? 0}-${e.status}`, closed: ["DECLINED", "CANCELLED", "DONE"].includes(e.status) }, mailer);
  } catch (err) {
    console.error("matrícula: aviso à pessoa", err);
  }
}

/** A escola desmarcou uma aula */
export async function notifyLessonDropped(lessonId: string) {
  try {
    const l = await db.courseLesson.findUnique({ where: { id: lessonId }, select: { slot: true, minutes: true, professionalName: true, status: true, enrollmentId: true } });
    const e = l?.status === "CANCELLED" ? await customerRow(l.enrollmentId) : null;
    if (!l || !e) return;
    const when = orderSlotDateText({ preferredSlot: l.slot, slotMinutes: l.minutes, professionalName: l.professionalName, tz: storeZone(e.store.state) });
    await tellCustomer(e, { title: `${e.store.name} desmarcou uma aula`, body: `${when}\n${e.kind === "TRIAL" ? "Ela não conta nas suas experimentais: dá para combinar outro horário." : "A aula voltou para o seu pacote: marque outro horário."}`, key: `aula-${lessonId}` });
  } catch (err) {
    console.error("matrícula: aula desmarcada", err);
  }
}

/**
 * Dono que apaga a conta: as matrículas somem do banco junto. Lê antes quem precisa saber e devolve o envio, para
 * rodar depois de a conta sair. O link da matrícula não abre mais: o aviso leva aos pedidos.
 */
export async function goodbyeEnrollments(storeIds: string[]): Promise<() => Promise<void>> {
  const rows = storeIds.length ? await db.enrollment.findMany({ where: { storeId: { in: storeIds }, status: { in: ["NEW", "WAITLIST", "CONFIRMED"] } }, select: customerSelect }) : [];
  return async () => {
    const mailer = pacedMailer(2);
    for (const e of rows)
      await tellCustomer(
        { ...e, store: { ...e.store, deletedAt: e.store.deletedAt ?? new Date() } },
        { title: `${e.store.name} saiu do Vitraa`, body: `${e.courseName}: seu pedido foi encerrado aqui. Combine direto com a escola.`, path: "/pedidos", button: "Ver meus pedidos", key: "saiu" },
        mailer,
      ).catch((err) => console.error("matrícula: aviso de saída", err));
  };
}

/** na manhã seguinte: quem pediu ontem de manhã já conta (a passada é diária, e o horário dela varia) */
const REMIND_AFTER_MS = 20 * 3600_000;
const REMIND_UNTIL_MS = 7 * 86_400_000;

/**
 * Lembrete da manhã (cron de /api/cron/resumo-do-dia): pedido parado há cerca de um dia lembra a escola, uma vez por
 * pedido. Vale para o pedido novo, para quem quis a vaga da espera e para o aluno que disse quando pode; pedir de
 * novo conta de novo. Com horários esperando o aluno escolher, a vez é dele. Devolve quantos lembrou.
 */
export async function remindUnansweredEnrollments({ now = new Date(), storeIds, budgetMs = 15_000 }: { now?: Date; storeIds?: string[]; budgetMs?: number } = {}): Promise<number> {
  const started = Date.now();
  const [until, from] = [new Date(now.getTime() - REMIND_AFTER_MS), new Date(now.getTime() - REMIND_UNTIL_MS)];
  const recent = { gt: from };
  const rows = await db.enrollment.findMany({
    where: {
      createdAt: { lt: until },
      AND: [{ OR: [{ status: "NEW" }, { status: "CONFIRMED", askedAt: { not: null } }] }, { OR: [{ createdAt: recent }, { askedAt: recent }, { answeredAt: recent }] }],
      store: { deletedAt: null, status: "ACTIVE" },
      ...(storeIds ? { storeId: { in: storeIds } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, status: true, createdAt: true, askedAt: true, answeredAt: true, storeRemindedAt: true, offers: true, store: { select: { state: true } } },
  });
  const mailer = pacedMailer();
  let sent = 0;
  for (const { id, status, storeRemindedAt, ...r } of rows) {
    if (Date.now() - started >= budgetMs) break;
    // desde quando a escola deve a resposta. answeredAt de um pedido novo: ela chamou da espera, e falta confirmar
    const since = status === "NEW" ? new Date(Math.max(r.createdAt.getTime(), r.askedAt?.getTime() ?? 0, r.answeredAt?.getTime() ?? 0)) : r.askedAt!;
    if (since >= until || since <= from || (storeRemindedAt && storeRemindedAt >= since)) continue;
    const tz = storeZone(r.store.state);
    if (parseOffers(r.offers).some((o) => !slotPassed(parseSlot(o.slot)!, now, tz))) continue;
    // a marca vem antes do envio: duas execuções juntas não lembram duas vezes
    const mine = await db.enrollment.updateMany({ where: { id, status, storeRemindedAt }, data: { storeRemindedAt: now } });
    if (!mine.count) continue;
    let told: Told = "failed";
    try {
      const e = await deskEnrollment(id);
      if (!e) continue;
      const lessons = status === "CONFIRMED";
      told = await tellDesk(
        e,
        `lembrete-${since.getTime()}`,
        { title: `Pedido esperando resposta · ${e.store.name}`, body: `${e.studentName}: ${lessons ? `aulas de ${e.courseName} para marcar` : e.courseName}. Toque para responder.` },
        { title: "Uma pessoa espera sua resposta", intro: `${firstName(e.studentName)} ${lessons ? `disse quando pode fazer as aulas de ${e.courseName}` : `pediu ${e.kind === "TRIAL" ? "aula experimental" : "matrícula"} em ${e.courseName}`} e ainda não teve resposta.`, button: "Ver e responder" },
        mailer,
      );
    } catch (err) {
      console.error("matrícula: lembrete", id, err);
    }
    if (told === "sent") sent++;
    // nada chegou: solta a marca, a próxima manhã tenta de novo
    if (told === "failed") await db.enrollment.updateMany({ where: { id, status, storeRemindedAt: now }, data: { storeRemindedAt } }).catch(() => {});
  }
  return sent;
}
