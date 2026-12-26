import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { COUPON_TEMPLATES, couponIsIdle, freeDeliveryIdle, newCouponBase } from "@/components/painel/coupon-utils";
import { localDayKey } from "@/lib/dates";
import { storeHasBagItem } from "@/lib/queries/app-orders";
import { storeZone } from "@/lib/store-zone";
import { saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Novo cupom" };

export default async function NovoCupomPage({ searchParams }: PageProps<"/painel/cupons/novo">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const idle = freeDeliveryIdle(store);
  const model = COUPON_TEMPLATES.find((t) => t.key === sp.modelo && !couponIsIdle(t.coupon.discountType, idle));
  const tz = storeZone(store.state);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        eyebrow="Cupons"
        title={model ? `Cupom de ${model.label.toLowerCase()}` : "Novo cupom"}
        description="Leva menos de um minuto — a prévia mostra como fica no app."
      />
      <CouponForm
        key={model?.key ?? "zero"}
        template={model?.key}
        action={saveCoupon}
        store={{ name: store.name, brandColor: store.brandColor, logoUrl: store.logoUrl, tz, idle, noBag: !(await storeHasBagItem(store.id)) }}
        coupon={{
          ...newCouponBase(model),
          startsAt: localDayKey(new Date(), tz),
          endsAt: "",
          maxUses: null,
          active: true,
        }}
      />
    </div>
  );
}
