"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ENROLL_FIELDS, enrollInputSchema, trialRequestSchema, type EnrollErrors, type EnrollStatus } from "@/lib/enrollment";
import { notifyNewEnrollment } from "@/lib/enrollment-notify";
import { ClassFullError, EnrollError, OfferChangedError, requestEnrollment, requestTrial, type PlacedEnrollment } from "@/lib/enrollments";
import { revalidatePath } from "@/lib/public-cache";
import { MAX_TRIAL_LESSONS } from "@/lib/course";
import { planTrial, type TrialPlan } from "@/lib/lesson-booking";
import { lessonChoicesInput, wishInput } from "@/lib/lesson-input";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export type SendEnrollResult =
  /** created: false = este envio já tinha chegado. linked: ficou ligado a uma conta. `status` diz se entrou na espera ou já confirmado */
  | { ok: true; id: string; token: string; created: boolean; linked: boolean; status: EnrollStatus }
  /** full: turma cheia, ofereça a lista de espera. changed: valor ou horário mudou, busque os de agora. newKey: a chave do aparelho é de outro pedido; tente de novo com uma nova */
  | { ok: false; message: string; errors?: EnrollErrors; full?: true; changed?: true; newKey?: true };

const CHECK = "Confira os dados do pedido.";

function invalid(error: z.ZodError): SendEnrollResult {
  const errors: EnrollErrors = {};
  for (const i of error.issues) {
    const field = ENROLL_FIELDS.find((k) => k === i.path[0]);
    // as frases padrão do zod são em inglês
    if (field) errors[field] ??= /^(Invalid|Too)/.test(i.message) ? "Confira este campo." : i.message;
  }
  const first = Object.values(errors)[0];
  return first ? { ok: false, message: first, errors } : { ok: false, message: CHECK };
}

async function send(idemKey: string, storeId: string, run: (userId: string | null, who: string, ip: string) => Promise<PlacedEnrollment>): Promise<SendEnrollResult> {
  try {
    const user = await getCurrentUser();
    const ip = await clientIp();
    const e = await run(user?.id ?? null, user ? `u:${user.id}` : `ip:${ip}`, ip);
    if (e.created) {
      // avisa a escola depois de responder à pessoa
      after(() => notifyNewEnrollment(e.id));
      const store = await db.store.findUnique({ where: { id: storeId }, select: { slug: true } });
      // as vagas da página mudaram
      if (store) revalidatePath(`/loja/${store.slug}`);
      revalidatePath("/painel", "layout");
      revalidatePath("/equipe", "layout");
    }
    if (e.created || e.linked) revalidatePath("/pedidos");
    return { ok: true, ...e };
  } catch (e) {
    if (e instanceof ClassFullError) return { ok: false, message: e.message, full: true };
    if (e instanceof OfferChangedError) return { ok: false, message: e.message, changed: true };
    if (e instanceof EnrollError) {
      // recusa com a chave já gravada: ela é de outra conta, loja ou curso (o próprio envio voltaria como feito)
      const taken = await db.enrollment.count({ where: { idemKey } }).catch(() => 0);
      return { ok: false, message: e.message, ...(taken ? { newKey: true as const } : {}) };
    }
    console.error("matrícula: enviar", e);
    return { ok: false, message: "Não conseguimos enviar agora. Tente de novo em instantes." };
  }
}

/** Pede a matrícula num curso, com ou sem conta. `waitlist: true` só quando a pessoa tocou em "Entrar na lista de espera" */
export async function sendEnrollment(raw: unknown): Promise<SendEnrollResult> {
  const p = enrollInputSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  return send(p.data.idemKey, p.data.storeId, (userId, who, ip) => requestEnrollment(p.data, userId, who, ip));
}

const planSchema = z.object({ slug: z.string().min(1).max(120), productId: z.string().min(1).max(40), classId: z.string().max(40).nullable().default(null), wish: wishInput, keep: lessonChoicesInput(MAX_TRIAL_LESSONS) });
/** Só leitura, antes de pedir a experimental: a sugestão pronta e os horários para trocar uma (`keep` = as outras já escolhidas) */
export async function planTrialLessons(raw: z.input<typeof planSchema>): Promise<{ ok: true; trial: TrialPlan } | { ok: false; message: string }> {
  const p = planSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: CHECK };
  if (!(await rateLimit(`trial-plan:${await clientIp()}`, 60, 60)).ok) return { ok: false, message: "Muitas tentativas seguidas. Espere um minuto." };
  const { slug, productId, ...o } = p.data;
  try {
    const trial = await planTrial(slug, productId, o);
    return trial ? { ok: true, trial } : { ok: false, message: "Este curso não está mais disponível. Atualize a página." };
  } catch (e) {
    if (e instanceof EnrollError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Pede as aulas experimentais grátis (trialRequestSchema): `lessons` e `seen` vêm de planTrialLessons */
export async function sendTrial(raw: unknown): Promise<SendEnrollResult> {
  const p = trialRequestSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  return send(p.data.idemKey, p.data.storeId, (userId, who, ip) => requestTrial(p.data, userId, who, ip));
}
