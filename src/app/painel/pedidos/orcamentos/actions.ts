"use server";

import { after } from "next/server";
import { z } from "zod";
import { moneyField, multilineText } from "@/components/painel/schemas";
import { requireMerchant } from "@/lib/auth";
import { revalidatePath } from "@/lib/public-cache";
import { QUOTE_ANSWER_MAX, QUOTE_REASON_MAX, QUOTE_TERM_MAX } from "@/lib/quote";
import { notifyQuoteCustomer } from "@/lib/quote-notify";
import { answerQuote, deleteQuoteByStore, quoteAnswerSchema, QuoteConflict, QuoteError, refuseQuote } from "@/lib/quotes";
import { deskOfQuote } from "@/lib/staff";

/*
 * Responder e recusar: dono ou atendente (deskOfQuote confere no banco, pela loja do orçamento).
 * Apagar: só o dono.
 */

export type QuoteField = "priceMin" | "priceMax" | "term" | "answer" | "reason";
export type QuoteResult = {
  ok: boolean;
  message: string;
  errors?: Partial<Record<QuoteField, string>>;
  /** o orçamento mudou desde que a tela abriu: ela busca de novo, sem apagar o que foi digitado */
  stale?: { answeredAt: string | null };
};

const NO_ACCESS: QuoteResult = { ok: false, message: "Você não tem acesso a este orçamento. Entre de novo na sua conta." };
const INVALID: QuoteResult = { ok: false, message: "Orçamento inválido. Atualize a página." };

const quoteId = z.string().min(8).max(40);
/** resposta que estava na tela (null = ainda sem resposta) */
const seen = z.iso.datetime().nullable();
const line = (max: number) => z.string().max(max, `Use no máximo ${max} letras.`);

const answerFields = z.object({
  priceMin: moneyField({ label: "o preço" }),
  priceMax: moneyField({ label: "o preço" }),
  term: line(QUOTE_TERM_MAX),
  answer: multilineText(QUOTE_ANSWER_MAX),
});

function invalid(error: z.ZodError): QuoteResult {
  const errors: NonNullable<QuoteResult["errors"]> = {};
  for (const i of error.issues) errors[i.path[0] as QuoteField] ??= i.message;
  return { ok: false, message: error.issues[0]?.message ?? "Confira os campos.", errors };
}

/** Não gravou. Se foi porque outra pessoa da loja respondeu antes, a tela passa a valer a resposta dela: confere e troca, se quiser */
function refusedSave(e: unknown, seenAt: string | null): QuoteResult {
  if (!(e instanceof QuoteError)) throw e;
  return { ok: false, message: e.message, stale: { answeredAt: e instanceof QuoteConflict ? e.answeredAt : seenAt } };
}

function refresh() {
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
}

/** Responde com preço, prazo e recado, ou corrige enquanto o cliente não decidiu */
export async function answerQuoteAction(raw: unknown): Promise<QuoteResult> {
  const head = z.object({ quoteId, seen }).safeParse(raw);
  if (!head.success) return INVALID;
  const typed = answerFields.safeParse(raw);
  if (!typed.success) return invalid(typed.error);
  const p = quoteAnswerSchema.safeParse(typed.data);
  if (!p.success) return invalid(p.error);
  const id = head.data.quoteId;
  const desk = await deskOfQuote(id);
  if (!desk) return NO_ACCESS;
  try {
    await answerQuote(desk.storeId, id, p.data, head.data.seen);
  } catch (e) {
    return refusedSave(e, head.data.seen);
  }
  after(() => notifyQuoteCustomer(id));
  refresh();
  return { ok: true, message: head.data.seen ? "Resposta corrigida." : "Resposta enviada." };
}

const refuseSchema = z.object({ quoteId, seen, reason: line(QUOTE_REASON_MAX).default("") });

export async function refuseQuoteAction(raw: unknown): Promise<QuoteResult> {
  const p = refuseSchema.safeParse(raw);
  if (!p.success) return p.error.issues.some((i) => i.path[0] === "reason") ? invalid(p.error) : INVALID;
  const { quoteId: id, reason } = p.data;
  const desk = await deskOfQuote(id);
  if (!desk) return NO_ACCESS;
  try {
    await refuseQuote(desk.storeId, id, reason, p.data.seen);
  } catch (e) {
    return refusedSave(e, p.data.seen);
  }
  after(() => notifyQuoteCustomer(id));
  refresh();
  return { ok: true, message: "Orçamento recusado." };
}

/** Apaga de vez um orçamento já encerrado, com as fotos */
export async function deleteQuoteAction(raw: unknown): Promise<QuoteResult> {
  const { store } = await requireMerchant();
  const p = z.object({ quoteId }).safeParse(raw);
  if (!p.success) return INVALID;
  try {
    await deleteQuoteByStore(store.id, p.data.quoteId);
  } catch (e) {
    if (e instanceof QuoteError) return { ok: false, message: e.message };
    throw e;
  }
  refresh();
  return { ok: true, message: "Orçamento apagado." };
}
