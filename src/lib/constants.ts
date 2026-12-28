// Valores permitidos dos campos "String" do schema (mantidos como String no banco).

export const ROLES = ["CUSTOMER", "MERCHANT", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const STORE_STATUS = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"] as const;
export type StoreStatus = (typeof STORE_STATUS)[number];
export const STORE_STATUS_LABEL: Record<StoreStatus, string> = {
  PENDING: "Em análise",
  ACTIVE: "Ativa",
  SUSPENDED: "Suspensa",
  REJECTED: "Recusada",
};

export const DISCOUNT_TYPES = ["PERCENT", "FIXED", "FREE_DELIVERY", "GIFT"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];
export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = {
  PERCENT: "Porcentagem",
  FIXED: "Valor fixo",
  FREE_DELIVERY: "Entrega grátis",
  GIFT: "Brinde",
};

export const AD_TYPES = ["HOME_HERO", "HOME_FEATURED", "CATEGORY_TOP", "SEARCH_TOP"] as const;
export type AdType = (typeof AD_TYPES)[number];
export const AD_TYPE_LABEL: Record<AdType, string> = {
  HOME_HERO: "Banner na página inicial",
  HOME_FEATURED: "Loja em destaque na inicial",
  CATEGORY_TOP: "Topo da categoria",
  SEARCH_TOP: "Topo da busca",
};

export const PROMOTION_STATUS = [
  "PENDING_PAYMENT",
  "PENDING_REVIEW",
  "ACTIVE",
  "REJECTED",
  "EXPIRED",
  "CANCELLED",
] as const;
export type PromotionStatus = (typeof PROMOTION_STATUS)[number];
export const PROMOTION_STATUS_LABEL: Record<PromotionStatus, string> = {
  PENDING_PAYMENT: "Aguardando pagamento",
  PENDING_REVIEW: "Em análise",
  ACTIVE: "No ar",
  REJECTED: "Recusado",
  EXPIRED: "Encerrado",
  CANCELLED: "Cancelado",
};

export const SUBSCRIPTION_STATUS = ["FREE", "TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUS)[number];
export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  FREE: "Gratuito",
  TRIAL: "Período de teste",
  ACTIVE: "Ativa",
  PAST_DUE: "Pagamento pendente",
  CANCELLED: "Cancelada",
};

export const TRANSACTION_TYPES = ["AD", "SUBSCRIPTION", "OTHER"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const TRANSACTION_TYPE_LABEL: Record<TransactionType, string> = {
  AD: "Destaques",
  SUBSCRIPTION: "Assinaturas",
  OTHER: "Outros",
};

export const TRANSACTION_STATUS = ["PENDING", "PAID", "REFUNDED", "FAILED", "CANCELLED"] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUS)[number];
export const TRANSACTION_STATUS_LABEL: Record<TransactionStatus, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  REFUNDED: "Estornado",
  FAILED: "Falhou",
  CANCELLED: "Cancelado",
};

