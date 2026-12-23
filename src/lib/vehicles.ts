import { isOwnImage } from "./images";
import { money, number } from "./format";
import { normalize } from "./utils";

/**
 * Garagem: veículos à venda (Store.sellsVehicles). Textos, vitrine e filtros puros, usados na
 * página da loja, no painel, na busca e nos testes. A validação do formulário fica em
 * vehicle-input.ts (o zod não precisa ir para o navegador de quem só olha a loja).
 */

export const VEHICLE_KINDS = ["CAR", "PICKUP", "MOTO", "TRUCK", "OTHER"] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
export const KIND_LABEL: Record<VehicleKind, string> = { CAR: "Carro", PICKUP: "Caminhonete", MOTO: "Moto", TRUCK: "Caminhão ou van", OTHER: "Outro" };
/** no filtro da loja, no plural */
export const KIND_PLURAL: Record<VehicleKind, string> = { CAR: "Carros", PICKUP: "Caminhonetes", MOTO: "Motos", TRUCK: "Caminhões e vans", OTHER: "Outros" };
/** ilustração quando a foto não carrega */
export const KIND_EMOJI: Record<VehicleKind, string> = { CAR: "🚗", PICKUP: "🚗", MOTO: "🛵", TRUCK: "🚚", OTHER: "🚗" };
const KIND_WORDS: Record<VehicleKind, string[]> = {
  CAR: ["carro", "automovel"],
  PICKUP: ["caminhonete", "picape", "carro"],
  MOTO: ["moto", "motocicleta"],
  TRUCK: ["caminhao", "van"],
  OTHER: [],
};

export const VEHICLE_STATUS = ["AVAILABLE", "RESERVED", "SOLD"] as const;
export type VehicleStatus = (typeof VEHICLE_STATUS)[number];
export const STATUS_LABEL: Record<VehicleStatus, string> = { AVAILABLE: "Disponível", RESERVED: "Reservado", SOLD: "Vendido" };

export const FUELS = { FLEX: "Flex", GASOLINE: "Gasolina", ETHANOL: "Etanol", DIESEL: "Diesel", GNV: "GNV", HYBRID: "Híbrido", ELECTRIC: "Elétrico" } as const;
export const GEARBOXES = { MANUAL: "Manual", AUTO: "Automático", SEMI: "Automatizado" } as const;
export const VEHICLE_PAYMENTS = {
  CASH: "À vista (Pix ou dinheiro)",
  FINANCE: "Financiamento pelo banco",
  STORE: "Parcelado direto na loja",
  CARD: "Cartão de crédito",
  CONSORTIUM: "Consórcio ou carta de crédito",
} as const;
export type VehiclePayment = keyof typeof VEHICLE_PAYMENTS;

/** sugestões de um toque no formulário; o lojista também escreve as dele */
export const VEHICLE_FEATURES = [
  "Ar-condicionado", "Direção hidráulica", "Direção elétrica", "Vidros elétricos", "Travas elétricas", "Alarme", "Airbag", "Freios ABS",
  "Central multimídia", "Câmera de ré", "Sensor de estacionamento", "Rodas de liga leve", "Bancos de couro", "Teto solar", "Piloto automático",
  "Único dono", "IPVA pago", "Licenciado", "Pneus novos", "Chave reserva", "Manual do proprietário", "Laudo cautelar aprovado", "Garantia de fábrica",
] as const;
export const MOTO_FEATURES = [
  "Partida elétrica", "Freio a disco", "Freios ABS", "Painel digital", "Baú", "Alarme",
  "Único dono", "IPVA pago", "Licenciado", "Pneus novos", "Chave reserva", "Manual do proprietário", "Garantia de fábrica",
] as const;

export const VEHICLE_MAX_PHOTOS = 20;
export const VEHICLE_MAX_ITEMS = 100;
export const VEHICLE_MAX_FEATURES = 30;
/** vendido continua na página da loja por estes dias (prova de que a garagem vende), depois sai sozinho */
export const SOLD_VISIBLE_DAYS = 30;

export type VehicleRow = {
  id: string;
  kind: string;
  brand: string;
  model: string;
  version: string;
  yearMade: number | null;
  yearModel: number | null;
  km: number | null;
  price: number | null;
  fuel: string;
  gearbox: string;
  color: string;
  features: unknown;
  description: string;
  images: unknown;
  payments: unknown;
  paymentNote: string;
  acceptsTrade: boolean;
  tradeNote: string;
  contactName: string | null;
  contactPhone: string | null;
  status: string;
  soldAt: Date | null;
  featured: boolean;
  createdAt: Date;
};

