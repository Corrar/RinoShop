"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { AD_SHOWN, adPlaceName, adPlaces, adPlaceWhere, remainingSlots } from "@/lib/ad-slots";
import { requiredMoney } from "@/components/painel/schemas";
import { expireDuePromotions } from "@/lib/queries/admin";
import type { ActionState } from "@/components/admin/action-state";
import { offAppReason } from "@/components/admin/texts";
import { checkbox, fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

const DAY = 86_400_000;

function revalidatePromos() {
  revalidatePath("/", "layout"); // banners/vitrines do app público
  revalidatePath("/admin/destaques");
  revalidatePath("/admin");
}

/** O destaque não vai rodar: muda a situação e estorna o pagamento, juntos. null = ele já tinha mudado de situação */
const dropAndRefund = (id: string, from: string, data: { status: string; rejectReason?: string }) =>
  db.$transaction(async (tx) => {
    const r = await tx.promotion.updateMany({ where: { id, status: from }, data });
    if (r.count === 0) return null;
    return tx.transaction.updateMany({ where: { promotionId: id, status: "PAID" }, data: { status: "REFUNDED" } });
  });

export async function approvePromotion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const promo = await db.promotion.findUnique({
    where: { id: p.data.id },
    include: {
      adProduct: true,
      store: {
        select: {
          name: true,
          status: true,
          city: true,
          state: true,
          categoryId: true,
          category: { select: { name: true, active: true } },
          owner: { select: { active: true } },
        },
      },
    },
  });
  if (!promo) return fail("Destaque não encontrado.");
  if (promo.status !== "PENDING_REVIEW") return fail("Este destaque não está aguardando análise.");
  // a mesma regra das vitrines: no ar com a loja fora do app, o destaque gastaria os dias pagos sem ninguém ver
  const { store } = promo;
  if (!(await db.store.count({ where: { id: promo.storeId, ...(await visibleStoreWhere()) } })))
    return fail(
      `${store.name} está fora do app (${offAppReason(store) ?? "plano vencido"}). Recuse o destaque para estornar o pagamento${store.status === "DELETED" ? "" : ", ou aprove quando a loja voltar"}.`,
    );
  const places = adPlaces(promo.adProduct);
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
        // a mesma conta da compra: só quem disputa o lugar na cidade (e na categoria)
        store: adPlaceWhere(promo.adProduct.type, store),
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
    const chosen = options.find((o) => remainingSlots(options.length > 1 && o === window ? overlapping : live, places, o.startsAt < now ? now : o.startsAt, o.endsAt) > 0);
    if (!chosen) return { full: true } as const;
    const done = await tx.promotion.updateMany({
      where: { id: promo.id, status: "PENDING_REVIEW" },
      data: { status: "ACTIVE", rejectReason: null, ...chosen },
    });
    return { changed: done.count > 0, shifted: chosen !== bought } as const;
  });
  if ("full" in result)
    return fail(
      `Sem vaga em ${adPlaceName(promo.adProduct.type, store)}: ${promo.adProduct.name} está com ${places === 1 ? "a única vaga ocupada" : `as ${places} vagas ocupadas`} em pelo menos um dia desse período.`,
    );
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
  const refund = await dropAndRefund(promo.id, "PENDING_REVIEW", { status: "REJECTED", rejectReason: p.data.reason });
  if (!refund) return fail("Este destaque acabou de mudar de situação. Atualize a página.");
  revalidatePromos();
  revalidatePath("/admin/financeiro");
  return ok(refund.count ? "Destaque recusado e pagamento estornado. Devolva o Pix à loja." : "Destaque recusado.");
}

/** Tira um destaque aprovado. Agendado: cancela e estorna. No ar: encerra agora e o pagamento fica, porque parte dos dias já foi usada. */
export async function endPromotion(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const promo = await db.promotion.findUnique({
    where: { id: p.data.id },
    include: { transactions: { where: { status: "PAID" }, select: { id: true } } },
  });
  if (!promo) return fail("Destaque não encontrado.");
  if (promo.status !== "ACTIVE") return fail("Só destaques ativos podem ser encerrados.");
  const now = new Date();
  if (promo.startsAt > now) {
    const refund = await dropAndRefund(promo.id, "ACTIVE", { status: "CANCELLED" });
    if (!refund) return fail("Este destaque acabou de mudar de situação. Atualize a página.");
    revalidatePromos();
    revalidatePath("/admin/financeiro");
    return ok(refund.count ? "Agendamento cancelado e pagamento estornado. Devolva o Pix à loja." : "Agendamento cancelado.");
  }
  await db.promotion.update({ where: { id: promo.id }, data: { status: "EXPIRED", endsAt: now } });
  revalidatePromos();
  // diz o que aconteceu com o dinheiro: a página pode ter sido aberta quando o destaque ainda não tinha começado
  return ok(promo.transactions.length ? "Destaque encerrado. O pagamento não foi estornado." : "Destaque encerrado.");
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
  const product = await db.adProduct.findUnique({ where: { id }, select: { type: true } });
  if (!product) return fail("Produto não encontrado.");
  const shown = AD_SHOWN[product.type];
  if (shown && data.maxActive > shown) {
    const message = `O app mostra até ${shown} neste lugar. Use ${shown} vagas ou menos.`;
    return fail(message, { maxActive: [message] });
  }
  await db.adProduct.update({ where: { id }, data });
  revalidatePromos();
  return ok("Produto atualizado.");
}
