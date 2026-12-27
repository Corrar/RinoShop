"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { SUBSCRIPTION_STATUS } from "@/lib/constants";
import { multilineText } from "@/components/painel/schemas";
import { clearBannedMarks } from "@/lib/erased-marks";
import { closeStore, finishStoreRemoval } from "@/lib/store-removal";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { notifyOwnerApproved, notifyOwnerRejected, verificationEnabled, verifyStore } from "@/lib/store-verification/run";
import { getSettings } from "@/lib/settings";
import { defaultPlan, initialSubscription, uniqueSlug } from "@/lib/stores";
import { DEFAULT_CITY } from "@/lib/served-cities";

/** Mudanças em loja afetam o app público, o caixa e as listas do admin */
function revalidateStore(id?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/admin/lojas");
  if (id) revalidatePath(`/admin/lojas/${id}`);
}

const CHANGED = "A loja mudou de situação agora. Atualize a página e confira.";

export async function approveStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  // loja excluída não volta (o slug já foi liberado para outra loja)
  const store = await db.store.findFirst({
    where: { id: p.data.id, deletedAt: null, status: { not: "DELETED" } },
    include: { owner: { select: { email: true, phone: true } } },
  });
  if (!store) return fail("Loja não encontrada.");
  // recusada (pelo agente ou pelo admin) também pode ser aprovada: o admin tem a palavra final
  if (store.status !== "PENDING" && store.status !== "REJECTED") return fail("Esta loja não está aguardando aprovação.");
  // a loja pode ter saído entre a leitura e aqui: aí nada muda
  const saved = await db.$transaction(async (tx) => {
    const { count } = await tx.store.updateMany({ where: { id: store.id, deletedAt: null, status: store.status }, data: { status: "ACTIVE", rejectReason: null } });
    if (count) await clearBannedMarks(tx, store);
    return count;
  });
  if (!saved) return fail(CHANGED);
  // o lojista estava esperando "em análise": avisa no celular e por e-mail
  after(() => notifyOwnerApproved(store));
  revalidateStore(store.id);
  return ok(`Loja aprovada: ${store.name} já aparece no app.`);
}

const statusSchema = z.object({ id: z.string().min(1), status: z.enum(["ACTIVE", "SUSPENDED"]) });

const rejectSchema = z.object({
  id: z.string().min(1),
  reason: multilineText(300).optional(),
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
  const saved = await db.store.updateMany({ where: { id: store.id, deletedAt: null, status: "PENDING" }, data: { status: "REJECTED", rejectReason: reason } });
  if (!saved.count) return fail(CHANGED);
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
  const saved = await db.store.updateMany({ where: { id: store.id, deletedAt: null, status: { not: "DELETED" } }, data: { status: p.data.status } });
  if (!saved.count) return fail(CHANGED);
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
  const store = await db.store.findUnique({ where: { id: p.data.id }, select: { id: true, name: true, slug: true, status: true } });
  if (!store || store.status === "DELETED") return fail("Loja não encontrada.");
  // exclusão lógica: a loja some do app, mas pedidos, avaliações e o caixa ficam; os pedidos
  // abertos são cancelados devolvendo cupom, prêmio e estoque
  const cancelled = await closeStore(store);
  // cliente e entregador ficam sabendo; Google, WhatsApp e Instagram da loja são desconectados
  after(() => finishStoreRemoval([store.id], cancelled));
  revalidateStore();
  revalidatePath("/admin");
  return ok(`${store.name} foi excluída.`);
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

/** Aberta o dia todo, todos os dias: a loja de teste nunca trava o teste por horário */
const ALL_DAY = JSON.stringify(Object.fromEntries(Array.from({ length: 7 }, (_, d) => [String(d), [["00:00", "23:59"]]])));

const TEST_PRODUCTS = [
  { name: "Bolo de pote de chocolate", description: "Produto de exemplo da loja de teste.", price: 1200, section: "Doces" },
  { name: "Brigadeiro gourmet", description: "Produto de exemplo da loja de teste.", price: 350, section: "Doces" },
  { name: "Coxinha de frango", description: "Produto de exemplo da loja de teste.", price: 700, section: "Salgados" },
  { name: "Suco natural 500 ml", description: "Produto de exemplo da loja de teste.", price: 900, section: "Bebidas" },
];

/**
 * Loja de teste do admin, com um clique: ativa, fora das vitrines e das contagens, sem vaga do
 * piloto, aberta o dia todo e com produtos de exemplo. O admin testa o lojista no /painel e o
 * cliente com outra conta. Já existe: abre a mesma.
 */
export async function createTestStore(): Promise<ActionState> {
  const admin = await requireAdmin();
  const own = await db.store.findMany({
    where: { ownerId: admin.id, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, isTest: true },
  });
  const existing = own.find((s) => s.isTest);
  if (existing) redirect(`/admin/lojas/${existing.id}`);
  // o /painel abre a primeira loja da conta: com uma loja real, a de teste ficaria escondida
  if (own.length)
    return fail("Sua conta já é dona de uma loja. Use \"Cadastrar loja\" com a opção \"Loja de teste\" e outro e-mail.");
  const category =
    (await db.category.findFirst({ where: { active: true, slug: "acai-e-doces" }, select: { id: true, color: true } })) ??
    (await db.category.findFirstOrThrow({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, color: true } }));
  const [settings, plan] = await Promise.all([getSettings(), defaultPlan()]);
  const store = await db.store.create({
    data: {
      slug: await uniqueSlug("loja-de-teste"),
      ownerId: admin.id,
      categoryId: category.id,
      name: "Loja de teste",
      tagline: "Loja para testar o app. Não aparece para os clientes.",
      isTest: true,
      status: "ACTIVE",
      brandColor: category.color || "#EE5641",
      address: "Rua de Teste, 100",
      neighborhood: "Centro",
      city: DEFAULT_CITY.name,
      state: DEFAULT_CITY.uf,
      openingHours: ALL_DAY,
      pickupAvailable: true,
      deliveryAvailable: true,
      deliveryFee: 500,
      deliveryTimeMin: 20,
      deliveryTimeMax: 40,
      products: { create: TEST_PRODUCTS.map((p, i) => ({ ...p, sortOrder: i })) },
      ...(plan ? { subscription: { create: initialSubscription(plan.id, settings) } } : {}),
    },
    select: { id: true },
  });
  revalidatePath("/admin/lojas");
  redirect(`/admin/lojas/${store.id}`);
}
