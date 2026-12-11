import { Banknote, Bike, Gift, Percent, Repeat, Sparkles, type LucideIcon } from "lucide-react";

/** Ícones de traço do painel para os tipos de desconto (no app do cliente seguem as ilustrações) */
export const COUPON_TYPE_ICON: Record<string, LucideIcon> = {
  PERCENT: Percent,
  FIXED: Banknote,
  FREE_DELIVERY: Bike,
  GIFT: Gift,
};

/** Ícones dos modelos prontos */
export const COUPON_TEMPLATE_ICON: Record<string, LucideIcon> = {
  "boas-vindas": Sparkles,
  "entrega-gratis": Bike,
  "volte-sempre": Repeat,
  brinde: Gift,
};

export const couponTypeIcon = (type: string) => COUPON_TYPE_ICON[type] ?? Gift;
export const couponTemplateIcon = (key: string) => COUPON_TEMPLATE_ICON[key] ?? Sparkles;
