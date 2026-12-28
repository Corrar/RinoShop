"use server";

import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { addBlock, AgendaError, BLOCK_NOTE_MAX, removeBlock, type AgendaItem } from "@/lib/agenda-blocks";
import { revalidatePath } from "@/lib/public-cache";
import { markReturnSent } from "@/lib/return-reminder";

type Result = { ok: boolean; message: string };

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha o dia do bloqueio.");
const blockSchema = z.object({
  day,
  /** ausente = só um dia */
  endDay: day.optional(),
  /** minutos do dia; sem os dois = o dia inteiro */
  start: z.number().int().min(0).max(1440).default(0),
  end: z.number().int().min(0).max(1440).default(1440),
  proId: z.string().max(40).nullable().default(null),
  note: z.string().trim().max(BLOCK_NOTE_MAX, `Use até ${BLOCK_NOTE_MAX} letras na anotação.`).default(""),
});

/** Bloqueia um horário ou vários dias. `conflicts`: quem já estava marcado ali (nada é cancelado sozinho). `id`: para desfazer */
export async function blockTime(raw: unknown): Promise<Result & { id?: string; conflicts?: AgendaItem[] }> {
  const { store } = await requireMerchant();
  const p = blockSchema.safeParse(raw);
  if (!p.success) {
    const message = p.error.issues[0]?.message ?? "";
    return { ok: false, message: /^(Escolha|Use)/.test(message) ? message : "Confira o dia e o horário do bloqueio." };
  }
  try {
    const { id, conflicts } = await addBlock(store.id, { ...p.data, endDay: p.data.endDay ?? p.data.day });
    revalidatePath("/painel/agenda");
    return { ok: true, message: conflicts.length ? "Horário bloqueado. Fale com quem já estava marcado." : "Horário bloqueado.", id, conflicts };
  } catch (e) {
    if (e instanceof AgendaError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function unblockTime(id: string): Promise<Result> {
  const { store } = await requireMerchant();
  if (typeof id !== "string" || !id || id.length > 40) return { ok: false, message: "Bloqueio não encontrado." };
  const done = await removeBlock(store.id, id);
  revalidatePath("/painel/agenda");
  return done ? { ok: true, message: "Horário liberado." } : { ok: false, message: "Este bloqueio já tinha saído." };
}

/** A loja chamou a pessoa no WhatsApp: ela sai do "Hora de voltar" */
export async function returnSent(orderId: string): Promise<Result> {
  const { store } = await requireMerchant();
  if (typeof orderId !== "string" || !orderId || orderId.length > 40) return { ok: false, message: "Pedido não encontrado." };
  await markReturnSent(store.id, orderId);
  revalidatePath("/painel/agenda");
  return { ok: true, message: "Tirado da lista." };
}
