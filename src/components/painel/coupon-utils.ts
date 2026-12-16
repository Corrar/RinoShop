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

/**
 * Campos com que o formulário de cupom novo abre: do zero, ou já preenchido por um modelo.
 * O modelo "Boas-vindas" precisa chegar com a regra de primeiro pedido ligada, senão o título
 * promete "primeira compra" e o cupom vale para todo mundo.
 */
export function newCouponBase(model?: CouponTemplate | null) {
  const firstOrderOnly = Boolean(model?.coupon.firstOrderOnly);
  return {
    code: "",
    title: "",
    description: "",
    discountType: "PERCENT",
    discountValue: 10,
    minOrder: null as number | null,
    ...model?.coupon,
    oncePerCustomer: true,
    firstOrderOnly,
  };
}

export type CouponTemplate = {
  key: string;
  emoji: string;
  label: string;
  hint: string;
  coupon: {
    code: string;
    title: string;
    description: string;
    discountType: string;
    /** % ou centavos */
    discountValue: number;
    minOrder: number | null;
    /** só no primeiro pedido do cliente na loja */
    firstOrderOnly?: boolean;
  };
};

/** Modelos prontos: o lojista começa de um cupom que já funciona e só ajusta */
export const COUPON_TEMPLATES: CouponTemplate[] = [
  {
    key: "boas-vindas",
    emoji: "🎉",
    label: "Boas-vindas",
    hint: "10% na primeira compra",
    coupon: {
      code: "BEMVINDO10",
      title: "10% OFF na primeira compra",
      description: "Válido no primeiro pedido de cada cliente na loja.",
      discountType: "PERCENT",
      discountValue: 10,
      minOrder: null,
      firstOrderOnly: true,
    },
  },
  {
    key: "entrega-gratis",
    emoji: "🛵",
    label: "Entrega grátis",
    hint: "Acima de R$ 30",
    coupon: {
      code: "FRETEGRATIS",
      title: "Entrega grátis acima de R$ 30",
      description: "Válido para entregas na cidade.",
      discountType: "FREE_DELIVERY",
      discountValue: 0,
      minOrder: 3000,
    },
  },
  {
    key: "volte-sempre",
    emoji: "🔁",
    label: "Volte sempre",
    hint: "R$ 5 no próximo pedido",
    coupon: {
      code: "VOLTA5",
      title: "R$ 5 OFF no seu próximo pedido",
      description: "Pedido mínimo de R$ 40. Não cumulativo.",
      discountType: "FIXED",
      discountValue: 500,
      minOrder: 4000,
    },
  },
  {
    key: "brinde",
    emoji: "🎁",
    label: "Brinde",
    hint: "Um mimo na compra",
    coupon: {
      code: "MIMO",
      title: "Ganhe um brinde na sua compra",
      description: "Brinde conforme disponibilidade do dia.",
      discountType: "GIFT",
      discountValue: 0,
      minOrder: null,
    },
  },
];