export const PAYMENT_METHODS = ["PIX", "CARD", "BOLETO", "MANUAL"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const EXPENSE_CATEGORIES = ["INFRA", "MARKETING", "PESSOAL", "TAXAS", "IMPOSTOS", "OUTROS"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  INFRA: "Infraestrutura",
  MARKETING: "Marketing",
  PESSOAL: "Pessoal",
  TAXAS: "Taxas",
  IMPOSTOS: "Impostos",
  OUTROS: "Outros",
};

export const EVENT_TYPES = [
  "VIEW",
  "WHATSAPP_CLICK",
  "PHONE_CLICK",
  "MAP_CLICK",
  "INSTAGRAM_CLICK",
  "COUPON_COPY",
  "AD_IMPRESSION",
  "AD_CLICK",
  "FAVORITE",
  /** produto enviado num pedido pelo WhatsApp (alimenta o "Top 10 mais pedidos") */
  "PRODUCT_ORDER",
  /** link da loja ou de um produto compartilhado (refId = produto) */
  "SHARE",
  /** o lojista baixou uma peça do kit de divulgação ou copiou/mandou o link (só servidor) */
  "KIT_SHARE",
  /** funil do primeiro pedido (admin): pôs item na sacola */
  "CART_ADD",
  /** funil: apertou "Enviar pedido" */
  "CHECKOUT_TRY",
  /** funil: o envio travou (refId = motivo, ver BLOCK_REASONS em src/lib/funnel.ts) */
  "CHECKOUT_BLOCK",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/**
 * refId do WHATSAPP_CLICK quando o WhatsApp abre para mandar um pedido ou orçamento feito no app: já conta
 * como pedido, não é contato com a loja. Botão novo que mande o pedido entra aqui.
 */
export const ORDER_WHATSAPP_REFS = ["order", "order-auto", "quote", "enroll"] as const;
/** refId do "Perguntar sobre este item": é contato com a loja, então fica fora da lista acima */
export const ITEM_ASK_REF = "item-ask";
/** Filtro dos eventos para contar contatos. O `null` vai à parte: só com `notIn` o SQL descarta quem não tem refId */
export const CONTACT_REFS = { OR: [{ refId: null }, { refId: { notIn: [...ORDER_WHATSAPP_REFS] as string[] } }] };

export const EVENT_SOURCES = ["HOME", "SEARCH", "CATEGORY", "AD", "COUPONS", "DIRECT", "FAVORITES", "QR"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];
export const EVENT_SOURCE_LABEL: Record<EventSource, string> = {
  HOME: "Página inicial",
  SEARCH: "Busca",
  CATEGORY: "Categorias",
  AD: "Destaques pagos",
  COUPONS: "Cupons",
  DIRECT: "Direto / link",
  FAVORITES: "Favoritos",
  // cartaz, imagem de status e link do kit de divulgação (?from=qr)
  QR: "Cartaz e QR code",
};

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

// Paleta "vivid" dos cards (mesma família do fivebot)
export const VIVID = {
  amber: "#FFB938",
  lavender: "#C9B8FF",
  mint: "#12B886",
  coral: "#EE5641",
  pink: "#DE48AD",
  sky: "#6CC4FF",
  bone: "#E8E6E1",
} as const;

/* ------------------------------- pedidos pelo app ------------------------------- */

export const ORDER_STATUS = ["NEW", "ACCEPTED", "READY", "COMPLETED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
/** Em andamento (aparecem no quadro da loja e são acompanhados pelo cliente) */
export const OPEN_ORDER_STATUS: OrderStatus[] = ["NEW", "ACCEPTED", "READY"];

/** Rótulo do status; "READY" muda conforme entrega ou retirada */
export function orderStatusLabel(status: string, mode?: string | null, service = false, madeToOrder = false, scheduled = false): string {
  switch (status) {
    case "NEW":
      return "Aguardando a loja";
    case "ACCEPTED":
      // agendado: aceito agora, preparado só na hora combinada. Encomenda já conta como em preparo
      if (scheduled && !madeToOrder) return "Agendado";
      return service ? "Confirmado" : "Em preparo";
    case "READY":
      if (mode === "DELIVERY") return service ? "Profissional a caminho" : "Saiu para entrega";
      return service ? "Pronto para atender" : "Pronto para retirar";
    case "COMPLETED":
      if (service) return "Concluído";
      return mode === "DELIVERY" ? "Entregue" : "Retirado";
    case "CANCELLED":
      return "Cancelado";
    default:
      return status;
  }
}

/** Próximo passo que a loja pode dar a partir de cada status */
export const ORDER_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  NEW: "ACCEPTED",
  ACCEPTED: "READY",
  READY: "COMPLETED",
};

/** Botão do próximo passo; em serviço, com as mesmas palavras que o cliente vê no pedido. `booked`: atendimento com dia ou hora marcada */
export function orderNextLabel(status: string, mode?: string | null, service = false, booked = false): string | null {
  switch (status) {
    case "NEW":
      return booked ? "Aceitar horário" : "Aceitar pedido";
    case "ACCEPTED":
      return orderStatusLabel("READY", mode, service);
    case "READY":
      if (service) return "Marcar como concluído";
      return mode === "DELIVERY" ? "Marcar como entregue" : "Marcar como retirado";
    default:
      return null;
  }
}

export const CANCEL_REASONS = [
  "Item em falta",
  "Loja fechada ou sem atendimento agora",
  "Endereço fora da área de entrega",
  "Não conseguimos falar com o cliente",
  "Pedido duplicado",
  "Cliente pediu para cancelar",
] as const;


/** Número do pedido com zeros à esquerda: #0042 */
export const orderNumber = (n: number | null | undefined) => (n ? `#${String(n).padStart(4, "0")}` : "");

/** categoria de quem escolhe só "Outro" no cadastro de empresa */
export const OTHER_CATEGORY_SLUG = "outros";

/** Fase do app: com true, a marca leva a etiqueta "Beta". Para tirar, é só mudar para false. */
export const APP_BETA = true;

/** Minutos de pedido sem aceite até lembrar a loja e mostrar o aviso ao cliente */
export const ORDER_WAIT_ALERT_MIN = 5;
