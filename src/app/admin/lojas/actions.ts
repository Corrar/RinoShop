"use server";

import { disconnectStore, syncOrderToGoogle } from "@/lib/google-calendar-sync";
import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { SUBSCRIPTION_STATUS } from "@/lib/constants";
import { closeStore } from "@/lib/store-removal";
import { notifyOrderStatus } from "@/lib/push";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { notifyOwnerApproved, notifyOwnerRejected, verificationEnabled, verifyStore } from "@/lib/store-verification/run";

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
  // loja excluída não volta (o slug já foi liberado para outra loja)
  const store = await db.store.findFirst({ where: { id: p.data.id, deletedAt: null, status: { not: "DELETED" } } });
  if (!store) return fail("Loja não encontrada.");
  // recusada (pelo agente ou pelo admin) também pode ser aprovada: o admin tem a palavra final
  if (store.status !== "PENDING" && store.status !== "REJECTED") return fail("Esta loja não está aguardando aprovação.");
  await db.store.update({ where: { id: store.id }, data: { status: "ACTIVE", rejectReason: null } });
  // o lojista estava esperando "em análise": avisa no celular
  after(() => notifyOwnerApproved(store));
  revalidateStore(store.id);
  return ok(`${store.name} aprovada e já aparece no app.`);
}

const statusSchema = z.object({ id: z.string().min(1), status: z.enum(["ACTIVE", "SUSPENDED"]) });

const rejectSchema = z.object({
  id: z.string().min(1),
  reason: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

/** Recusa o cadastro (loja em análise): sai da fila e o lojista vê o motivo no painel */
export async function rejectStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = rejectSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findFirst({
    where: { id: p.data.id, deletedAt: null, status: "PENDING" },
    select: { id: true, name: true, ownerId: true, owner: { select: { email: true } } },
  });
  if (!store) return fail("Esta loja não está aguardando aprovação.");
  const reason = p.data.reason || "Não conseguimos confirmar os dados do cadastro.";
  await db.store.update({ where: { id: store.id }, data: { status: "REJECTED", rejectReason: reason } });
  // o lojista recebe o motivo no celular e por e-mail, com o caminho para pedir revisão
  after(() => notifyOwnerRejected(store, reason));
  revalidateStore(store.id);
  return ok(`Cadastro de ${store.name} recusado.`);
}

export async function setStoreStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = statusSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  // loja excluída não volta (o slug já foi liberado para outra loja)
  const store = await db.store.findFirst({ where: { id: p.data.id, deletedAt: null, status: { not: "DELETED" } } });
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
  const store = await db.store.findFirst({ where: { id: p.data.id, deletedAt: null, status: { not: "DELETED" } }, select: { id: true } });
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
    .transform((v) => (v ? new Date(`${v}T23:59:59-03:00`) : null))
    .refine((d) => d == null || !Number.isNaN(d.getTime()), "Data inválida"),
});

/** Ajuste manual de plano/status da assinatura (ex.: cortesia, pagamento fora do app) */
export async function updateStoreSubscription(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = subSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const [store, plan] = await Promise.all([
    db.store.findFirst({ where: { id: p.data.storeId, deletedAt: null, status: { not: "DELETED" } }, select: { id: true } }),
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
  const store = await db.store.findUnique({ where: { id: p.data.id }, select: { id: true, slug: true, status: true } });
  if (!store || store.status === "DELETED") return fail("Loja não encontrada.");
  // exclusão lógica: a loja some do app, mas pedidos, avaliações e o caixa ficam; os pedidos
  // abertos são cancelados devolvendo cupom, prêmio e estoque, e o cliente fica sabendo
  const cancelled = await closeStore(store);
  if (cancelled.length) after(() => Promise.all(cancelled.map((id) => notifyOrderStatus(id))).then(() => undefined));
  // loja saiu do Vitraa: os atendimentos cancelados saem do Google Agenda dela e o acesso
  // do Vitraa à conta Google é desfeito (não fica um acesso guardado de ex-lojista)
  after(async () => {
    for (const id of cancelled) await syncOrderToGoogle(id);
    await disconnectStore(store.id);
  });
  revalidateStore();
  revalidatePath("/admin");
  redirect("/admin/lojas");
}

/** Roda de novo a verificação automática (depois da resposta: o resultado aparece em instantes) */
export async function rerunVerification(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const store = await db.store.findFirst({ where: { id: p.data.id, deletedAt: null }, select: { id: true } });
  if (!store) return fail("Loja não encontrada.");
  if (!verificationEnabled()) return fail("A verificação automática está desligada: falta a chave da Anthropic (ANTHROPIC_API_KEY).");
  const limit = await rateLimit(`verify:admin:${store.id}`, 5, 60 * 60);
  if (!limit.ok) return fail(`Muitas verificações seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.`);
  after(async () => {
    await verifyStore(store.id, { force: true });
    try {
      revalidateStore(store.id);
    } catch {}
  });
  return ok("Verificação iniciada. Atualize a página em cerca de um minuto para ver o parecer.");
}
