import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { freeDeliveryIdle } from "@/components/painel/coupon-utils";
import { openedMark } from "@/lib/opened-mark";
import { storeHasBagItem } from "@/lib/queries/app-orders";
import { adsWithCoupon } from "@/lib/queries/ad-coupons";
import { getCouponCopies, localDayKey } from "@/lib/queries/merchant";
import { storeZone } from "@/lib/store-zone";
import { deleteCoupon, saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Editar cupom" };

export default async function EditarCupomPage({ params }: PageProps<"/painel/cupons/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const c = await db.coupon.findFirst({ where: { id, storeId: store.id, userId: null } });
  if (!c) notFound();
  const [copies, ads, hasBag] = await Promise.all([getCouponCopies(store.id).then((m) => m.get(c.id) ?? 0), adsWithCoupon(c.id), storeHasBagItem(store.id)]);
  const tz = storeZone(store.state);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader eyebrow="Cupons" title={c.code} description={c.title} />
      <CouponForm
        action={saveCoupon}
        opened={openedMark("coupon", c)}
        deleteAction={deleteCoupon.bind(null, c.id)}
        store={{ name: store.name, brandColor: store.brandColor, logoUrl: store.logoUrl, tz, idle: freeDeliveryIdle(store), noBag: !hasBag }}
        copies={copies}
        adTitles={ads.map((a) => a.title)}
        coupon={{
          id: c.id,
          code: c.code,
          title: c.title,
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountValue,
          minOrder: c.minOrder,
          startsAt: localDayKey(c.startsAt, tz),
          endsAt: c.endsAt ? localDayKey(c.endsAt, tz) : "",
          maxUses: c.maxUses,
          oncePerCustomer: c.oncePerCustomer,
          firstOrderOnly: c.firstOrderOnly,
          active: c.active,
          uses: c.uses,
        }}
      />
    </div>
  );
}
