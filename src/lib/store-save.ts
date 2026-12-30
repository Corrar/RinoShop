/**
 * "Minha loja" mostra um assunto por vez, mas o formulário é um só e vai inteiro no salvar. Com a tela
 * aberta desde cedo, trocar a capa devolvia a chave Pix e o horário antigos por cima do que mudou em
 * outro aparelho. A tela manda a lista do que mudou e só isso é gravado.
 * Funções puras, usadas no navegador e no servidor.
 */
import { NO_TRADE } from "./trade-kits";
import { cleanTradeKey, type TradeKey } from "./trade-packs";

/** O que "Profissão" guarda: uma delas, "Outra" (vence o nome da loja) ou null, que é não ter dito */
export type TradeChoice = TradeKey | typeof NO_TRADE | null;
export const readTrade = (v: unknown): TradeChoice => (v === NO_TRADE ? NO_TRADE : cleanTradeKey(v));

// o que só faz sentido junto vai junto (o ponto do GPS é o deste endereço)
const PLACE = ["address", "neighborhood"] as const;
const TIMES = ["deliveryTimeMin", "deliveryTimeMax"] as const;
const ZONES = ["deliveryZones", "deliveryZonesOnly"] as const;

/** campo da tela → colunas da loja que ele grava */
const COLUMNS = {
  name: ["name"],
  tagline: ["tagline"],
  description: ["description"],
  // a segunda categoria sai quando fica igual à principal
  categoryId: ["categoryId", "extraCategoryId"],
  extraCategoryId: ["extraCategoryId"],
  priceLevel: ["priceLevel"],
  tags: ["tags"],
  logo: ["logoUrl"],
  cover: ["coverUrl"],
  color: ["brandColor"],
  whatsapp: ["whatsapp"],
  phone: ["phone"],
  website: ["website"],
  email: ["email"],
  instagram: ["instagram"],
  facebook: ["facebook"],
  tiktok: ["tiktok"],
  youtube: ["youtube"],
  payments: ["payments"],
  pixKey: ["pixKey"],
  address: PLACE,
  neighborhood: PLACE,
  gps: PLACE,
  pickup: ["pickupAvailable"],
  delivery: ["deliveryAvailable"],
  fee: ["deliveryFee"],
  tMin: TIMES,
  tMax: TIMES,
  zones: ZONES,
  zonesOnly: ZONES,
  hours: ["openingHours"],
  scheduled: ["acceptsScheduled"],
  trade: ["trade"],
  serviceKind: ["serviceKind"],
  agenda: ["serviceAgenda"],
  booking: ["booking"],
  services: ["offersServices"],
  onRequest: ["catalogOnRequest"],
  garage: ["sellsVehicles"],
} as const satisfies Record<string, readonly string[]>;

export type StoreField = keyof typeof COLUMNS;
export const STORE_FIELDS = Object.keys(COLUMNS) as StoreField[];
const KNOWN = new Set<string>(Object.values(COLUMNS).flat());

/** lista que a tela mandou; null = tela sem a lista (aberta antes desta mudança): grava tudo, como antes */
export function readChanged(raw: unknown): ReadonlySet<StoreField> | null {
  if (typeof raw !== "string") return null;
  return new Set(raw.split(",").filter((k): k is StoreField => Object.hasOwn(COLUMNS, k)));
}

/** Tira do que vai ser gravado as colunas que a pessoa não mudou nesta tela */
export function onlyChanged<T extends object>(data: T, changed: ReadonlySet<StoreField> | null): Partial<T> {
  if (!changed) return data;
  const keep = new Set<string>([...changed].flatMap((k) => [...COLUMNS[k]]));
  return Object.fromEntries(Object.entries(data).filter(([col]) => keep.has(col) || !KNOWN.has(col))) as Partial<T>;
}

/** A segunda categoria não repete a principal */
export const secondCategory = (main: string, second: string) => (second === main ? "" : second);

type Values = Record<StoreField, unknown>;

/** Campos que não estão na tela agora e por isso não vão no formulário (iguais às condições de store-form.tsx) */
export function hiddenFields(s: { delivery: boolean; service: boolean; timeBooking: boolean; gps: boolean }): StoreField[] {
  const out: StoreField[] = [];
  if (!s.delivery) out.push("fee", "tMin", "tMax", "zones", "zonesOnly");
  if (s.service) out.push("scheduled");
  else out.push("trade", "serviceKind", "booking");
  if (!s.service || s.timeBooking) out.push("agenda");
  if (!s.gps) out.push("gps");
  return out;
}

/** O que está diferente do que se sabe que foi salvo */
export function changedFields(saved: Values, now: Values, hidden: readonly StoreField[]): StoreField[] {
  return STORE_FIELDS.filter((k) => !hidden.includes(k) && JSON.stringify(saved[k]) !== JSON.stringify(now[k]));
}

/** Depois de salvar: só o que foi enviado passa a valer como salvo */
export function savedFields<V extends Values>(saved: V, sent: V, changed: readonly StoreField[]): V {
  return { ...saved, ...Object.fromEntries(changed.map((k) => [k, sent[k]])) };
}
