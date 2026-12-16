/**
 * Tipo de loja (vertical) pela categoria: decide textos que mudam de uma
 * pizzaria para uma loja de roupas ou um salão. Sem dependências de servidor.
 */
export type StoreKind = "food" | "fashion" | "service" | "retail";

export const FOOD_CATEGORIES = new Set(["restaurantes", "lanches", "pizzarias", "acai-e-doces", "padarias"]);
const FASHION = new Set(["moda", "calcados"]);
const SERVICE = new Set(["beleza", "saude", "servicos"]);

export function storeKind(categorySlug: string | null | undefined): StoreKind {
  const slug = categorySlug ?? "";
  if (FOOD_CATEGORIES.has(slug)) return "food";
  if (FASHION.has(slug)) return "fashion";
  if (SERVICE.has(slug)) return "service";
  return "retail";
}

/** Exemplo do campo "Alguma observação?" do produto */
export function notePlaceholder(kind: StoreKind, short = false): string {
  switch (kind) {
    case "food":
      return short ? "Ex.: sem cebola" : "Ex.: sem cebola, maionese à parte…";
    case "fashion":
      return short ? "Ex.: tamanho M, cor azul" : "Ex.: tamanho M, cor azul, para presente…";
    case "service":
      return short ? "Ex.: sábado de manhã" : "Ex.: melhor dia e horário para você…";
    default:
      return short ? "Ex.: marca ou modelo" : "Ex.: marca, modelo ou tamanho que você prefere…";
  }
}

/** Nome do modo "retirada": em serviço o cliente vai até o local */
export function pickupLabel(kind: StoreKind): string {
  return kind === "service" ? "No local" : "Retirada";
}

/** Linha curta que explica o modo "retirada" */
export function pickupHint(kind: StoreKind): string {
  return kind === "service" ? "Atendimento no endereço da loja" : "Sem taxa, no balcão da loja";
}

/** "cardápio" só para comida; o resto tem catálogo */
export function catalogWord(kind: StoreKind): "cardápio" | "catálogo" {
  return kind === "food" ? "cardápio" : "catálogo";
}

/** Convite da sacola vazia */
export function emptyBagHint(kind: StoreKind): string {
  if (kind === "food") return "Escolha algo gostoso no cardápio e toque em “Adicionar”.";
  if (kind === "service") return "Escolha um serviço no catálogo e toque em “Adicionar”.";
  return "Escolha um produto no catálogo e toque em “Adicionar”.";
}
