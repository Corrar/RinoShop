import type { StoreKind } from "@/lib/verticals";
import type { DeliveryZone, OptionGroup } from "@/lib/cart";
import type { CartCoupon } from "@/lib/cart";
import type { EventSource } from "@/lib/constants";

/* Tipos serializáveis passados do servidor para os componentes da página da loja */

export type MenuProduct = {
  id: string;
  name: string;
  description: string;
  price: number;
  promoPrice: number | null;
  imageUrl: string | null;
  section: string;
  available: boolean;
  /** estoque com controle (null = sem controle) */
  stock: number | null;
  featured: boolean;
  /** posição entre os mais pedidos da loja (1 = mais pedido); null = fora do ranking */
  topRank: number | null;
  /** ilustração quando não há foto (productEmoji) */
  emoji: string;
  /** adicionais e variações */
  options: OptionGroup[];
};

export type MenuSection = { id: string; label: string; items: MenuProduct[] };

export type StoreCoupon = CartCoupon & { description: string; endsAt: string | null };

export type StoreBasics = {
  id: string;
  slug: string;
  name: string;
  brandColor: string;
  source: EventSource;
  /** telefone do WhatsApp (dígitos) — null = loja sem WhatsApp */
  whatsapp: string | null;
  /** false = loja pausou os pedidos pelo app */
  acceptingOrders: boolean;
  address: string | null;
  neighborhood: string;
  open: boolean;
  openLabel: string;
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
};

export type StoreContacts = {
  whatsapp: string | null;
  phone: string | null;
  phoneLabel: string | null;
  whatsappLabel: string | null;
  instagramLabel: string | null;
  websiteLabel: string | null;
  maps: string | null;
  instagram: string | null;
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
