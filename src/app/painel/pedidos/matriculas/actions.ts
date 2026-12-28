"use server";

import { after } from "next/server";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { ENROLL_REPLY_MAX } from "@/lib/enrollment";
import { notifyEnrollmentCustomer, notifyLessonDropped } from "@/lib/enrollment-notify";
import { answerEnrollment, deleteEnrollmentByStore, EnrollError, markLesson, type EnrollAction } from "@/lib/enrollments";
import { lessonClosed, lessonsBooked, seatFreed } from "@/lib/lesson-pilot";
import { revalidatePath } from "@/lib/public-cache";
import { deskOfEnrollment, deskOfLesson } from "@/lib/staff";

/*
 * Responder matrícula, chamar da espera e marcar aula: dono ou atendente (deskOfEnrollment confere no banco, pela
 * loja da matrícula). Apagar: só o dono.
 */

export type EnrollmentResult = { ok: boolean; message: string; errors?: { reply?: string } };

const NO_ACCESS: EnrollmentResult = { ok: false, message: "Você não tem acesso a esta matrícula. Entre de novo na sua conta." };
const INVALID: EnrollmentResult = { ok: false, message: "Matrícula inválida. Atualize a página." };

const idField = z.string().min(8).max(40);
const answerSchema = z.object({
  id: idField,
  action: z.enum(["confirm", "decline", "call", "done", "cancel"]),
  reply: z.string().trim().max(ENROLL_REPLY_MAX, `Use até ${ENROLL_REPLY_MAX} letras.`).default(""),
});
const DONE: Record<EnrollAction, string> = {
  confirm: "Confirmado.",
  decline: "Pedido recusado.",
  call: "Vaga oferecida. Agora confirme a matrícula.",
  done: "Encerrado.",
  cancel: "Matrícula cancelada.",
};

async function refresh(storeId: string) {
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  // as vagas da página da loja mudaram
  const s = await db.store.findUnique({ where: { id: storeId }, select: { slug: true } });
  if (s) revalidatePath(`/loja/${s.slug}`);
}

function failure(e: unknown): EnrollmentResult {
  if (e instanceof EnrollError) return { ok: false, message: e.message };
  throw e;
}

/** `reply`: motivo da recusa ou recado para a pessoa (opcional) */
export async function answerEnrollmentAction(raw: unknown): Promise<EnrollmentResult> {
  const p = answerSchema.safeParse(raw);
  if (!p.success) {
    const reply = p.error.issues.find((i) => i.path[0] === "reply");
    return reply ? { ok: false, message: reply.message, errors: { reply: reply.message } } : INVALID;
  }
  const { id, action, reply } = p.data;
  const desk = await deskOfEnrollment(id);
  if (!desk) return NO_ACCESS;
  try {
    const { changed, freed, lessonIds } = await answerEnrollment(desk.storeId, id, { action, reply });
    if (changed)
      after(async () => {
        await notifyEnrollmentCustomer(id);
        if (lessonIds) await lessonsBooked(lessonIds);
        if (freed) await seatFreed(freed);
      });
  } catch (e) {
    return failure(e);
  }
  await refresh(desk.storeId);
  return { ok: true, message: DONE[action] };
}

const lessonSchema = z.object({ lessonId: idField, status: z.enum(["DONE", "MISSED", "CANCELLED"]) });

/** Aula dada, falta ou desmarcada pela escola (volta para o aluno, que é avisado) */
export async function markLessonAction(raw: unknown): Promise<EnrollmentResult> {
  const p = lessonSchema.safeParse(raw);
  if (!p.success) return INVALID;
  const { lessonId, status } = p.data;
  const desk = await deskOfLesson(lessonId);
  if (!desk) return NO_ACCESS;
  try {
    const { changed, enrollmentId } = await markLesson(desk.storeId, lessonId, status);
    if (changed)
      after(async () => {
        if (status === "CANCELLED") await notifyLessonDropped(lessonId);
        await lessonClosed(enrollmentId);
      });
  } catch (e) {
    return failure(e);
  }
  await refresh(desk.storeId);
  return { ok: true, message: status === "DONE" ? "Aula dada." : status === "MISSED" ? "Falta marcada." : "Aula desmarcada." };
}

/** Apaga de vez um pedido já encerrado */
export async function deleteEnrollmentAction(raw: unknown): Promise<EnrollmentResult> {
  const { store } = await requireMerchant();
  const p = z.object({ id: idField }).safeParse(raw);
  if (!p.success) return INVALID;
  try {
    await deleteEnrollmentByStore(store.id, p.data.id);
  } catch (e) {
    return failure(e);
  }
  await refresh(store.id);
  return { ok: true, message: "Pedido apagado." };
}
