"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { revalidatePath } from "@/lib/public-cache";
import { rememberWatchDevice } from "@/lib/push-device";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { notifyQuoteDecision } from "@/lib/quote-notify";
import { QuoteError, cancelQuote, decideQuote, isWatchingQuote, unwatchQuote, watchQuote } from "@/lib/quotes";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";

export type QuoteActionResult = { ok: boolean; message: string };

const idField = z.string().regex(/^[\w-]{1,40}$/);
const tokenField = z.string().max(64).nullable();
const access = z.object({ id: idField, token: tokenField });
const decisionInput = access.extend({ decision: z.enum(["ACCEPTED", "DECLINED"]), answeredAt: z.iso.datetime() });
const watchInput = access.extend({ sub: pushSubscriptionSchema });
const endpointInput = z.object({ id: idField, endpoint: z.string().min(1).max(1000) });

const INVALID: QuoteActionResult = { ok: false, message: "Orçamento inválido. Atualize a página." };

/** Quem está pedindo, se ainda está no limite. Sem IP confiável todos dividem a mesma chave: teto maior */
async function visitor(action: string, max: number): Promise<{ userId: string | null } | { blocked: QuoteActionResult }> {
  const user = await getCurrentUser();
  const who = user?.id ?? (await clientIp());
  const limit = await rateLimit(`${action}:${who}`, who === "local" ? max * 6 : max, 60 * 60);
  if (!limit.ok) return { blocked: { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` } };
  return { userId: user?.id ?? null };
}

/** Só QuoteError tem texto feito para a tela; o resto fica no registro do servidor */
function failure(where: string, e: unknown): QuoteActionResult {
  if (e instanceof QuoteError) return { ok: false, message: e.message };
  console.error(where, e);
  return { ok: false, message: "Não deu para concluir agora. Confira a internet e tente de novo." };
}

function changedNow(id: string) {
  after(() => notifyQuoteDecision(id));
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  revalidatePath("/pedidos");
}

/** Aceita ou recusa. `answeredAt` é o da resposta que estava na tela: o preço corrigido depois não vale por engano */
export async function decideMyQuote(id: string, token: string | null, decision: "ACCEPTED" | "DECLINED", answeredAt: string): Promise<QuoteActionResult> {
  const p = decisionInput.safeParse({ id, token, decision, answeredAt });
  if (!p.success) return INVALID;
  try {
    const who = await visitor("quote-decide", 30);
    if ("blocked" in who) return who.blocked;
    const { changed } = await decideQuote(p.data.id, p.data.token, who.userId, p.data.decision, p.data.answeredAt);
    if (changed) changedNow(p.data.id);
  } catch (e) {
    return failure("decideMyQuote", e);
  }
  return { ok: true, message: p.data.decision === "ACCEPTED" ? "Orçamento aceito. Agora combine com a loja." : "Orçamento recusado." };
}

/** Desiste do pedido antes de a loja responder */
export async function cancelMyQuote(id: string, token: string | null): Promise<QuoteActionResult> {
  const p = access.safeParse({ id, token });
  if (!p.success) return INVALID;
  try {
    const who = await visitor("quote-decide", 30);
    if ("blocked" in who) return who.blocked;
    const { changed } = await cancelQuote(p.data.id, p.data.token, who.userId);
    if (changed) changedNow(p.data.id);
  } catch (e) {
    return failure("cancelMyQuote", e);
  }
  return { ok: true, message: "Pedido de orçamento cancelado." };
}

/* ------------------------- aviso no celular (Web Push) ------------------------- */

/** Avisa este aparelho quando a loja responder */
export async function watchMyQuote(id: string, token: string | null, sub: unknown): Promise<QuoteActionResult> {
  const p = watchInput.safeParse({ id, token, sub });
  if (!p.success) return { ok: false, message: "Não deu para ativar os avisos neste aparelho." };
  try {
    const who = await visitor("quote-watch", 30);
    if ("blocked" in who) return who.blocked;
    const { hasAccount } = await watchQuote(p.data.id, p.data.token, who.userId, { endpoint: p.data.sub.endpoint, ...p.data.sub.keys });
    if (hasAccount) await rememberWatchDevice(p.data.sub.endpoint);
  } catch (e) {
    return failure("watchMyQuote", e);
  }
  return { ok: true, message: "Pronto! Avisamos aqui quando a loja responder." };
}

export async function unwatchMyQuote(id: string, endpoint: string): Promise<{ ok: boolean }> {
  const p = endpointInput.safeParse({ id, endpoint });
  if (!p.success) return { ok: false };
  await unwatchQuote(p.data.id, p.data.endpoint);
  return { ok: true };
}

export async function amIWatchingQuote(id: string, endpoint: string): Promise<boolean> {
  const p = endpointInput.safeParse({ id, endpoint });
  return p.success && isWatchingQuote(p.data.id, p.data.endpoint);
}