export type PublicVehicle = {
  id: string;
  kind: VehicleKind;
  title: string;
  /** "2019/2020" ou "" */
  year: string;
  km: number | null;
  /** centavos; null = a combinar (ou vendido) */
  price: number | null;
  fuel: string;
  gearbox: string;
  color: string;
  features: string[];
  description: string;
  images: string[];
  payments: VehiclePayment[];
  paymentNote: string;
  acceptsTrade: boolean;
  tradeNote: string;
  contactName: string | null;
  /** dígitos do WhatsApp e do telefone de quem negocia (do veículo ou da loja) */
  whatsapp: string | null;
  phone: string | null;
  status: VehicleStatus;
  featured: boolean;
};

export const cleanKind = (v: unknown): VehicleKind => (VEHICLE_KINDS.includes(v as VehicleKind) ? (v as VehicleKind) : "OTHER");
export const cleanStatus = (v: unknown): VehicleStatus => (VEHICLE_STATUS.includes(v as VehicleStatus) ? (v as VehicleStatus) : "AVAILABLE");
const label = (map: Record<string, string>, key: string) => (Object.hasOwn(map, key) ? map[key] : "");
export const fuelText = (key: string) => label(FUELS, key);
export const gearboxText = (key: string) => label(GEARBOXES, key);

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function cleanPayments(v: unknown): VehiclePayment[] {
  return [...new Set(texts(v))].filter((k): k is VehiclePayment => Object.hasOwn(VEHICLE_PAYMENTS, k));
}

/** opcionais sem repetição (ignora acento e maiúscula) e sem vazios */
export function cleanFeatures(v: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of texts(v)) {
    const t = raw.trim().replace(/\s+/g, " ").slice(0, 40);
    const key = normalize(t);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, VEHICLE_MAX_FEATURES);
}

/** só fotos do nosso armazenamento */
export const vehicleImages = (v: unknown): string[] => [...new Set(texts(v))].filter(isOwnImage).slice(0, VEHICLE_MAX_PHOTOS);

export function vehicleTitle(v: { brand: string; model: string; version: string }): string {
  // marca repetida no modelo ("Fiat" + "Fiat Uno"): mostra uma vez só
  const repeated = `${normalize(v.model)} `.startsWith(`${normalize(v.brand)} `);
  return [repeated ? "" : v.brand, v.model, v.version].map((s) => s.trim()).filter(Boolean).join(" ");
}

export function yearText(v: { yearMade: number | null; yearModel: number | null }): string {
  if (v.yearMade != null && v.yearModel != null && v.yearMade !== v.yearModel) return `${v.yearMade}/${v.yearModel}`;
  return String(v.yearModel ?? v.yearMade ?? "");
}

export const kmText = (km: number | null) => (km == null ? "" : `${number(km)} km`);

/** "R$ 45.900" (centavos só quando existem) ou "A combinar" */
export function vehiclePriceText(cents: number | null): string {
  if (cents == null) return "A combinar";
  return cents % 100 === 0 ? money(cents).replace(/,00$/, "") : money(cents);
}

/** linha curta do cartão: "2019/2020 · 45.000 km · Manual" */
export const vehicleLine = (v: { year: string; km: number | null; gearbox?: string }) =>
  [v.year, kmText(v.km), v.gearbox ? gearboxText(v.gearbox) : ""].filter(Boolean).join(" · ");

const titleYear = (v: { title: string; year: string }) => [v.title, v.year].filter(Boolean).join(" ");

/** Mensagem pronta do "Negociar no WhatsApp" */
export function negotiateText(v: Pick<PublicVehicle, "title" | "year" | "price">, url: string): string {
  const price = v.price == null ? "" : ` por ${vehiclePriceText(v.price)}`;
  return `Olá! Vi este veículo no Vitraa: ${titleYear(v)}${price}. Ainda está disponível? Quero negociar.\n\n${url}`;
}

/** Mensagem pronta do "Propor troca": a pessoa completa com o veículo dela */
export function tradeText(v: Pick<PublicVehicle, "title" | "year">, url: string): string {
  return `Olá! Vi este veículo no Vitraa: ${titleYear(v)}. Quero propor uma troca.\n\nMeu veículo (marca, modelo e ano): \nKm: \n\n${url}`;
}

export const vehiclePath = (slug: string, id: string) => `/loja/${slug}?veiculo=${encodeURIComponent(id)}`;

/** Texto de quem compartilha um veículo (vendido não vira "A combinar") */
export function vehicleShareText(v: Pick<PublicVehicle, "title" | "year" | "price" | "status">, storeName: string): string {
  return `${titleYear(v)} · ${v.status === "SOLD" ? "Vendido" : vehiclePriceText(v.price)} na ${storeName}`;
}

