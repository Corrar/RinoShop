import "server-only";
import type { Prisma } from "@prisma/client";
import { NEXT_IN_LINE, seatsUsed, takenSeats, withStore } from "./courses-server";
import { db } from "./db";
import { sendEmail } from "./email";
import { seatHeld } from "./enrollment";
import { customerRow, deskEnrollment, tellCustomer, tellDesk } from "./enrollment-notify";
import { EnrollError } from "./enrollments";
import { parseLessonRules } from "./lesson-rules";
import { acceptingNow } from "./order-pause";
import { tokenMatches } from "./orders";
import { holdDeadline, holdText } from "./school-pilot";
import { storeZone } from "./store-zone";

/**
 * A fila de espera anda sozinha: a vaga que abre fica guardada para o primeiro, por um prazo; passou, vai para o
 * próximo. Quem deixou a vez passar continua na espera, e a escola ainda pode chamar. Tudo com a loja travada.
 */

type Tx = Prisma.TransactionClient;
const line = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.EnrollmentOrderByWithRelationInput[];

/** `ids`: quem acabou de ganhar a vez; `until`: o prazo dessas vagas, o mesmo para todas */
type Held = { ids: string[]; until: Date | null };
const NOBODY: Held = { ids: [], until: null };
/** Encerra as vezes vencidas e guarda as vagas livres para os próximos */
async function advance(tx: Tx, classId: string, now: Date): Promise<Held> {
  await tx.enrollment.updateMany({ where: { classId, status: "WAITLIST", holdUntil: { lte: now } }, data: { holdUntil: null, holdMissedAt: now } });
  const c = await tx.courseClass.findUnique({
    where: { id: classId },
    select: { seats: true, open: true, product: { select: { available: true } }, store: { select: { state: true, status: true, deletedAt: true, acceptingOrders: true, pausedUntil: true, lessonRules: true } } },
  });
  // turma fechada, curso fora do ar ou escola em pausa: ninguém é chamado; quando voltar, a passada diária continua
  if (!c?.open || !c.product.available || c.store.status !== "ACTIVE" || c.store.deletedAt || !acceptingNow(c.store, now)) return NOBODY;
  const { pilot } = parseLessonRules(c.store.lessonRules);
  if (!pilot.queue) return NOBODY;
  const free = c.seats - ((await seatsUsed(tx, [classId], { now })).get(classId) ?? 0);
  if (free <= 0) return NOBODY;
  const next = await tx.enrollment.findMany({ where: { classId, ...NEXT_IN_LINE }, orderBy: line, take: free, select: { id: true } });
  if (!next.length) return NOBODY;
  const ids = next.map((e) => e.id);
  const until = holdDeadline(now, pilot.holdHours, storeZone(c.store.state));
  await tx.enrollment.updateMany({ where: { id: { in: ids }, ...NEXT_IN_LINE }, data: { holdUntil: until } });
  return { ids, until };
}

/** Avisa quem ganhou a vez. Sem por onde avisar, a escola fica sabendo que precisa falar com a pessoa. Não lança */
async function tellHeld(id: string, now: Date, mailer = sendEmail): Promise<void> {
  try {
    const [e, h] = [await customerRow(id), await db.enrollment.findUnique({ where: { id }, select: { holdUntil: true } })];
    // entre guardar e avisar, a pessoa pode ter desistido ou a escola confirmado
    if (!e || !h?.holdUntil || !seatHeld({ status: e.status, holdUntil: h.holdUntil }, now)) return;
    const until = holdText(h.holdUntil, now, storeZone(e.store.state));
    const told = await tellCustomer(
      e,
      {
        title: `Abriu uma vaga em ${e.courseName}`,
        body: `${e.classText ? `${e.classText}\n` : ""}Guardada para você até ${until}. Toque em "Quero a vaga".`,
        button: "Quero a vaga",
        key: `vaga-${h.holdUntil.getTime()}`,
        ttl: Math.max(60, Math.floor((h.holdUntil.getTime() - now.getTime()) / 1000)),
      },
      mailer,
    );
    if (told === "sent") return;
    const d = await deskEnrollment(id);
    if (!d) return;
    await tellDesk(
      d,
      "vaga",
      { title: `Fale com ${d.studentName.trim().split(/\s+/)[0]} · ${d.store.name}`, body: `Abriu uma vaga em ${d.courseName}, guardada até ${until}. O aviso do app não chegou: toque para chamar.` },
      { title: "Abriu uma vaga na lista de espera", intro: `A vaga em ${d.courseName} está guardada até ${until}, mas o aviso do app não chegou à pessoa. Chame no WhatsApp.`, button: "Abrir no painel" },
      mailer,
    );
  } catch (err) {
    console.error("fila de espera: aviso da vaga", id, err);
  }
}

