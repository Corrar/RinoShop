"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/painel/action-state";
import { requireClients } from "@/lib/clients/gate";
import { readPlan } from "@/lib/nutrition/plan";
import { readTarget, saveEntry } from "@/lib/nutrition/save";

/** Guarda o plano alimentar ou corrige um (com `id`) */
export async function savePlan(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireClients();
  const target = await readTarget(store, fd);
  if ("error" in target) return { ok: false, message: target.error, errors: target.field && { [target.field]: [target.error] } };
  const read = readPlan(String(fd.get("meals") ?? ""), String(fd.get("notes") ?? ""));
  if (!read.ok) return { ok: false, message: read.message };
  const saved = await saveEntry(store.id, target, "PLAN", read.input);
  if (!saved.ok) return { ok: false, message: saved.error };
  revalidatePath("/painel/pacientes", "layout");
  return { ok: true };
}
