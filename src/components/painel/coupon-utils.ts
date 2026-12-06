import type { BadgeTone } from "@/components/ui/badge";
import { money } from "@/lib/format";

export type CouponLike = {
  active: boolean;
  startsAt: Date;
  endsAt: Date | null;
  maxUses: number | null;
  uses: number;
  discountType: string;
  discountValue: number;
  minOrder: number | null;
};

export type CouponStatus = "ATIVO" | "AGENDADO" | "EXPIRADO" | "ESGOTADO" | "PAUSADO";

export const COUPON_STATUS: Record<CouponStatus, { label: string; tone: BadgeTone }> = {
  ATIVO: { label: "Ativo", tone: "mint" },
  AGENDADO: { label: "Agendado", tone: "sky" },
  EXPIRADO: { label: "Expirado", tone: "neutral" },
  ESGOTADO: { label: "Esgotado", tone: "amber" },
  PAUSADO: { label: "Pausado", tone: "neutral" },
};

export function couponStatus(c: CouponLike, now = new Date()): CouponStatus {
  if (c.endsAt && c.endsAt < now) return "EXPIRADO";
  if (c.maxUses != null && c.uses >= c.maxUses) return "ESGOTADO";
  if (!c.active) return "PAUSADO";
  if (c.startsAt > now) return "AGENDADO";
  return "ATIVO";
}

/** Texto curto do benefício: "15% OFF", "R$ 10 OFF", "Entrega grátis", "Brinde" */
export function couponBenefit(c: Pick<CouponLike, "discountType" | "discountValue">) {
  switch (c.discountType) {
    case "PERCENT":
      return `${c.discountValue}% OFF`;
    case "FIXED":
      return `${money(c.discountValue).replace(",00", "")} OFF`;
    case "FREE_DELIVERY":
      return "Entrega grátis";
    default:
      return "Brinde";
  }
}
