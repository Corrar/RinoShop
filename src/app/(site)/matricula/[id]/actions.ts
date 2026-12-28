"use server";

import { after } from "next/server";
import { z } from "zod";
import { notifyEnrollmentCancelled, notifyLessonCancelled } from "@/lib/enrollment-notify";
import { cancelEnrollment, cancelLesson, isWatchingEnrollment, unwatchEnrollment, watchEnrollment } from "@/lib/enrollments";
import { lessonClosed, seatFreed } from "@/lib/lesson-pilot";
import { rememberWatchDevice } from "@/lib/push-device";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { changedNow, failure, INVALID, visitor } from "./visitor";

export type EnrollActionResult = { ok: boolean; message: string };

const idField = z.string().regex(/^[\w-]{1,40}$/);
const access = z.object({ id: idField, token: z.string().max(64).nullable() });
const lessonInput = access.extend({ lessonId: idField });
const watchInput = access.extend({ sub: pushSubscriptionSchema });
const endpointInput = z.object({ id: idField, endpoint: z.string().min(1).max(1000) });

/** Desiste do pedido, da espera ou das aulas experimentais */
export async function cancelMyEnrollment(id: string, token: string | null): Promise<EnrollActionResult> {
  const p = access.safeParse({ id, token });
  if (!p.success) return INVALID;
  try {
    const who = await visitor("enroll-cancel", 30);
    if ("blocked" in who) return who.blocked;
    const { changed, freed } = await cancelEnrollment(p.data.id, p.data.token, who.userId);
    if (changed) {
      after(async () => {
        await notifyEnrollmentCancelled(p.data.id);
        if (freed) await seatFreed(freed);
      });
      changedNow();
    }
  } catch (e) {
    return failure("cancelMyEnrollment", e);
  }
  return { ok: true, message: "Pedido cancelado." };
}

export async function cancelMyLesson(id: string, token: string | null, lessonId: string): Promise<EnrollActionResult> {
  const p = lessonInput.safeParse({ id, token, lessonId });
  if (!p.success) return INVALID;
  try {
    const who = await visitor("enroll-lesson", 60);
    if ("blocked" in who) return who.blocked;
    const { changed } = await cancelLesson(p.data.id, p.data.token, who.userId, p.data.lessonId);
    if (changed) {
      after(async () => {
        await notifyLessonCancelled(p.data.lessonId);
        await lessonClosed(p.data.id);
      });
      changedNow();
    }
  } catch (e) {
    return failure("cancelMyLesson", e);
  }
  return { ok: true, message: "Aula desmarcada." };
}

/* ------------------------- aviso no celular (Web Push) ------------------------- */

/** Avisa este aparelho quando a escola responder */
export async function watchMyEnrollment(id: string, token: string | null, sub: unknown): Promise<EnrollActionResult> {
  const p = watchInput.safeParse({ id, token, sub });
  if (!p.success) return { ok: false, message: "Não deu para ativar os avisos neste aparelho." };
  try {
    const who = await visitor("enroll-watch", 30);
    if ("blocked" in who) return who.blocked;
    const { hasAccount } = await watchEnrollment(p.data.id, p.data.token, who.userId, { endpoint: p.data.sub.endpoint, ...p.data.sub.keys });
    if (hasAccount) await rememberWatchDevice(p.data.sub.endpoint);
  } catch (e) {
    return failure("watchMyEnrollment", e);
  }
  return { ok: true, message: "Pronto! Avisamos aqui quando a escola responder." };
}

export async function unwatchMyEnrollment(id: string, endpoint: string): Promise<{ ok: boolean }> {
  const p = endpointInput.safeParse({ id, endpoint });
  if (!p.success) return { ok: false };
  await unwatchEnrollment(p.data.id, p.data.endpoint);
  return { ok: true };
}

export async function amIWatchingEnrollment(id: string, endpoint: string): Promise<boolean> {
  const p = endpointInput.safeParse({ id, endpoint });
  return p.success && isWatchingEnrollment(p.data.id, p.data.endpoint);
}
