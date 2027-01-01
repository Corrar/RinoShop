"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/painel/action-state";
import { isDay } from "@/lib/agenda-blocks";
import { requireClients } from "@/lib/clients/gate";
import { setPlanEnded, suggestNext } from "@/lib/clients/plan";
import type { ReturnSlot } from "@/lib/clients/return-slot";
import { getClient, quiet, setCalled, setReturnOn } from "@/lib/clients/server";
import { db } from "@/lib/db";
import { readId, todayAt } from "@/lib/nutrition/save";
import { nextVisit } from "@/lib/visits";

/** A fila "Para voltar": quem foi chamado, quem não volta e o horário sugerido para cada um */
const GONE: ActionResult = { ok: false, message: "Esta pessoa já saiu da fila." };
function done(ok: boolean): ActionResult {
  if (!ok) return GONE;
  revalidatePath("/painel/pacientes", "layout");
  return { ok: true };
}

export async function called(id: unknown): Promise<ActionResult> {
  const { store } = await requireClients();
  const clean = readId(id);
  return done(Boolean(clean) && (await setCalled(store.id, clean!, todayAt(store))));
}

/** "Não vai voltar": o retorno sai e, com `planId`, o acompanhamento que está acabando é encerrado */
export async function noReturn(id: unknown, planId?: unknown): Promise<ActionResult> {
  const { store } = await requireClients();
  const clean = readId(id);
  const plan = readId(planId);
  if (!clean || (planId !== undefined && !plan) || !(await setReturnOn(store.id, clean, null))) return GONE;
  return done(!plan || (await setPlanEnded(store.id, plan, true)).ok);
}

/** Põe a data de volta, se nenhuma outra foi marcada nesse meio-tempo, e o acompanhamento também */
export async function undoNoReturn(id: unknown, day: unknown, planId?: unknown): Promise<ActionResult> {
  const { store } = await requireClients();
  const clean = readId(id);
  const plan = readId(planId);
  if (!clean || (planId !== undefined && !plan)) return GONE;
  if (plan) {
    const r = await setPlanEnded(store.id, plan, false);
    if (!r.ok) return { ok: false, message: r.error };
    if (day === null) return done(true);
  }
  if (!isDay(day)) return GONE;
  const { count } = await quiet("devolver o retorno", () => db.storeClient.updateMany({ where: { id: clean, storeId: store.id, light: false, returnOn: null }, data: { returnOn: day } }));
  return done(count > 0);
}

/** null = sem retorno, já marcou ou não há horário livre por perto */
export async function findSlot(id: unknown): Promise<ReturnSlot | null> {
  const { store } = await requireClients();
  const clean = readId(id);
  const client = clean ? await getClient(store.id, clean) : null;
  if (!client?.returnOn || client.archived || (await nextVisit(store.id, client.id))) return null;
  return suggestNext(store.id, client);
}
