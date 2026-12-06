"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { expireDuePromotions } from "@/lib/queries/admin";
import type { ActionState } from "@/components/admin/action-state";
import { checkbox, fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

function revalidatePromos() {
  revalidatePath("/", "layout"); // banners/vitrines do app público
  revalidatePath("/admin/destaques");
  revalidatePath("/admin");
}

export async function approvePromotion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const promo = await db.promotion.findUnique({ where: { id: p.data.id }, include: { adProduct: true } });
  if (!promo) return fail("Destaque não encontrado.");
  if (promo.status !== "PENDING_REVIEW") return fail("Este destaque não está aguardando análise.");
  // respeita o limite de vagas simultâneas do produto no período do destaque
  const overlapping = await db.promotion.count({
    where: {
      adProductId: promo.adProductId,
      status: "ACTIVE",
      id: { not: promo.id },
      startsAt: { lt: promo.endsAt },
      endsAt: { gt: promo.startsAt },
    },
  });
  if (overlapping >= promo.adProduct.maxActive) {
    return fail(`Sem vaga: ${promo.adProduct.name} já tem ${overlapping}/${promo.adProduct.maxActive} destaques nesse período.`);
  }
  await db.promotion.update({ where: { id: promo.id }, data: { status: "ACTIVE", rejectReason: null } });
  revalidatePromos();
  return ok("Destaque aprovado.");
}

const rejectSchema = z.object({
  id: z.string().min(1),
  reason: z.string().trim().min(5, "Explique o motivo para a loja (mín. 5 caracteres)").max(300),
});

/** Recusa o destaque e estorna o pagamento (Transaction PAID -> REFUNDED). */
export async function rejectPromotion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = rejectSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const promo = await db.promotion.findUnique({ where: { id: p.data.id } });
  if (!promo) return fail("Destaque não encontrado.");
  if (promo.status !== "PENDING_REVIEW") return fail("Este destaque não está aguardando análise.");
  const [, refunded] = await db.$transaction([
    db.promotion.update({ where: { id: promo.id }, data: { status: "REJECTED", rejectReason: p.data.reason } }),
    db.transaction.updateMany({ where: { promotionId: promo.id, status: "PAID" }, data: { status: "REFUNDED" } }),
  ]);
  revalidatePromos();
  revalidatePath("/admin/financeiro");
  return ok(refunded.count ? "Destaque recusado e pagamento estornado." : "Destaque recusado.");
}

/** Encerra um destaque no ar antes do prazo (sem estorno automático). */
export async function endPromotion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const promo = await db.promotion.findUnique({ where: { id: p.data.id } });
  if (!promo) return fail("Destaque não encontrado.");
  if (promo.status !== "ACTIVE") return fail("Só destaques ativos podem ser encerrados.");
  const now = new Date();
  await db.promotion.update({
    where: { id: promo.id },
    data: promo.startsAt > now ? { status: "CANCELLED" } : { status: "EXPIRED", endsAt: now },
  });
  revalidatePromos();
  return ok("Destaque encerrado.");
}

export async function expirePromotions(): Promise<ActionState> {
  await requireAdmin();
  const n = await expireDuePromotions();
  revalidatePromos();
  return ok(n ? `${n} destaque(s) vencido(s) marcados como encerrados.` : "Nenhum destaque vencido.");
}

const adProductSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(3, "Nome muito curto").max(60),
  description: z.string().trim().max(240).default(""),
  pricePerDay: z.preprocess((v) => parseMoney(String(v ?? "")), z.number().int().min(100, "Preço mínimo R$ 1,00/dia")),
  maxActive: z.coerce.number().int("Use número inteiro").min(1, "Pelo menos 1 vaga").max(50),
  active: checkbox,
});

export async function updateAdProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = adProductSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, ...data } = p.data;
  const exists = await db.adProduct.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return fail("Produto não encontrado.");
  await db.adProduct.update({ where: { id }, data });
  revalidatePromos();
  return ok("Produto atualizado.");
}