/** O que o veículo é, para a busca: "moto", "caminhonete" */
export const vehicleSearchTags = (v: { kind: string }): string[] => ["veiculo", ...KIND_WORDS[cleanKind(v.kind)]];

/**
 * Qualidades que só ajudam junto com o tipo ou o modelo ("moto usada", "carro automático").
 * Sozinhas não trazem veículo: "troca de óleo" e "celular usado" são outra coisa.
 */
export function vehicleSearchHints(v: { fuel: string; gearbox: string; acceptsTrade: boolean; km: number | null }): string[] {
  return [
    ...(v.km === 0 ? ["zero km"] : ["usado", "seminovo"]),
    ...[fuelText(v.fuel), gearboxText(v.gearbox)].filter(Boolean).map((t) => normalize(t)),
    ...(v.acceptsTrade ? ["troca"] : []),
  ];
}

const DAY = 86_400_000;

/** Vendidos a partir desta data ainda aparecem na página da loja */
export const soldCutoff = (now: Date) => new Date(now.getTime() - SOLD_VISIBLE_DAYS * DAY);

/**
 * O que a página da loja mostra, já na ordem: destaques, depois os mais novos, vendidos no fim.
 * Vendido sai sem preço, condições e contato: ninguém negocia o que já foi.
 */
export function visibleVehicles(rows: readonly VehicleRow[], store: { whatsapp: string | null; phone: string | null }, now: Date): PublicVehicle[] {
  const cutoff = soldCutoff(now).getTime();
  const rank = (r: VehicleRow) => (cleanStatus(r.status) === "SOLD" ? 2 : r.featured ? 0 : 1);
  return rows
    .filter((r) => cleanStatus(r.status) !== "SOLD" || (r.soldAt != null && r.soldAt.getTime() >= cutoff))
    .sort((a, b) => rank(a) - rank(b) || b.createdAt.getTime() - a.createdAt.getTime())
    .map((r) => {
      const status = cleanStatus(r.status);
      const sold = status === "SOLD";
      return {
        id: r.id,
        kind: cleanKind(r.kind),
        title: vehicleTitle(r),
        year: yearText(r),
        km: r.km,
        price: sold ? null : r.price,
        fuel: r.fuel,
        gearbox: r.gearbox,
        color: r.color,
        features: cleanFeatures(r.features),
        description: r.description,
        images: vehicleImages(r.images),
        payments: sold ? [] : cleanPayments(r.payments),
        paymentNote: sold ? "" : r.paymentNote,
        acceptsTrade: !sold && r.acceptsTrade,
        tradeNote: sold ? "" : r.tradeNote,
        contactName: sold ? null : r.contactName,
        whatsapp: sold ? null : (r.contactPhone ?? store.whatsapp ?? null),
        phone: sold ? null : (r.contactPhone ?? store.phone ?? store.whatsapp ?? null),
        status,
        featured: r.featured && !sold,
      };
    });
}

export type VehicleSort = "new" | "price-asc" | "price-desc" | "km";
export type VehicleFilter = { q?: string; kind?: VehicleKind | null; trade?: boolean; finance?: boolean; sort?: VehicleSort };

/** Filtro e ordem da vitrine. Sem valor (a combinar, km em branco) vai depois; vendido sempre no fim. */
export function filterVehicles(list: readonly PublicVehicle[], f: VehicleFilter): PublicVehicle[] {
  const words = normalize(f.q ?? "").split(/\s+/).filter(Boolean);
  const out = list.filter((v) => {
    if (f.kind && v.kind !== f.kind) return false;
    if (f.trade && !v.acceptsTrade) return false;
    if (f.finance && !v.payments.includes("FINANCE") && !v.payments.includes("STORE")) return false;
    if (!words.length) return true;
    const hay = normalize([v.title, v.year, v.color, KIND_LABEL[v.kind], fuelText(v.fuel), gearboxText(v.gearbox)].join(" "));
    return words.every((w) => hay.includes(w));
  });
  const by = (value: (v: PublicVehicle) => number | null, dir: 1 | -1) => (a: PublicVehicle, b: PublicVehicle) => {
    const sold = Number(a.status === "SOLD") - Number(b.status === "SOLD");
    if (sold) return sold;
    const [x, y] = [value(a), value(b)];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return (x - y) * dir;
  };
  if (f.sort === "price-asc") return out.sort(by((v) => v.price, 1));
  if (f.sort === "price-desc") return out.sort(by((v) => v.price, -1));
  if (f.sort === "km") return out.sort(by((v) => v.km, 1));
  return out;
}
