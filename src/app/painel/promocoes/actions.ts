"use server";

import { redirect } from "next/navigation";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { dealOver, dealSchema, dealState, type DealSaved } from "@/components/painel/deal-utils";
import { requireMerchant } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { PAYMENT_NAME, parsePayments, paymentsText } from "@/lib/cart";
import { MAX_DEALS, parseDeal } from "@/lib/deal";
import { dealItemWhere } from "@/lib/deal-items";
import { elsewhereText } from "@/lib/opened-mark";
import { slotDay } from "@/lib/preferred-slot";
import { lockStore } from "@/lib/product-import-save";
import { revalidatePath } from "@/lib/public-cache";
import { dealSelect, usableDeals, usefulDeal } from "@/lib/queries/deals";
import { storeZone } from "@/lib/store-zone";
import { normalize } from "@/lib/utils";

/** A promoção, só se for da loja de quem está no painel */
async function ownedDeal(id: string) {
  const { store } = await requireMerchant();
  const deal = typeof id === "string" && id ? await db.storeDeal.findFirst({ where: { id, storeId: store.id } }) : null;
  return { store, deal };
}

function revalidate(slug: string) {
  revalidatePath("/painel/promocoes");
  revalidatePath("/painel");
  revalidatePath(`/loja/${slug}`);
}

const wrong = (field: string, message: string): ActionState => ({ ok: false, message, errors: { [field]: [message] } });

export async function saveDeal(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("id") ?? "");
  const { store, deal: existing } = await ownedDeal(id);
  if (id && !existing) return { ok: false, message: "Promoção não encontrada." };
  const tz = storeZone(store.state);
  const now = new Date();
  const parsed = dealSchema(slotDay(now, 0, tz)).safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;
  // hoje, num horário que já acabou: nasceria terminada
  if (dealOver(parseDeal({ id, ...data }), now, tz, store.openingHours)) return wrong(checked(fd, "timed") ? "from" : "day", "Esse horário já passou hoje. Escolha outro.");

  // o que a loja não oferece ninguém conseguiria usar
  const accepted = parsePayments(store.payments);
  const refused = data.payWith.find((p) => !accepted.includes(p));
  if (refused) return wrong("payWith", `Sua loja não aceita ${refused === "PIX" ? "Pix" : PAYMENT_NAME[refused].toLowerCase()}. Escolha ${paymentsText(accepted)}.`);
  if (data.receive === "DELIVERY" && !store.deliveryAvailable) return wrong("receive", "Sua loja não faz entrega. Escolha outra opção.");
  if (data.receive === "PICKUP" && !store.pickupAvailable) return wrong("receive", "Sua loja não faz retirada. Escolha outra opção.");

  let made = "";
  const res = await db.$transaction(async (tx): Promise<ActionState> => {
    // com a loja travada: a contagem não passa do limite e a seção não muda de nome no meio
    await lockStore(tx, store.id);
    if (data.sections.length || data.getSections.length) {
      const names = (await tx.product.findMany({ where: dealItemWhere(store.id), distinct: ["section"], select: { section: true } })).map((p) => p.section.trim()).filter(Boolean);
      for (const field of ["sections", "getSections"] as const) {
        const real = data[field].map((s) => names.find((n) => normalize(n) === normalize(s)));
        const lost = data[field].filter((_, i) => !real[i]);
        if (lost.length) return wrong(field, `A seção ${lost[0].slice(0, 40)} não existe mais. Escolha outra.`);
        data[field] = [...new Set(real as string[])];
      }
    }
    for (const field of ["productIds", "getProductIds"] as const)
      if (data[field].length && (await tx.product.count({ where: { ...dealItemWhere(store.id), id: { in: data[field] } } })) !== data[field].length)
        return wrong(field, "Um dos itens não está mais na sua loja. Confira a lista.");
    if (existing) {
      // apagada, ou mudada, em outra aba enquanto esta estava aberta
      const now = await tx.storeDeal.findFirst({ where: { id: existing.id, storeId: store.id } });
      if (!now) return { ok: false, message: "Promoção não encontrada." };
      const elsewhere = elsewhereText("deal", fd.get("opened"), now, data);
      if (elsewhere) return { ok: false, message: elsewhere };
      await tx.storeDeal.updateMany({ where: { id: now.id, storeId: store.id }, data });
      return null;
    }
    if ((await tx.storeDeal.count({ where: { storeId: store.id } })) >= MAX_DEALS)
      return { ok: false, message: `Você já tem ${MAX_DEALS} promoções. Apague uma antiga para criar outra.` };
    made = (await tx.storeDeal.create({ data: { ...data, storeId: store.id }, select: { id: true } })).id;
    return null;
  });
  if (res) return res;

  revalidate(store.slug);
  let key: DealSaved = existing ? (existing.active ? "editada" : "pausada") : "marcada";
  if (!existing) {
    const seen = (await db.store.count({ where: { AND: [await visibleStoreWhere(), { id: store.id, isTest: false }] } })) > 0;
    if (!seen) key = "criada";
    // entrega grátis onde não se cobra entrega, item esgotado: a lista diz o motivo
    else if (!usableDeals(await db.storeDeal.findMany({ where: { id: made, ...usefulDeal }, select: dealSelect })).length) key = "escondida";
    else if (dealState(parseDeal({ id, ...data }), true, now, tz, store.openingHours).key === "LIVE") key = "nova";
  }
  redirect(`/painel/promocoes?salvo=${key}`);
}

/** Liga ou pausa. `next`: o estado desejado (dois toques rápidos não se anulam) */
export async function setDealActive(id: string, next: boolean): Promise<{ ok: boolean; message?: string }> {
  const { store, deal } = await ownedDeal(id);
  if (!deal) return { ok: false, message: "Promoção não encontrada." };
  const active = next === true;
  if (active && dealOver(parseDeal(deal), new Date(), storeZone(store.state), store.openingHours)) return { ok: false, message: "Essa promoção já terminou. Edite e escolha outro dia." };
  if (active === deal.active) return { ok: true };
  await db.storeDeal.updateMany({ where: { id: deal.id, storeId: store.id }, data: { active } });
  revalidate(store.slug);
  return { ok: true };
}

/** Apaga de vez. Os pedidos feitos com ela guardam o nome e o desconto */
export async function deleteDeal(id: string) {
  const { store, deal } = await ownedDeal(id);
  if (!deal) return { ok: false, message: "Promoção não encontrada." };
  await db.storeDeal.deleteMany({ where: { id: deal.id, storeId: store.id } });
  revalidate(store.slug);
  redirect("/painel/promocoes?salvo=apagada");
}
