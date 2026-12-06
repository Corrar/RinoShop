import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { localDayKey } from "@/lib/queries/merchant";
import { deleteCoupon, saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Editar cupom" };

export default async function EditarCupomPage({ params }: PageProps<"/painel/cupons/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const c = await db.coupon.findFirst({ where: { id, storeId: store.id } });
  if (!c) notFound();
  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Cupons" title={c.code} description={c.title} />
      <CouponForm
        action={saveCoupon}
        deleteAction={deleteCoupon.bind(null, c.id)}
        storeName={store.name}
        brandColor={store.brandColor}
        coupon={{
          id: c.id,
          code: c.code,
          title: c.title,
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountValue,
          minOrder: c.minOrder,
          startsAt: localDayKey(c.startsAt),
          endsAt: c.endsAt ? localDayKey(c.endsAt) : "",
          maxUses: c.maxUses,
          active: c.active,
          uses: c.uses,
        }}
      />
    </div>
  );
}
