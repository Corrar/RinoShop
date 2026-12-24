"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { remainingSlots } from "@/lib/ad-slots";
import { requiredMoney } from "@/components/painel/schemas";
import { expireDuePromotions } from "@/lib/queries/admin";
import type { ActionState } from "@/components/admin/action-state";
import { checkbox, fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

const DAY = 86_400_000;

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
  const bought = { startsAt: promo.startsAt, endsAt: promo.endsAt };
  const late = promo.startsAt < now;
  const window = late ? { startsAt: now, endsAt: new Date(now.getTime() + promo.days * DAY) } : bought;
  // começou hoje: remarcar empurra o fim para dentro do dia seguinte ao período. Se for só ali que
  // falta vaga, valem as datas compradas, que a loja já pagou
  const options = late && now.getTime() - promo.startsAt.getTime() < DAY ? [window, bought] : [window];
  // respeita o limite de vagas simultâneas do produto no período que vai ao ar (já remarcado).
  // A linha do produto fica travada até o fim: duas aprovações juntas não pegam a mesma vaga.
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "AdProduct" WHERE "id" = ${promo.adProductId} FOR UPDATE`;
    const overlapping = await tx.promotion.findMany({
      where: {
        adProductId: promo.adProductId,
        status: { in: ["ACTIVE", "PENDING_REVIEW"] },
        id: { not: promo.id },
        // loja excluída não aparece mais: o destaque dela não segura a vaga
        store: { deletedAt: null },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
      select: { startsAt: true, endsAt: true, status: true },
    });
    const live = overlapping.filter((o) => o.status === "ACTIVE");
    // vale o momento mais cheio, como na compra: dois destaques um depois do outro usam a mesma vaga.
    // O que já passou não conta: um destaque encerrado hoje cedo não ocupa mais nada
    // Quem ainda espera análise já pagou pelas suas datas: remarcar não pode avançar sobre elas
    // enquanto as datas compradas servem.
    const chosen = options.find((o) => remainingSlots(options.length > 1 && o === window ? overlapping : live, promo.adProduct.maxActive, o.startsAt < now ? now : o.startsAt, o.endsAt) > 0);
    if (!chosen) return { full: true } as const;
    const done = await tx.promotion.updateMany({
      where: { id: promo.id, status: "PENDING_REVIEW" },
      data: { status: "ACTIVE", rejectReason: null, ...chosen },
    });
    return { changed: done.count > 0, shifted: chosen !== bought } as const;
  });
  if ("full" in result)
    return fail(`Sem vaga: ${promo.adProduct.name} está com ${promo.adProduct.maxActive === 1 ? "a única vaga ocupada" : `as ${promo.adProduct.maxActive} vagas ocupadas`} em pelo menos um dia desse período.`);
  if (!result.changed) return fail("Este destaque acabou de mudar de situação. Atualize a página.");
  revalidatePromos();
  if (result.shifted) return ok(`Destaque aprovado e no ar a partir de agora, por ${promo.days} dia(s).`);
  return ok(late ? "Destaque aprovado e no ar, nas datas que a loja comprou." : "Destaque aprovado.");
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
