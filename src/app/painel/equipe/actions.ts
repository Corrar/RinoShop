"use server";

import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { StaffError, inviteStaff, removeStaff, renewInvite } from "@/lib/staff";

/* Equipe da loja: só o dono monta (requireMerchant) */

export type InviteResult = { ok: boolean; message: string; id?: string; link?: string };

const linkOf = (token: string) => `${siteUrl()}/equipe/entrar/${token}`;
const inviteSchema = z.object({
  name: z.string().trim().min(2, "Escreva o nome da pessoa.").max(40, "Use no máximo 40 letras."),
  role: z.enum(["ATTENDANT", "COURIER"], { error: "Escolha o que a pessoa vai fazer." }),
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
  const blocked = await guard(store.id);
  if (blocked) return blocked;
  return run(async () => {
    const { id, token } = await inviteStaff(store.id, p.data.name, p.data.role);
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
  const { store } = await requireMerchant();
  return run(async () => {
    await removeStaff(store.id, String(id));
    return { ok: true, message: "Pronto: essa pessoa não tem mais acesso à loja." };
  });
}
