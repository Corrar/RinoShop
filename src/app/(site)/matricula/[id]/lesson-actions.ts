"use server";

import { after } from "next/server";
import { z } from "zod";
import { askSchool, bookMine, moveMine, pickOffers, planMine, type Access, type MyPlan } from "@/lib/lesson-booking";
import { MAX_OFFERS } from "@/lib/lesson-context";
import { askInput, lessonChoiceInput, lessonChoicesInput, wishInput } from "@/lib/lesson-input";
import { notifyLessons, type LessonNews } from "@/lib/lesson-notify";
import { claimSeat, lessonsBooked } from "@/lib/lesson-pilot";
import { changedNow, failure, INVALID, visitor, type EnrollFailure } from "./visitor";

/** As aulas pelo aluno: link com segredo ou conta. Tudo é conferido de novo no servidor, com a loja travada. */

export type LessonActionResult = { ok: true; message: string } | EnrollFailure;

const id = z.string().regex(/^[\w-]{1,40}$/);
const access = z.object({ id, token: z.string().max(64).nullable() });
const MAX_LESSONS = 31;

/** O caminho comum: limite de tentativas, gravação, avisos e as telas de novo */
async function run(raw: { id: string; token: string | null }, where: string, news: LessonNews | null, fn: (a: Access) => Promise<{ changed: boolean; ids?: string[]; message: string }>): Promise<LessonActionResult> {
  try {
    const who = await visitor("enroll-lesson", 60);
    if ("blocked" in who) return who.blocked;
    const r = await fn({ ...raw, viewerId: who.userId });
    if (r.changed) {
      after(async () => {
        if (news) await notifyLessons(raw.id, news, r.ids);
        if (r.ids?.length) await lessonsBooked(r.ids);
      });
      changedNow();
    }
    return { ok: true, message: r.message };
  } catch (e) {
    return failure(where, e);
  }
}
const problem = (e: z.ZodError): EnrollFailure => (/^(Invalid|Too|Unrec)/.test(e.issues[0].message) ? INVALID : { ok: false, message: e.issues[0].message });

/** nenhuma nova: o mesmo toque de novo */
const booked = (n: number) => (n > 1 ? `${n} aulas marcadas.` : n ? "Aula marcada." : "Já estava marcado.");

const planSchema = access.extend({ wish: wishInput, keep: lessonChoicesInput(MAX_LESSONS), movingId: id.optional() });
/** Só leitura: a sugestão pronta e os horários para trocar uma (`keep` = as outras já escolhidas) */
export async function planMyLessons(raw: z.input<typeof planSchema>): Promise<{ ok: true; mine: MyPlan } | EnrollFailure> {
  const p = planSchema.safeParse(raw);
  if (!p.success) return problem(p.error);
  try {
    const who = await visitor("enroll-plan", 200);
    if ("blocked" in who) return who.blocked;
    const { id: enrollmentId, token, ...o } = p.data;
    return { ok: true, mine: await planMine({ id: enrollmentId, token, viewerId: who.userId }, o) };
  } catch (e) {
    return failure("planMyLessons", e);
  }
}

const bookSchema = access.extend({ lessons: lessonChoicesInput(MAX_LESSONS).refine((l) => l.length > 0, "Escolha pelo menos um horário.") });
/** Marca todas ou nenhuma */
export async function bookMyLessons(raw: z.input<typeof bookSchema>): Promise<LessonActionResult> {
  const p = bookSchema.safeParse(raw);
  if (!p.success) return problem(p.error);
  return run(p.data, "bookMyLessons", "booked", async (a) => {
    const { ids } = await bookMine(a, p.data.lessons);
    return { changed: ids.length > 0, ids, message: booked(ids.length) };
  });
}

const moveSchema = access.extend({ lessonId: id, to: lessonChoiceInput });
export async function moveMyLesson(raw: z.input<typeof moveSchema>): Promise<LessonActionResult> {
  const p = moveSchema.safeParse(raw);
  if (!p.success) return problem(p.error);
  return run(p.data, "moveMyLesson", "movedByStudent", async (a) => ({ ...(await moveMine(a, p.data.lessonId, p.data.to)), ids: [p.data.lessonId], message: "Horário trocado." }));
}

const askSchema = access.extend({ ask: askInput });
/** "Nenhum horário serve", ou o curso em que a escola marca: diz quando pode e espera */
export async function askMySchool(raw: z.input<typeof askSchema>): Promise<LessonActionResult> {
  const p = askSchema.safeParse(raw);
  if (!p.success) return problem(p.error);
  return run(p.data, "askMySchool", "asked", async (a) => ({ ...(await askSchool(a, p.data.ask)), message: "Enviado! A escola vai responder com os horários." }));
}

const pickSchema = access.extend({ slots: z.array(z.string().max(20)).min(1, "Escolha pelo menos um horário.").max(MAX_OFFERS) });
export async function pickMyOffers(raw: z.input<typeof pickSchema>): Promise<LessonActionResult> {
  const p = pickSchema.safeParse(raw);
  if (!p.success) return problem(p.error);
  return run(p.data, "pickMyOffers", "picked", async (a) => {
    const { ids } = await pickOffers(a, p.data.slots);
    return { changed: ids.length > 0, ids, message: booked(ids.length) };
  });
}

/** "Quero a vaga": a vaga guardada para quem é da vez na espera. O aviso à escola é do piloto */
export async function claimMySeat(raw: z.input<typeof access>): Promise<LessonActionResult> {
  const p = access.safeParse(raw);
  if (!p.success) return INVALID;
  return run(p.data, "claimMySeat", null, async (a) => ({ ...(await claimSeat(a)), message: "A vaga é sua! A escola vai confirmar a matrícula." }));
}
