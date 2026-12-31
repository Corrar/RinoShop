import type { StoreZone } from "@/lib/store-zone";
import type { StoreSocialLink } from "@/lib/socials";
import type { LoyaltyRules, RewardProduct } from "@/lib/loyalty";
import type { CardLook } from "@/lib/loyalty-look";
import type { ChangeHours } from "@/lib/booking";
import type { StoreKind } from "@/lib/verticals";
import type { PiecePhoto } from "@/lib/piece-photos";
import type { Variant } from "@/lib/variants";
import type { DeliveryZone, GoneChoice, MonthOffer, OptionGroup, PaymentMethod } from "@/lib/cart";
import type { CartCoupon } from "@/lib/cart";
import type { Measure } from "@/lib/measure";
import type { EventSource } from "@/lib/constants";
import type { ServiceQuestion } from "@/lib/service-questions";
import type { ChoiceAsk } from "@/lib/choice-ask";
import type { SaleWindow } from "@/lib/sale-hours";
import type { StoreCourse } from "@/lib/courses-server";

/* Tipos serializáveis passados do servidor para os componentes da página da loja */

export type MenuProduct = {
  id: string;
  name: string;
  description: string;
  price: number;
  promoPrice: number | null;
  /** FIXED | FROM ("a partir de") | QUOTE (sob orçamento) */
  priceType: string;
  /** por kg ou medida: o preço é de 1 unidade dela (null = por item) */
  measure: Measure | null;
  /** "Serve até N pessoas" (null = não informado; por kg fica em measure.serves) */
  serves?: number | null;
  imageUrl: string | null;
  /** roupa e serviço: as outras fotos (a principal é `imageUrl`); ausente = só uma */
  photos?: PiecePhoto[];
  section: string;
  available: boolean;
  /** estoque com controle (null = sem controle) */
  stock: number | null;
  /** roupa: unidades de cada tamanho e cor (ausente ou vazio = a peça não controla por tamanho) */
  variants?: readonly Variant[];
  /** sob encomenda: prazo em dias depois que a loja aceita (null = pronta entrega) */
  leadTimeDays: number | null;
  featured: boolean;
  /** posição entre os mais pedidos da loja (1 = mais pedido); null = fora do ranking */
  topRank: number | null;
  /** ilustração quando não há foto (productEmoji) */
  emoji: string;
  /** adicionais e variações (sem o que acabou) */
  options: OptionGroup[];
  /** adicionais que acabaram: a sacola que já tinha diz qual */
  gone?: GoneChoice[];
  /** itens do combo (vazio = produto comum) e quanto sairiam separados, em centavos */
  combo: { name: string; qty: number }[];
  apart: number;
  /** dias e horários de venda (vazio = sempre) */
  windows: SaleWindow[];
  /** fora do dia ou horário de venda agora */
  offHours: boolean;
  /** serviço: duração aproximada em minutos (null = não informada) */
  durationMin: number | null;
  /** serviço: perguntas que o cliente responde antes de pôr na sacola */
  questions: ServiceQuestion[];
  /** sabor, cor… que a loja descreveu sem cadastrar: o cliente diz antes de pôr na sacola */
  asks: ChoiceAsk[];
  /** remédio de venda sob prescrição: o cliente precisa apresentar a receita */
  requiresPrescription: boolean;
  /** curso com mensalidade: `price` é o valor por mês, e ele nunca vai para a sacola */
  course?: StoreCourse;
  /** serviço por mês: as durações são a quantidade de `options`, e o preço de cada uma é o do período todo */
  monthly?: MonthOffer;
  /** roupa: quando a peça entrou na loja (ms), para as Novidades */
  createdAt?: number;
};

export type MenuSection = { id: string; label: string; items: MenuProduct[] };

export type StoreCoupon = CartCoupon & {
  description: string;
  endsAt: string | null;
  /** cupom pessoal, ganho por indicação */
  mine?: boolean;
};

