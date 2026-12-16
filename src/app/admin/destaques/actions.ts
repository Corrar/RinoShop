"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { requiredMoney } from "@/components/painel/schemas";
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
  // a análise demorou e a data de início passou: a loja não perde dias pagos (vai para agora)
  const now = new Date();
  const shifted = promo.startsAt < now;
  const window = shifted ? { startsAt: now, endsAt: new Date(now.getTime() + promo.days * 86_400_000) } : { startsAt: promo.startsAt, endsAt: promo.endsAt };
  // respeita o limite de vagas simultâneas do produto no período que vai ao ar (já remarcado).
  // A linha do produto fica travada até o fim: duas aprovações juntas não pegam a mesma vaga.
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "AdProduct" WHERE "id" = ${promo.adProductId} FOR UPDATE`;
    const overlapping = await tx.promotion.count({
      where: {
        adProductId: promo.adProductId,
        status: "ACTIVE",
        id: { not: promo.id },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
    });
    if (overlapping >= promo.adProduct.maxActive) return { full: overlapping } as const;
    const done = await tx.promotion.updateMany({
      where: { id: promo.id, status: "PENDING_REVIEW" },
      data: { status: "ACTIVE", rejectReason: null, ...window },
    });
    return { changed: done.count > 0 } as const;
  });
  if ("full" in result)
    return fail(`Sem vaga: ${promo.adProduct.name} já tem ${result.full}/${promo.adProduct.maxActive} destaques nesse período.`);
  if (!result.changed) return fail("Este destaque acabou de mudar de situação. Atualize a página.");
  revalidatePromos();
  return ok(shifted ? `Destaque aprovado e no ar a partir de agora, por ${promo.days} dia(s).` : "Destaque aprovado.");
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
  const result = await db.$transaction(async (tx) => {
    const r = await tx.promotion.updateMany({
      where: { id: promo.id, status: "PENDING_REVIEW" },
      data: { status: "REJECTED", rejectReason: p.data.reason },
    });
    if (r.count === 0) return null;
    return tx.transaction.updateMany({ where: { promotionId: promo.id, status: "PAID" }, data: { status: "REFUNDED" } });
  });
  if (!result) return fail("Este destaque acabou de mudar de situação. Atualize a página.");
  revalidatePromos();
  revalidatePath("/admin/financeiro");
  return ok(result.count ? "Destaque recusado e pagamento estornado." : "Destaque recusado.");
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
  pricePerDay: requiredMoney({ min: 100, label: "o preço por dia" }),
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
