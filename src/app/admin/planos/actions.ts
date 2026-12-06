"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { slugify } from "@/lib/utils";
import type { ActionState } from "@/components/admin/action-state";
import { checkbox, fail, formObject, idSchema, invalid, ok, optionalInt } from "../_lib/action-utils";

function revalidatePlans() {
  revalidatePath("/", "layout"); // visibilidade de lojas e limites dependem disso
  revalidatePath("/admin/planos");
}

const billingSchema = z.object({ enabled: z.enum(["true", "false"]) });

/** Liga/desliga a cobrança de assinaturas (Settings.billingEnabled) */
export async function setBillingEnabled(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = billingSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const enabled = p.data.enabled === "true";
  await db.settings.upsert({ where: { id: "global" }, update: { billingEnabled: enabled }, create: { id: "global", billingEnabled: enabled } });
  revalidatePlans();
  return ok(
    enabled
      ? "Cobrança ativada: limites dos planos valem e lojas sem assinatura válida saem do app."
      : "Cobrança desativada: todas as lojas ativas aparecem, sem limites.",
  );
}

const settingsSchema = z.object({
  trialDays: z.coerce.number().int("Use número inteiro").min(0).max(365, "Máximo de 365 dias"),
  defaultPlanId: z.string().optional().transform((v) => v || null),
  requireApproval: checkbox,
});

export async function saveBillingSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = settingsSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.defaultPlanId && !(await db.plan.findUnique({ where: { id: p.data.defaultPlanId }, select: { id: true } }))) {
    return fail("Plano padrão inválido.");
  }
  await db.settings.upsert({ where: { id: "global" }, update: p.data, create: { id: "global", ...p.data } });
  revalidatePlans();
  return ok("Regras salvas.");
}

const planSchema = z.object({
  name: z.string().trim().min(2, "Nome muito curto").max(40),
  slug: z.string().trim().max(40).optional(),
  description: z.string().trim().max(200).default(""),
  priceMonthly: z.preprocess((v) => parseMoney(String(v ?? "")), z.number().int().min(0, "Preço inválido")),
  maxProducts: optionalInt,
  maxCoupons: optionalInt,
  highlighted: checkbox,
  active: checkbox,
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export async function savePlan(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = formObject(fd);
  const p = planSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const features = fd
    .getAll("features")
    .map((f) => String(f).trim())
    .filter(Boolean)
    .slice(0, 20);
  const slug = slugify(p.data.slug || p.data.name);
  const clash = await db.plan.findFirst({ where: { slug, ...(raw.id ? { id: { not: raw.id } } : {}) }, select: { id: true } });
  if (clash) return fail("Já existe um plano com esse identificador (slug).", { slug: ["Em uso"] });
  const data = { ...p.data, slug, features: JSON.stringify(features) };
  if (raw.id) {
    const exists = await db.plan.findUnique({ where: { id: raw.id }, select: { id: true } });
    if (!exists) return fail("Plano não encontrado.");
    await db.plan.update({ where: { id: raw.id }, data });
    revalidatePlans();
    redirect("/admin/planos");
  }
  await db.plan.create({ data });
  revalidatePlans();
  return ok(`Plano ${data.name} criado.`);
}

export async function deletePlan(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const [plan, settings] = await Promise.all([
    db.plan.findUnique({ where: { id: p.data.id }, include: { _count: { select: { subscriptions: true } } } }),
    db.settings.findUnique({ where: { id: "global" } }),
  ]);
  if (!plan) return fail("Plano não encontrado.");
  if (plan._count.subscriptions > 0) return fail(`${plan._count.subscriptions} loja(s) usam este plano. Desative-o em vez de excluir.`);
  if (settings?.defaultPlanId === plan.id) return fail("Este é o plano padrão para novas lojas. Escolha outro padrão antes.");
  await db.plan.delete({ where: { id: plan.id } });
  revalidatePlans();
  return ok("Plano excluído.");
}
