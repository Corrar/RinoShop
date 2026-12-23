"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { ReferralError, acceptReferral, referralCode } from "@/lib/referral";
import { siteUrl } from "@/lib/site";

type Result = { ok: boolean; message: string; link?: string };

/** "Convidar um amigo": o link da pessoa nesta loja */
export async function referralLinkAction(storeSlug: string): Promise<Result> {
  const slug = String(storeSlug).slice(0, 80);
  const user = await requireUser(undefined, `/loja/${encodeURIComponent(slug)}`);
  const limit = await rateLimit(`referral-link:${user.id}`, 30, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  try {
    return { ok: true, message: "", link: `${siteUrl()}/indica/${await referralCode(slug, user.id)}` };
  } catch (e) {
    if (e instanceof ReferralError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Botão "Pegar meu desconto" do convite (nunca ao abrir o link) */
export async function acceptReferralAction(code: string): Promise<Result> {
  const c = String(code).slice(0, 20);
  const user = await requireUser(undefined, `/indica/${encodeURIComponent(c)}`);
  const limit = await rateLimit(`referral-accept:${user.id}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  let slug: string;
  try {
    ({ slug } = await acceptReferral(c, user));
  } catch (e) {
    if (e instanceof ReferralError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/painel/cupons/indicacao");
  redirect(`/loja/${slug}?ganhou=1`);
}
