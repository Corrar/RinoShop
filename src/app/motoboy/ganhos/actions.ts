"use server";

import type { ActionResult } from "@/components/painel/action-state";
import { getCurrentUser } from "@/lib/auth";
import { riderOf } from "@/lib/courier/app-access";
import { addEntry, removeEntry, updateEntry } from "@/lib/courier/earnings";
import type { EntryInput } from "@/lib/courier/earnings-text";
import type { Result } from "@/lib/courier/types";

/* Anotações de ganhos e gastos. A conta vem sempre da sessão; o serviço confere o conteúdo e de quem é a anotação */

const OUT: ActionResult = { ok: false, message: "Sua sessão expirou. Entre de novo." };
const answer = (r: Result): ActionResult => (r.ok ? { ok: true, message: r.message } : { ok: false, message: r.message, errors: r.errors });

/** `id` nulo cria */
export async function saveEntryAction(id: string | null, input: EntryInput): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return OUT;
  const now = new Date();
  if (id !== null) return answer(await updateEntry(user.id, id, input, now));
  const { profile, jobs, worked } = await riderOf(user.id, now);
  // anotação dá entrada no app (app-access): só cria quem já é do app
  if (!profile && !jobs.length && !worked) return { ok: false, message: "Isto é só para quem entrega pelo Vitraa." };
  return answer(await addEntry(user.id, input, now));
}

export async function removeEntryAction(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await removeEntry(user.id, id)) : OUT;
}
