"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { SUBSCRIPTION_STATUS } from "@/lib/constants";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

/** Mudanças em loja afetam o app público, o caixa e as listas do admin */
function revalidateStore(id?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/admin/lojas");
  if (id) revalidatePath(`/admin/lojas/${id}`);
}

export async function approveStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findUnique({ where: { id: p.data.id } });
  if (!store) return fail("Loja não encontrada.");
  if (store.status !== "PENDING") return fail("Esta loja não está aguardando aprovação.");
  await db.store.update({ where: { id: store.id }, data: { status: "ACTIVE" } });
  revalidateStore(store.id);
  return ok(`${store.name} aprovada e já aparece no app.`);
}

const statusSchema = z.object({ id: z.string().min(1), status: z.enum(["ACTIVE", "SUSPENDED"]) });

export async function setStoreStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = statusSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findUnique({ where: { id: p.data.id } });
  if (!store) return fail("Loja não encontrada.");
  await db.store.update({ where: { id: store.id }, data: { status: p.data.status } });
  revalidateStore(store.id);
  return ok(p.data.status === "SUSPENDED" ? "Loja suspensa — saiu do app." : "Loja reativada.");
}

const verifySchema = z.object({ id: z.string().min(1), verified: z.enum(["true", "false"]) });

export async function setStoreVerified(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = verifySchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findUnique({ where: { id: p.data.id }, select: { id: true } });
  if (!store) return fail("Loja não encontrada.");
  await db.store.update({ where: { id: store.id }, data: { verified: p.data.verified === "true" } });
  revalidateStore(store.id);
  return ok(p.data.verified === "true" ? "Selo de verificada concedido." : "Selo removido.");
}

const subSchema = z.object({
  storeId: z.string().min(1),
  planId: z.string().min(1, "Escolha um plano"),
  status: z.enum(SUBSCRIPTION_STATUS),
  currentPeriodEnd: z
    .string()
    .optional()
    .transform((v) => (v ? new Date(`${v}T23:59:59`) : null))
    .refine((d) => d == null || !Number.isNaN(d.getTime()), "Data inválida"),
});

/** Ajuste manual de plano/status da assinatura (ex.: cortesia, pagamento fora do app) */
export async function updateStoreSubscription(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = subSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const [store, plan] = await Promise.all([
    db.store.findUnique({ where: { id: p.data.storeId }, select: { id: true } }),
    db.plan.findUnique({ where: { id: p.data.planId } }),
  ]);
  if (!store) return fail("Loja não encontrada.");
  if (!plan) return fail("Plano não encontrado.");
  const data = { planId: plan.id, status: p.data.status, currentPeriodEnd: p.data.currentPeriodEnd };
  await db.subscription.upsert({ where: { storeId: store.id }, update: data, create: { storeId: store.id, ...data } });
  revalidateStore(store.id);
  revalidatePath("/admin/planos");
  revalidatePath("/admin");
  return ok(`Assinatura atualizada: ${plan.name}.`);
}

export async function deleteStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findUnique({ where: { id: p.data.id }, select: { id: true } });
  if (!store) return fail("Loja não encontrada.");
  // transações ficam no livro-caixa (storeId vira null); produtos, cupons etc. saem em cascata
  await db.store.delete({ where: { id: store.id } });
  revalidateStore();
  revalidatePath("/admin");
  redirect("/admin/lojas");
}
