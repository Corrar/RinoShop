import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { PageHeader } from "@/components/ui/misc";
import { CouponForm } from "@/components/painel/coupon-form";
import { COUPON_TEMPLATES } from "@/components/painel/coupon-utils";
import { todayKey } from "@/lib/queries/merchant";
import { saveCoupon } from "../actions";

export const metadata: Metadata = { title: "Novo cupom" };

export default async function NovoCupomPage({ searchParams }: PageProps<"/painel/cupons/novo">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const model = COUPON_TEMPLATES.find((t) => t.key === sp.modelo);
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
        store={{ name: store.name, brandColor: store.brandColor, logoUrl: store.logoUrl }}
        coupon={{
          code: "",
          title: "",
          description: "",
          discountType: "PERCENT",
          discountValue: 10,
          minOrder: null,
          ...model?.coupon,
          startsAt: todayKey(),
          endsAt: "",
          maxUses: null,
          oncePerCustomer: true,
          firstOrderOnly: false,
          active: true,
        }}
      />
    </div>
  );
}