export type StoreBasics = {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  /** selo azul: dados da empresa conferidos */
  verified: boolean;
  /** nota média (null = ainda sem avaliação) */
  ratingAvg: number | null;
  ratingCount: number;
  brandColor: string;
  source: EventSource;
  /** telefone do WhatsApp (dígitos) — null = loja sem WhatsApp */
  whatsapp: string | null;
  /** false = loja pausou os pedidos pelo app */
  acceptingOrders: boolean;
  /** pausa com hora marcada: "volta às 14:40" (null = sem hora ou não pausada) */
  pausedLabel: string | null;
  /** fim da pausa com hora marcada (ms): a página aberta volta a receber pedidos sozinha */
  pausedUntil: number | null;
  address: string | null;
  neighborhood: string;
  /** cidade e UF da loja: é para lá que a entrega vai */
  city: string;
  state: string;
  open: boolean;
  openLabel: string;
  /** horário cru (JSON): a sacola recalcula aberta/fechada enquanto a página fica aberta */
  openingHours?: string | null;
  /** fuso da cidade da loja: aberta, "hoje" e os horários são no relógio dela */
  tz: StoreZone;
  /** a hora (ms) em que o servidor montou a página: a primeira pintura usa a mesma no aparelho */
  renderedAt?: number;
  /** com a loja fechada, o cliente pode agendar o pedido para quando ela abrir */
  acceptsScheduled?: boolean;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryFee: number | null;
  /** taxa por bairro (vazio = taxa única) */
  deliveryZones: DeliveryZone[];
  deliveryZonesOnly: boolean;
  /** bairros da cidade para o endereço de entrega */
  cityNeighborhoods: string[];
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  /** tipo de loja (comida, moda, serviço…) para textos e rótulos */
  kind: StoreKind;
  /** açaí e doces: o exemplo da observação fala de doce */
  sweets?: boolean;
  /** garagem sem produtos: não tem sacola, entrega nem retirada; é tudo por conversa */
  garage?: boolean;
  /** só tem cursos: nada de sacola, entrega ou retirada; a pessoa pede matrícula */
  school?: boolean;
  /** recebe pedido de orçamento pelo app agora ("O que você precisa?"); calculado no servidor */
  quoteRequest?: boolean;
  /** ramo do serviço (service-kinds.ts), para o exemplo do pedido de orçamento */
  serviceKind?: string | null;
  /** loja de serviço com horário marcado ligado: serviço com duração pode ser marcado com a loja fechada */
  timeBooking?: boolean;
  /** horário marcado que entra confirmado, sem a loja aceitar */
  autoBooking?: boolean;
  /** até quantas horas antes o cliente remarca e cancela pelo app (null = só falando com a loja) */
  changeHours?: ChangeHours | null;
  /** formas de pagamento que a loja aceita */
  payments: PaymentMethod[];
  /** a loja recebe Pix pelo app (só o sim/não: a chave nunca vai para a página) */
  pixEnabled?: boolean;
  /** quem está vendo entrou na conta (cupom de uso único só vale com conta) */
  loggedIn?: boolean;
  /** quem está vendo já tem pedido (não cancelado) nesta loja: cupom de boas-vindas não vale */
  returning?: boolean;
  /** cupons de uso único que quem está vendo já usou nesta loja */
  usedCoupons?: string[];
  /** cartão fidelidade (null = loja sem programa e cliente sem prêmio guardado) */
  loyalty: StoreLoyalty | null;
};

export type StoreLoyalty = {
  rules: LoyaltyRules;
  /** cartão de quem está vendo (null = sem conta ou sem selo ainda) */
  card: { stamps: number; rewards: number; stampedToday: boolean } | null;
  loggedIn: boolean;
  /** o dono vendo a própria loja (não junta selo nem usa prêmio) */
  isOwner: boolean;
  /** trabalha na loja: não junta selo, mas usa o prêmio que já tinha */
  isStaff: boolean;
  /** prêmio PRODUCT: o produto como está agora (null = outro tipo, ou produto apagado) */
  rewardProduct: (RewardProduct & { imageUrl: string | null; quickAdd: boolean }) | null;
  /** "40% off", "R$ 20,00 de desconto", "1 Bolo de pote de ninho" */
  label: string;
  /** visual do cartão (cores já com contraste) */
  look: CardLook;
  /** logo da loja (selo com o logo) */
  logoUrl: string | null;
};

/** âncora da lista de produtos/serviços na página da loja */
export const CATALOG_ANCHOR = "catalogo";

export type StoreContacts = {
  whatsapp: string | null;
  phone: string | null;
  phoneLabel: string | null;
  whatsappLabel: string | null;
  websiteLabel: string | null;
  maps: string | null;
  /** Instagram, Facebook, TikTok e YouTube preenchidos, na ordem fixa */
  socials: StoreSocialLink[];
  website: string | null;
};

export type StoreInfoData = {
  address: string | null;
  description: string;
  /** 0..6 (0 = domingo) */
  todayIdx: number;
  hours: Record<string, [string, string][]>;
  since: string;
  priceLevel: number;
  contacts: StoreContacts;
  /**
   * posição no mapa (null = sem endereço). approx = a rua não foi achada no mapa:
   * mostra a região da cidade, sem cravar o pino
   */
  geo: { lat: number; lng: number; approx?: boolean } | null;
  street: string | null;
  neighborhood: string;
};
