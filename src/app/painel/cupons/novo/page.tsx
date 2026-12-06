import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { todayKey } from "@/lib/queries/merchant";
import { saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Novo cupom" };

export default async function NovoCupomPage() {
  const { store } = await requireMerchant();
  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Cupons" title="Novo cupom" description="Leva menos de um minuto." />
      <CouponForm
        action={saveCoupon}
        storeName={store.name}
        brandColor={store.brandColor}
        coupon={{
          code: "",
          title: "",
          description: "",
          discountType: "PERCENT",
          discountValue: 10,
          minOrder: null,
          startsAt: todayKey(),
          endsAt: "",
          maxUses: null,
          active: true,
        }}
      />
    </div>
  );
}
