"use server";

import { revalidatePath } from "next/cache";
import { formToObject, type ActionResult, type ActionState } from "@/components/painel/action-state";
import { requireClients } from "@/lib/clients/gate";
import { concludeVisit, voidRecord } from "@/lib/clients/server";
import { blankForm, readAssessment, returnDay, type AssessForm } from "@/lib/nutrition/form";
import { readId, readTarget, saveEntry, todayAt } from "@/lib/nutrition/save";
import { onlyVisit } from "@/lib/visits";

const refresh = () => revalidatePath("/painel/pacientes", "layout");

/** Lança a avaliação ou corrige uma (com `id`). `visita`: a consulta da agenda que ela conclui; sem ela, a única daquele dia */
export async function saveAssessment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireClients();
  const target = await readTarget(store, fd);
  if ("error" in target) return { ok: false, message: target.error, errors: target.field && { [target.field]: [target.error] } };
  const raw = formToObject(fd);
  const form = blankForm(target.day);
  for (const key of Object.keys(form) as (keyof AssessForm)[]) if (key !== "fat" && raw[key] !== undefined) form[key] = raw[key];
  form.fat = raw.fat === "JP3" ? "JP3" : "BIO";
  const read = readAssessment(form);
  if (!read.ok) return { ok: false, message: "Confira os campos destacados.", errors: read.errors };

  const saved = await saveEntry(store.id, target, "NUTRI", read.input, returnDay(raw.back ?? "", target.day));
  if (!saved.ok) return { ok: false, message: saved.error };

  const visitId = readId(fd.get("visita")) ?? (target.id ? undefined : await onlyVisit(store.id, target.client.id, target.day));
  if (visitId) {
    await concludeVisit(store.id, target.client.id, saved.id, visitId, todayAt(store));
    revalidatePath("/painel/agenda");
  }
  refresh();
  return { ok: true };
}

/** Anula (ou desfaz) uma avaliação ou um plano */
export async function voidEntry(clientId: string, id: string, voided: boolean): Promise<ActionResult> {
  const { store } = await requireClients();
  const [client, entry] = [readId(clientId), readId(id)];
  if (!client || !entry) return { ok: false, message: "Não achei esse registro." };
  const r = await voidRecord(store.id, client, entry, voided === true);
  if (!r.ok) return { ok: false, message: r.error };
  // a consulta que ela concluiu volta para a agenda
  revalidatePath("/painel/agenda");
  refresh();
  return { ok: true };
}
