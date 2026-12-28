"use server";

import { requireMerchant } from "@/lib/auth";
import { AgendaError, type AgendaItem } from "@/lib/agenda-blocks";
import { weeklyClash } from "@/lib/agenda-clash";
import { removeWeekly, saveWeekly } from "@/lib/agenda-weekly";
import { weeklyInput } from "@/lib/lesson-input";
import type { LessonRules } from "@/lib/lesson-rules";
import { saveLessonRules } from "@/lib/lesson-rules-server";
import { revalidatePath } from "@/lib/public-cache";

/** Regras das aulas e horários fixos da semana: só o dono da loja. */

export async function saveRulesAction(raw: unknown): Promise<{ ok: boolean; message: string; rules?: LessonRules }> {
  const { store } = await requireMerchant();
  const r = await saveLessonRules(store.id, raw);
  if (!r.ok) return r;
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: "Regras salvas.", rules: r.rules };
}

/** `conflicts`: quem já estava marcado por cima (nada é desmarcado sozinho). `also`: a turma que o professor já dá ali */
export async function saveWeeklyAction(raw: unknown): Promise<{ ok: boolean; message: string; field?: string; id?: string; conflicts?: AgendaItem[]; also?: string | null }> {
  const { store } = await requireMerchant();
  const p = weeklyInput.safeParse(raw);
  if (!p.success) {
    const i = p.error.issues[0];
    // as frases padrão do zod são em inglês
    return { ok: false, message: /^(Invalid|Too)/.test(i.message) ? "Confira os dias e o horário." : i.message, field: String(i.path[0] ?? "") };
  }
  try {
    const { id, conflicts } = await saveWeekly(store.id, p.data);
    revalidatePath("/painel/agenda");
    return { ok: true, message: conflicts.length ? "Salvo. Há aulas marcadas nesse horário." : "Salvo.", id, conflicts, also: await weeklyClash(store.id, p.data) };
  } catch (e) {
    if (e instanceof AgendaError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function removeWeeklyAction(id: string): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireMerchant();
  if (typeof id !== "string" || !id || id.length > 40) return { ok: false, message: "Horário não encontrado." };
  const done = await removeWeekly(store.id, id);
  revalidatePath("/painel/agenda");
  return done ? { ok: true, message: "Horário liberado." } : { ok: false, message: "Este horário já tinha saído." };
}