/** Anda a fila desta turma e avisa quem ganhou a vez. Erro do banco sobe; aviso que falha, não */
export async function passSeats(classId: string, now = new Date(), mailer = sendEmail): Promise<{ held: number; /** o prazo das vagas guardadas agora (null = nenhuma) */ until: Date | null }> {
  // a turma sem ninguém na espera nem trava a loja
  const c = await db.courseClass.findUnique({ where: { id: classId }, select: { storeId: true, _count: { select: { enrollments: { where: { status: "WAITLIST" } } } } } });
  if (!c?._count.enrollments) return { held: 0, until: null };
  const { ids, until } = await withStore(c.storeId, (tx) => advance(tx, classId, now));
  for (const id of ids) await tellHeld(id, now, mailer);
  return { held: ids.length, until };
}

/** Todos os prazos das vagas guardadas nesta turma */
export const holdDeadlines = async (classId: string, now = new Date()): Promise<Date[]> =>
  (await db.enrollment.findMany({ where: { classId, status: "WAITLIST", holdUntil: { gt: now } }, distinct: ["holdUntil"], orderBy: { holdUntil: "asc" }, select: { holdUntil: true } })).map((e) => e.holdUntil as Date);

/** Turmas com gente na espera, para a passada diária */
export const waitingClasses = async (storeIds?: string[]): Promise<string[]> =>
  (await db.enrollment.findMany({ where: { kind: "ENROLL", status: "WAITLIST", classId: { not: null }, store: { deletedAt: null }, ...(storeIds ? { storeId: { in: storeIds } } : {}) }, distinct: ["classId"], select: { classId: true }, take: 1000 })).map((e) => e.classId as string);

const NOT_FOUND = "Matrícula não encontrada.";

/**
 * "Quero a vaga": sai da espera e vira pedido, que a escola confirma. Tocou depois do prazo e a vaga ainda não é de
 * ninguém: vale também. Tocar duas vezes não faz nada. `onHeld`: outra pessoa ganhou a vez agora, e o prazo dela
 */
export async function takeHeldSeat(a: { id: string; token: string | null; viewerId: string | null }, now = new Date(), onHeld?: (classId: string, until: Date) => Promise<void>): Promise<{ changed: boolean }> {
  const e = /^[\w-]{1,40}$/.test(a.id) ? await db.enrollment.findUnique({ where: { id: a.id }, select: { id: true, storeId: true, classId: true, userId: true, tokenHash: true } }) : null;
  if (!e || !((a.viewerId && e.userId === a.viewerId) || tokenMatches(e.tokenHash, a.token))) throw new EnrollError(NOT_FOUND);
  const r = await withStore(
    e.storeId,
    async (tx): Promise<{ error?: string; changed: boolean; held: Held }> => {
      const held = e.classId ? await advance(tx, e.classId, now) : NOBODY;
      const cur = await tx.enrollment.findUniqueOrThrow({ where: { id: e.id }, select: { status: true, holdUntil: true, holdMissedAt: true, class: { select: { id: true, seats: true, open: true } } } });
      if (cur.status === "NEW" || cur.status === "CONFIRMED") return { changed: false, held };
      if (cur.status !== "WAITLIST") return { error: "Este pedido já foi encerrado.", changed: false, held };
      const k = cur.class;
      if (!seatHeld(cur, now)) {
        const spare = k?.open ? k.seats - ((await takenSeats(tx, [k.id], now)).get(k.id) ?? 0) : 0;
        if (!cur.holdMissedAt) return { error: "Ainda não é a sua vez. Você continua na espera.", changed: false, held };
        if (spare <= 0) return { error: "O prazo acabou e a vaga foi para a próxima pessoa. Você continua na espera.", changed: false, held };
      }
      // como quando a escola chama da espera (answeredAt): daqui conta o prazo para ela confirmar
      await tx.enrollment.update({ where: { id: e.id }, data: { status: "NEW", holdUntil: null, holdMissedAt: null, answeredAt: now, storeRemindedAt: null } });
      return { changed: true, held: { ...held, ids: held.ids.filter((id) => id !== e.id) } };
    },
    (m) => new EnrollError(m),
  );
  for (const id of r.held.ids) if (id !== e.id) await tellHeld(id, now);
  if (e.classId && r.held.until && r.held.ids.length) await onHeld?.(e.classId, r.held.until);
  if (r.error) throw new EnrollError(r.error);
  return { changed: r.changed };
}

/** A pessoa quis a vaga: a escola confirma a matrícula. Não lança */
export async function tellSeatTaken(id: string): Promise<void> {
  try {
    const d = await deskEnrollment(id);
    if (d?.status !== "NEW") return;
    const first = d.studentName.trim().split(/\s+/)[0];
    await tellDesk(
      d,
      "quer-vaga",
      { title: `${first} quer a vaga · ${d.store.name}`, body: `${d.studentName}: ${d.courseName}${d.classText ? `\n${d.classText}` : ""}\nToque para confirmar.` },
      { title: "A vaga da espera foi aceita", intro: `${first} quer a vaga em ${d.courseName}. Confirme a matrícula.`, button: "Ver e confirmar" },
    );
  } catch (err) {
    console.error("fila de espera: aviso à escola", id, err);
  }
}
