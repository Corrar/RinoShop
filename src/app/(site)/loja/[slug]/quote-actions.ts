"use server";

import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { notifyNewQuote } from "@/lib/quote-notify";
import { createQuote, QuoteError, quoteInputSchema } from "@/lib/quotes";
import { clientIp } from "@/lib/rate-limit";
import { QUOTE_FIELDS, type QuoteErrors } from "@/components/site/quote/quote-form";

export type SendQuoteResult =
  /**
   * created: false = este envio já tinha chegado. linked: ficou ligado a uma conta (a da página aberta pode ter vencido).
   * before: já tinha chegado com outro conteúdo (a primeira resposta se perdeu); é o que a loja tem
   */
  | { ok: true; id: string; token: string; created: boolean; linked: boolean; before?: { text: string; photos: number } }
  /** newKey: a chave do aparelho é de outro pedido; tente de novo com uma nova */
  | { ok: false; message: string; errors?: QuoteErrors; newKey?: true };

const CHECK = "Confira os dados do pedido.";

/** Cliente (com ou sem conta) pede um orçamento à loja. O campo "photo" pode vir até 3 vezes. */
export async function sendQuote(formData: FormData): Promise<SendQuoteResult> {
  if (!(formData instanceof FormData)) return { ok: false, message: CHECK };
  const value = (k: string) => {
    const v = formData.get(k);
    // o navegador manda cada quebra de linha como \r\n, que contaria como duas letras no limite
    return typeof v === "string" ? v.replace(/\r\n?/g, "\n") : undefined;
  };
  const parsed = quoteInputSchema.safeParse(Object.fromEntries(["storeId", "idemKey", ...QUOTE_FIELDS].map((k) => [k, value(k)])));
  if (!parsed.success) {
    const errors: QuoteErrors = {};
    for (const i of parsed.error.issues) {
      const field = QUOTE_FIELDS.find((k) => k === i.path[0]);
      // as frases padrão do zod são em inglês
      if (field) errors[field] ??= /^(Invalid|Too)/.test(i.message) ? "Confira este campo." : i.message;
    }
    const first = Object.values(errors)[0];
    return first ? { ok: false, message: first, errors } : { ok: false, message: CHECK };
  }

  const input = parsed.data;
  try {
    const user = await getCurrentUser();
    const photos = formData.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0);
    const ip = await clientIp();
    const q = await createQuote(input, photos, user?.id ?? null, user ? `u:${user.id}` : `ip:${ip}`, ip);
    const sent = { ok: true as const, id: q.id, token: q.token, created: q.created, linked: q.linked };
    if (q.created) {
      // avisa a loja depois de responder ao cliente
      after(() => notifyNewQuote(q.id));
      revalidatePath("/pedidos");
      revalidatePath("/painel", "layout");
      revalidatePath("/equipe", "layout");
      return sent;
    }
    // pode ter acabado de entrar na conta: a lista dela não espera
    if (q.linked) revalidatePath("/pedidos");
    const had = await db.quote.findUnique({
      where: { id: q.id },
      select: { text: true, wishDate: true, customerName: true, customerPhone: true, _count: { select: { photos: true } } },
    });
    const same =
      !had ||
      (had.text === input.text && had.wishDate === input.wishDate && had.customerName === input.name && had.customerPhone === input.phone && had._count.photos === photos.length);
    return { ...sent, ...(same ? {} : { before: { text: had.text, photos: had._count.photos } }) };
  } catch (e) {
    if (e instanceof QuoteError) {
      // recusa com a chave já gravada: ela é de outra conta ou de outra loja (o próprio envio voltaria como feito)
      const taken = await db.quote.count({ where: { idemKey: input.idemKey } }).catch(() => 0);
      return { ok: false, message: e.message, ...(taken ? { newKey: true as const } : {}) };
    }
    console.error("sendQuote", e);
    return { ok: false, message: "Não conseguimos enviar agora. Tente de novo em instantes." };
  }
}
