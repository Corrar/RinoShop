import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { couponTone } from "@/components/site/coupon-stub";
import { getCouponCopies, localDayKey } from "@/lib/queries/merchant";
import { deleteCoupon, saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Editar cupom" };

export default async function EditarCupomPage({ params }: PageProps<"/painel/cupons/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const c = await db.coupon.findFirst({ where: { id, storeId: store.id } });
  if (!c) notFound();
  const copies = (await getCouponCopies(store.id)).get(c.id) ?? 0;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader eyebrow="Cupons" emoji={couponTone(c.discountType).emoji} title={c.code} description={c.title} />
      <CouponForm
        action={saveCoupon}
        deleteAction={deleteCoupon.bind(null, c.id)}
        store={{ name: store.name, brandColor: store.brandColor, logoUrl: store.logoUrl }}
        copies={copies}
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
