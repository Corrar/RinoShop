import type { BadgeTone } from "@/components/ui/badge";
import { storeFeeRange } from "@/lib/delivery-text";
import { money, parseMoney } from "@/lib/format";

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

/** Onde o cupom está para o lojista: "FORA" = ligado e no prazo, mas ninguém vê (entrega grátis sem o que descontar, loja sem produto para a sacola) */
export type CouponPlace = CouponStatus | "FORA";
export const couponPlace = (status: CouponStatus, visible: boolean): CouponPlace => (status === "ATIVO" && !visible ? "FORA" : status);

/** Data completa? Quem digita passa por campo vazio e por ano de cinco dígitos ("20266-12-26") */
export const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day);

/** Soma dias a "2026-12-26"; sem uma data completa devolve "" */
export function addDays(day: string, n: number) {
  if (!isDay(day)) return "";
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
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

type Terms = Pick<CouponLike, "discountType" | "discountValue" | "minOrder"> & { firstOrderOnly: boolean };

/** o título é um texto que o lojista edita: espaço comum, não o espaço fixo do money() */
const plain = (s: string) => s.replace(/\u00a0/g, " ");
const reais = (cents: number) => plain(money(cents).replace(",00", ""));

/** Título pronto a partir das regras: "10% OFF na primeira compra", "Entrega grátis acima de R$ 30" */
export function couponTitle(c: Terms): string {
  if (c.discountType === "GIFT") return c.minOrder ? `Ganhe um brinde acima de ${reais(c.minOrder)}` : "Ganhe um brinde na sua compra";
  // valor ainda em branco: "Desconto na primeira compra", nunca "0% OFF"
  const blank = c.discountValue <= 0 && (c.discountType === "PERCENT" || c.discountType === "FIXED");
  return (blank ? "Desconto" : plain(couponBenefit(c))) + (c.firstOrderOnly ? " na primeira compra" : c.minOrder ? ` acima de ${reais(c.minOrder)}` : "");
}

/**
 * O lojista mudou o valor, o mínimo ou a regra: o título que veio do modelo (ou que já seguia os valores)
 * muda junto, senão continua prometendo o desconto antigo. O que ele escreveu fica como está.
 */
export function followTitle(title: string, before: Terms, after: Terms): string {
  const ready = title === couponTitle(before) || COUPON_TEMPLATES.some((t) => t.coupon.title === title);
  return ready ? couponTitle(after) : title;
}

/** "Válido no primeiro pedido…" veio do modelo: some se o lojista desliga essa regra */
export const followDescription = (description: string, firstOrderOnly: boolean) =>
  !firstOrderOnly && COUPON_TEMPLATES.some((t) => t.coupon.firstOrderOnly && t.coupon.description === description) ? "" : description;

/** O título promete algo diferente das regras do cupom? O cliente lê o título e se frustra na sacola. */
export function titleWarning(title: string, c: Terms): string | null {
  const pct = title.match(/(\d{1,3})\s*%/);
  if (pct && c.discountType !== "PERCENT") return `O título fala em ${pct[1]}%, mas o desconto escolhido é ${plain(couponBenefit(c))}.`;
  if (pct && c.discountValue > 0 && Number(pct[1]) !== c.discountValue) return `O título fala em ${pct[1]}%, mas o desconto é de ${c.discountValue}%.`;
  if (/(entrega|frete)\s+gr[áa]tis/i.test(title) && c.discountType !== "FREE_DELIVERY")
    return "O título promete entrega grátis, mas o tipo escolhido não é “Entrega grátis”.";
  const min = title.match(/(?:acima de|a partir de|m[íi]nim[oa] de)\s*R\$\s*([\d.]+(?:,\d{1,2})?)/i);
  if (min) {
    const cents = parseMoney(min[1]);
    if (!c.minOrder) return `O título fala em ${reais(cents)}, mas o cupom não tem pedido mínimo.`;
    if (cents !== c.minOrder) return `O título fala em ${reais(cents)}, mas o pedido mínimo é ${reais(c.minOrder)}.`;
  }
  if (/primeir[oa]\s+(compra|pedido)/i.test(title) && !c.firstOrderOnly)
    return "O título fala em primeira compra, mas o cupom vale para todos. Ligue “Só no primeiro pedido”.";
  return null;
}

/** Por que o cupom de entrega grátis não serve para ninguém numa loja */
export type CouponIdle = "sem-entrega" | "gratis" | "a-combinar";

/** Motivo de a entrega grátis não descontar nada nesta loja (null = algum bairro paga taxa): é o que a sacola recusa, ver evaluateCoupon */
export function freeDeliveryIdle(store: Parameters<typeof storeFeeRange>[0] & { deliveryAvailable: boolean }): CouponIdle | null {
  if (!store.deliveryAvailable) return "sem-entrega";
  const { max } = storeFeeRange(store);
  return max ? null : max === 0 ? "gratis" : "a-combinar";
}

/** O cupom não vale para ninguém? `idle` vem de freeDeliveryIdle e só pesa no cupom de entrega grátis */
export const couponIsIdle = (discountType: string, idle: CouponIdle | null) => (discountType === "FREE_DELIVERY" ? idle : null);

export const COUPON_IDLE: Record<CouponIdle, { row: string; form: string }> = {
  "sem-entrega": {
    row: "Não aparece no app: sua loja não faz entrega.",
    form: "Sua loja não faz entrega, então este cupom não vale para ninguém e não aparece no app. Escolha outro desconto ou ligue a entrega em Minha loja.",
  },
  gratis: {
    row: "Não vale para ninguém: sua entrega já é grátis.",
    form: "Sua entrega já é grátis, então este cupom não vale para ninguém. Escolha outro desconto.",
  },
  "a-combinar": {
    row: "Não vale para ninguém: sua taxa de entrega é a combinar.",
    form: "Sua taxa de entrega é a combinar, então este cupom não vale para ninguém. Escolha outro desconto ou informe a taxa em Minha loja.",
  },
};

const idleSaved = (idle: CouponIdle) => `Cupom salvo. ${COUPON_IDLE[idle].row}`;
/** Avisos da lista de cupons (?salvo=…) */
const SAVED = {
  novo: "Cupom criado! Ele já aparece na aba Cupons do app.",
  criado: "Cupom criado!",
  agendado: "Cupom agendado: ele aparece no app no dia do início.",
  desligado: "Cupom salvo desligado: ligue quando quiser.",
  encerrado: "Cupom salvo, mas a data de fim já passou: ele não aparece no app.",
  editado: "Cupom atualizado.",
  removido: "Cupom excluído.",
  pausado: "Cupom salvo pausado: seu plano já está no limite de cupons ativos. Pause outro para ligar este.",
  anuncio: "Cupom salvo. Atenção: ele está em um destaque seu e não vale em todos os dias do anúncio.",
  "sem-produto": "Cupom salvo. Sua loja ainda não tem produto para o cliente pôr na sacola. O cupom só aparece quando tiver.",
  "sem-entrega": idleSaved("sem-entrega"),
  gratis: idleSaved("gratis"),
  "a-combinar": idleSaved("a-combinar"),
};
export type SavedKey = keyof typeof SAVED;

/** Texto do aviso; a chave vem do endereço, então a desconhecida não mostra nada */
export const savedText = (key: unknown): string | null => (typeof key === "string" && Object.hasOwn(SAVED, key) ? SAVED[key as SavedKey] : null);

/** Aviso depois de salvar: só diz que o cupom já aparece no app quando ele aparece mesmo */
export function savedKey(o: {
  existing: boolean;
  /** o limite do plano segurou o cupom desligado (couponActiveOnSave) */
  paused: boolean;
  idle: CouponIdle | null;
  status: CouponStatus;
  /** está num anúncio pago em dias em que não vale */
  adGap: boolean;
  /** a loja não tem nada para pôr na sacola (storeHasBagItem): nenhum cupom aparece */
  noBag: boolean;
  /** a loja aparece no app (no ar, sem ser loja de teste) */
  storeLive: boolean;
}): SavedKey {
  // antes do limite do plano: não adianta pausar outro cupom por um que ninguém usa
  if (o.idle) return o.idle;
  if (o.paused) return "pausado";
  if (o.adGap) return "anuncio";
  if (o.noBag && (o.status === "ATIVO" || o.status === "AGENDADO")) return "sem-produto";
  if (o.existing) return "editado";
  if (o.status === "EXPIRADO") return "encerrado";
  if (o.status === "PAUSADO") return "desligado";
  if (!o.storeLive) return "criado";
  return o.status === "AGENDADO" ? "agendado" : "novo";
}

/** "no destaque “X”" / "nos destaques “X” e “Y”" */
const inAds = (titles: string[]) => {
  const names = [...new Set(titles)].map((t) => `“${t}”`);
  return `${names.length === 1 ? "no destaque" : "nos destaques"} ${new Intl.ListFormat("pt-BR").format(names)}`;
};
export const pausedInAdsText = (titles: string[]) =>
  `Cupom pausado. Ele está ${inAds(titles)}: enquanto estiver pausado, quem vier pelo anúncio não consegue usar o código.`;
export const deleteInAdsText = (titles: string[]) =>
  `Este cupom está ${inAds(titles)}. Quem vier pelo anúncio não vai mais conseguir usar o código. Excluir mesmo assim? Esta ação não pode ser desfeita.`;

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
      description: "Não cumulativo com outros descontos.",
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
