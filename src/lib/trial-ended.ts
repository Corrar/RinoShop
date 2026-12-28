import "server-only";
import type { Prisma } from "@prisma/client";
import { storeCourses } from "./courses-server";
import { db } from "./db";
import { sendEmail } from "./email";
import { LIVE_ENROLL_STATUS, samePerson } from "./enrollment";
import { customerRow, tellCustomer } from "./enrollment-notify";
import { FORGET_SCHEDULE } from "./lesson-context";
import { parseLessonRules } from "./lesson-rules";
import { slotDay } from "./preferred-slot";
import { inviteText, trialOver, vacancies } from "./school-pilot";
import { storeZone } from "./store-zone";
import { mobileForms } from "./utils";

/**
 * Depois das experimentais: a pessoa recebe uma vez o convite para a matrícula, com as turmas que têm vaga. A lista
 * "Terminaram as experimentais" da escola sai do quadro de matrículas (trialOver em painel/enrollments/desk.ts).
 */

/** aula de tanto tempo atrás: o convite chegaria fora de hora */
const INVITE_DAYS = 7;

const select = {
  id: true,
  storeId: true,
  productId: true,
  classId: true,
  kind: true,
  status: true,
  courseName: true,
  studentName: true,
  guardianName: true,
  customerPhone: true,
  userId: true,
  lessonsTotal: true,
  trialDays: true,
  missCounts: true,
  trialEndedAt: true,
  lessons: { select: { slot: true, status: true } },
} satisfies Prisma.EnrollmentSelect;
type Row = Prisma.EnrollmentGetPayload<{ select: typeof select }>;
const packOf = (e: Row) => ({ total: e.lessonsTotal ?? 1, missCounts: e.missCounts, trialDays: e.trialDays });

type Student = Pick<Row, "productId" | "studentName" | "customerPhone" | "userId">;
/** Quem já pediu a matrícula neste curso não precisa de convite */
async function enrolled(storeId: string, people: readonly Student[]): Promise<(p: Student) => boolean> {
  const phones = people.flatMap((p) => [p.customerPhone, ...mobileForms(p.customerPhone)]);
  const users = people.flatMap((p) => p.userId ?? []);
  const rows = people.length
    ? await db.enrollment.findMany({ where: { storeId, kind: "ENROLL", status: { in: LIVE_ENROLL_STATUS }, OR: [{ customerPhone: { in: phones } }, { userId: { in: users } }] }, select: { productId: true, studentName: true, customerPhone: true, userId: true } })
    : [];
  return (p) => rows.some((r) => r.productId === p.productId && ((p.userId && r.userId === p.userId) || [p.customerPhone, ...mobileForms(p.customerPhone)].includes(r.customerPhone)) && samePerson(r.studentName, p.studentName));
}

/** O que a escola oferece agora a quem experimentou (null = o curso saiu do ar) */
async function nextStep(storeId: string): Promise<(e: Pick<Row, "productId" | "classId">) => string | null> {
  const [courses, on] = [await storeCourses(storeId), await db.product.findMany({ where: { storeId, available: true }, select: { id: true } })];
  return ({ productId, classId }) => {
    const c = productId && on.some((p) => p.id === productId) ? courses[productId] : undefined;
    return c ? inviteText(c.course, vacancies(c.classes, classId)) : null;
  };
}
const courseHref = (slug: string, productId: string) => `/loja/${slug}?produto=${encodeURIComponent(productId)}`;

/** Era a última? Marca e convida. false = ainda tem aula, já convidou, ou não é experimental */
export async function endTrial(enrollmentId: string, now = new Date(), mailer = sendEmail): Promise<boolean> {
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId }, select: { ...select, store: { select: { slug: true, name: true, state: true, status: true, deletedAt: true, lessonRules: true } } } });
  if (!e || e.kind !== "TRIAL" || e.status !== "CONFIRMED" || e.trialEndedAt || e.store.deletedAt) return false;
  const tz = storeZone(e.store.state);
  if (!trialOver(e.lessons, packOf(e), slotDay(now, 0, tz))) return false;
  // a marca vem antes do aviso; e quando o aluno pode é dado pessoal, que não serve mais para nada
  const mine = await db.enrollment.updateMany({ where: { id: e.id, status: "CONFIRMED", trialEndedAt: null }, data: { trialEndedAt: now, ...FORGET_SCHEDULE } });
  if (!mine.count) return false;

  const came = e.lessons.filter((l) => l.status === "DONE");
  const recent = came.some((l) => l.slot.slice(0, 10) >= slotDay(now, -INVITE_DAYS, tz));
  if (!recent || !e.productId || e.store.status !== "ACTIVE" || !parseLessonRules(e.store.lessonRules).pilot.invite) return true;
  try {
    const step = (await nextStep(e.storeId))(e);
    if (!step || (await enrolled(e.storeId, [e]))(e)) return true;
    const row = await customerRow(e.id);
    if (row)
      await tellCustomer(
        row,
        { title: `Gostou das aulas de ${e.courseName}?`, body: `${step}\n${e.store.name}`, button: "Fazer a matrícula", path: courseHref(e.store.slug, e.productId), key: "convite" },
        mailer,
      );
  } catch (err) {
    console.error("experimentais: convite", e.id, err);
  }
  return true;
}
