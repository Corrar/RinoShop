"use server";

import { after } from "next/server";
import { z } from "zod";
import { ENROLL_REPLY_MAX } from "@/lib/enrollment";
import { silentChat } from "@/lib/lesson-chat";
import { notifyLessons } from "@/lib/lesson-notify";
import { EnrollError } from "@/lib/enrollments";
import { confirmLessons, moveLesson, sendOffers, suggest, type ChoiceProblem, type Suggestion } from "@/lib/lesson-booking";
import { MAX_OFFERS } from "@/lib/lesson-context";
import { lessonChoiceInput, lessonChoicesInput, partialWish } from "@/lib/lesson-input";
import { moveTogether } from "@/lib/lesson-moves";
import { lessonsBooked } from "@/lib/lesson-pilot";
import { revalidatePath } from "@/lib/public-cache";
import { deskOfEnrollment, deskOfLesson } from "@/lib/staff";

/** As aulas de um aluno pela escola: dono ou atendente, conferido pela loja da matrícula. */

type Failed = { ok: false; message: string; /** aulas que não passaram direto; sem `hard`, dá para mandar de novo com force: true */ problems?: ChoiceProblem[] };
export type LessonsResult = { ok: true; message: string; /** o aluno não tem aviso ligado: conversa pronta no WhatsApp */ chat?: string | null } | Failed;

const NO_ACCESS: Failed = { ok: false, message: "Você não tem acesso a esta matrícula. Entre de novo na sua conta." };
const INVALID: Failed = { ok: false, message: "Confira os horários e tente de novo." };
const id = z.string().min(8).max(40);
const reply = z.string().trim().max(ENROLL_REPLY_MAX, `Use até ${ENROLL_REPLY_MAX} letras.`).default("");
/** o pacote vai até 31 aulas por mês */
const MAX_LESSONS = 31;

const invalid = (e: z.ZodError): Failed => (/^(Invalid|Too|Unrec)/.test(e.issues[0].message) ? INVALID : { ok: false, message: e.issues[0].message });
function failure(e: unknown): Failed {
  if (e instanceof EnrollError) return { ok: false, message: e.message };
  throw e;
}
function refresh() {
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
}
const refused = (problems: ChoiceProblem[]): Failed => ({
  ok: false,
  message: problems.some((p) => p.issues.some((i) => i.hard)) ? problems.length > 1 ? "Alguns horários não servem mais. Troque e confirme." : "Um dos horários não serve mais. Troque e confirme." : "Passa dos seus limites. Quer marcar assim mesmo?",
  problems,
});

const suggestSchema = z.object({ enrollmentId: id, wish: partialWish.optional(), keep: lessonChoicesInput(MAX_LESSONS), movingId: id.optional() });
/** Só leitura: a sugestão e os horários livres para trocar uma (`keep` = as outras da lista) */
export async function suggestAction(raw: unknown): Promise<{ ok: true; suggestion: Suggestion } | Failed> {
  const p = suggestSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const { enrollmentId, ...o } = p.data;
  const desk = await deskOfEnrollment(enrollmentId);
  if (!desk) return NO_ACCESS;
  try {
    return { ok: true, suggestion: await suggest(desk.storeId, enrollmentId, o) };
  } catch (e) {
    return failure(e);
  }
}

const confirmSchema = z.object({ enrollmentId: id, lessons: lessonChoicesInput(MAX_LESSONS).refine((l) => l.length > 0, "Escolha pelo menos um horário."), force: z.boolean().default(false), reply, /** BoardEnrollment.askedAt */ askedAt: z.string().max(40).nullable().optional() });
export async function confirmLessonsAction(raw: unknown): Promise<LessonsResult> {
  const p = confirmSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const { enrollmentId, ...o } = p.data;
  const desk = await deskOfEnrollment(enrollmentId);
  if (!desk) return NO_ACCESS;
  try {
    const r = await confirmLessons(desk.storeId, enrollmentId, o);
    if (!r.ok) return refused(r.problems);
    after(async () => {
      await notifyLessons(enrollmentId, "confirmed", r.ids);
      await lessonsBooked(r.ids);
    });
    const chat = await silentChat(enrollmentId, "confirmed", r.ids);
    refresh();
    return { ok: true, chat, message: !r.ids.length ? "Já estava confirmado." : r.ids.length === 1 ? "Aula confirmada." : `${r.ids.length} aulas confirmadas.` };
  } catch (e) {
    // o pedido mudou com o quadro aberto: a tela volta com o de agora
    if (e instanceof EnrollError) refresh();
    return failure(e);
  }
}

const moveSchema = z.object({ lessonId: id, to: lessonChoiceInput, force: z.boolean().default(false) });
export async function moveLessonAction(raw: unknown): Promise<LessonsResult> {
  const p = moveSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const { lessonId, to, force } = p.data;
  const desk = await deskOfLesson(lessonId);
  if (!desk) return NO_ACCESS;
  try {
    const r = await moveLesson(desk.storeId, lessonId, to, force);
    if (!r.ok) return refused(r.problems);
    after(async () => {
      await notifyLessons(r.enrollmentId, "moved", r.ids);
      await lessonsBooked(r.ids);
    });
    const chat = r.ids.length ? await silentChat(r.enrollmentId, "moved", r.ids) : null;
    refresh();
    return { ok: true, chat, message: !r.ids.length ? "A aula já está nesse horário." : chat ? "Horário trocado." : "Horário trocado. O aluno foi avisado." };
  } catch (e) {
    return failure(e);
  }
}

const togetherSchema = z.object({ moves: z.array(z.object({ lessonId: id, to: lessonChoiceInput })).min(1).max(60) });
/** As aulas que ficaram em cima de um horário fixo ou de uma turma: troca todas e avisa cada aluno uma vez */
export async function moveTogetherAction(raw: unknown): Promise<{ ok: true; done: string[]; /** aluno sem aviso ligado: conversa pronta, por matrícula */ chats: Record<string, string> } | Failed> {
  const p = togetherSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const desk = await deskOfLesson(p.data.moves[0].lessonId);
  if (!desk) return NO_ACCESS;
  // as outras são procuradas na mesma loja: a de fora dela não é encontrada
  const { done, moved } = await moveTogether(desk.storeId, p.data.moves);
  after(async () => {
    for (const m of moved) await notifyLessons(m.enrollmentId, "moved", m.ids);
    await lessonsBooked(done);
  });
  const chats: Record<string, string> = {};
  for (const m of moved) {
    const chat = await silentChat(m.enrollmentId, "moved", m.ids);
    if (chat) chats[m.enrollmentId] = chat;
  }
  refresh();
  return { ok: true, done, chats };
}

const offerSchema = z.object({ enrollmentId: id, lessons: lessonChoicesInput(MAX_OFFERS).refine((l) => l.length > 0, "Escolha pelo menos um horário."), reply });
export async function sendOffersAction(raw: unknown): Promise<LessonsResult> {
  const p = offerSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const { enrollmentId, lessons, reply: say } = p.data;
  const desk = await deskOfEnrollment(enrollmentId);
  if (!desk) return NO_ACCESS;
  try {
    const { sent } = await sendOffers(desk.storeId, enrollmentId, lessons, say);
    after(() => notifyLessons(enrollmentId, "offers"));
    const chat = await silentChat(enrollmentId, "offers");
    refresh();
    return { ok: true, chat, message: chat ? "Opções prontas. Falta avisar o aluno." : sent === 1 ? "Horário enviado para o aluno." : `${sent} horários enviados para o aluno.` };
  } catch (e) {
    return failure(e);
  }
}
