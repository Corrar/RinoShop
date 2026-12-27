"use server";

import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { StaffError, inviteStaff, renewInvite } from "@/lib/staff";
import { UNTIL_ERROR, untilEnd } from "@/lib/staff-until";
import { storeZone } from "@/lib/store-zone";
import { removeMember } from "@/app/equipe/remove-member";

/* Equipe da loja: só o dono monta (requireMerchant) */

export type InviteResult = { ok: boolean; message: string; id?: string; link?: string };

const linkOf = (token: string) => `${siteUrl()}/equipe/entrar/${token}`;
const inviteSchema = z.object({
  name: z.string().trim().min(2, "Escreva o nome da pessoa.").max(40, "Use no máximo 40 letras."),
  role: z.enum(["ATTENDANT", "COURIER"], { error: "Escolha o que a pessoa vai fazer." }),
  /** "Até um dia" ("AAAA-MM-DD"), só para entregador; sem ele, equipe fixa */
  until: z.string({ error: UNTIL_ERROR }).nullish(),
});

async function guard(storeId: string): Promise<InviteResult | null> {
  const limit = await rateLimit(`staff-invite:${storeId}`, 40, 60 * 60);
  return limit.ok ? null : { ok: false, message: `Muitos convites seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.` };
}

async function run(fn: () => Promise<InviteResult>): Promise<InviteResult> {
  try {
    const r = await fn();
    revalidatePath("/painel/equipe");
    revalidatePath("/painel/pedidos");
    return r;
  } catch (e) {
    if (e instanceof StaffError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function inviteStaffAction(raw: unknown): Promise<InviteResult> {
  const { store } = await requireMerchant();
  const p = inviteSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Confira os dados." };
  // data errada nunca vira acesso sem data
  const { until } = p.data;
  const endsAt = until == null ? null : untilEnd(until, new Date(), storeZone(store.state));
  if (until != null && !endsAt) return { ok: false, message: UNTIL_ERROR };
  const blocked = await guard(store.id);
  if (blocked) return blocked;
  return run(async () => {
    const { id, token } = await inviteStaff(store.id, p.data.name, p.data.role, endsAt);
    return { ok: true, message: "Convite pronto. Agora mande o link.", id, link: linkOf(token) };
  });
}

export async function renewInviteAction(id: string): Promise<InviteResult> {
  const { store } = await requireMerchant();
  const blocked = await guard(store.id);
  if (blocked) return blocked;
  return run(async () => ({ ok: true, message: "Link novo pronto. O anterior não vale mais.", id: String(id), link: linkOf(await renewInvite(store.id, String(id))) }));
}

export async function removeStaffAction(id: string): Promise<InviteResult> {
  const { user, store } = await requireMerchant();
  return run(async () => {
    const { toSettle } = await removeMember(store.id, String(id), { userId: user.id, side: "STORE" });
    return { ok: true, message: `Pronto: essa pessoa não tem mais acesso à loja.${toSettle ? " Falta o acerto do que já foi feito: ele continua no combinado." : ""}` };
  });
}
