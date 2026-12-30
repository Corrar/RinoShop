"use server";

import type { ActionResult } from "@/components/painel/action-state";
import { getCurrentUser } from "@/lib/auth";
import { riderOf } from "@/lib/courier/app-access";
import { removeCare, saveCare, setKm } from "@/lib/courier/bike";
import type { Result } from "@/lib/courier/types";
import { rateLimit, waitText } from "@/lib/rate-limit";

/* A moto de quem entrega. A conta vem sempre da sessão; o serviço confere o conteúdo */

async function mine(run: (userId: string) => Promise<Result>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const limit = await rateLimit(`rider-bike:${user.id}`, 60, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const { profile, jobs, worked } = await riderOf(user.id);
  if (!profile && !jobs.length && !worked) return { ok: false, message: "Isto é só para quem entrega pelo Vitraa." };
  const r = await run(user.id);
  return { ok: r.ok, message: r.message };
}

export async function setKmAction(km: number): Promise<ActionResult> {
  return mine((id) => setKm(id, km, new Date()));
}
export async function saveCareAction(kind: string, input: unknown): Promise<ActionResult> {
  return mine((id) => saveCare(id, kind, input, new Date()));
}
export async function removeCareAction(kind: string): Promise<ActionResult> {
  return mine((id) => removeCare(id, kind));
}
