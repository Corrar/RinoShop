/**
 * Tipo de loja (vertical) pela categoria: decide textos que mudam de uma
 * pizzaria para uma loja de roupas ou um salão. Sem dependências de servidor.
 */
export type StoreKind = "food" | "fashion" | "service" | "retail";

export const FOOD_CATEGORIES = new Set(["restaurantes", "lanches", "pizzarias", "acai-e-doces", "padarias"]);
/** Lojas em que "Serve quantas pessoas?" faz sentido */
export const servesPeople = (categorySlug: string) => FOOD_CATEGORIES.has(categorySlug) || categorySlug === "mercados";
const FASHION = new Set(["moda", "calcados"]);
const SERVICE = new Set(["beleza", "saude", "servicos"]);

export function storeKind(categorySlug: string | null | undefined): StoreKind {
  const slug = categorySlug ?? "";
  if (FOOD_CATEGORIES.has(slug)) return "food";
  if (FASHION.has(slug)) return "fashion";
  if (SERVICE.has(slug)) return "service";
  return "retail";
}

const SWEET_ITEM = /(^|\s)(bolos?|brigadeiros?|docinhos?|doces?|trufas?|bombo(m|ns)|cupcakes?|cookies?|mousses?|pudi(m|ns)|donuts?|brownies?)(?=\s|$)/i;
const DRINK_ITEM = /^(sucos?|vitaminas?|refrigerantes?|limonadas?|caipirinhas?|drinks?|chás?)(?=\s|$)/i;

/** Exemplo do campo "Alguma observação?" do produto. `name`: loja de comida também vende doce e bebida */
export function notePlaceholder(kind: StoreKind, short = false, sweets = false, name = ""): string {
  // doceria e açaí: "sem cebola" não faz sentido
  if (kind === "food" && sweets) return short ? "Ex.: sem granola" : "Ex.: sem granola, nome no bolo…";
  if (kind === "food" && !short) {
    if (DRINK_ITEM.test(name)) return "Ex.: sem gelo, sem açúcar…";
    if (SWEET_ITEM.test(name)) return "Ex.: embalar separado…";
  }
  switch (kind) {
    case "food":
      return short ? "Ex.: sem cebola" : "Ex.: sem cebola, maionese à parte…";
    case "fashion":
      return short ? "Ex.: é para presente" : "Ex.: é para presente, pode vir sem o preço…";
    case "service":
      return short ? "Ex.: sábado de manhã" : "Ex.: melhor dia e horário para você…";
    default:
      return short ? "Ex.: marca ou modelo" : "Ex.: marca, modelo ou tamanho que você prefere…";
  }
}

/**
 * Nome do modo "retirada": em serviço o cliente vai até o local.
 * Foto e vídeo: a festa não é na loja nem na casa do cliente, e "No local" pareceria o da festa.
 */
export function pickupLabel(kind: StoreKind, serviceKind?: string | null): string {
  if (kind === "service" && serviceKind === "photo") return "No estúdio ou local combinado";
  return kind === "service" ? "No local" : "Retirada";
}

/** Linha curta que explica o modo "retirada" */
export function pickupHint(kind: StoreKind): string {
  return kind === "service" ? "Atendimento no endereço da loja" : "Sem taxa, no balcão da loja";
}

/** Cupom que zera a taxa: em serviço ela é do deslocamento de quem atende */
export function freeDeliveryName(kind: StoreKind | undefined): "Deslocamento grátis" | "Entrega grátis" {
  return kind === "service" ? "Deslocamento grátis" : "Entrega grátis";
}

/** "cardápio" só para comida; o resto tem catálogo */
export function catalogWord(kind: StoreKind): "cardápio" | "catálogo" {
  return kind === "food" ? "cardápio" : "catálogo";
}

const ITEMS_TITLE = { food: "Cardápio", fashion: "Peças", service: "Serviços", retail: "Produtos" } as const;
/** O nome da área do painel com o que a loja vende */
export const itemsTitle = (kind: StoreKind) => ITEMS_TITLE[kind];

/** O que a loja fotografa para cadastrar: "cardápio" só para comida */
export function photoListWord(kind: StoreKind): "cardápio" | "tabela de preços" {
  return kind === "food" ? "cardápio" : "tabela de preços";
}

/** Convite da sacola vazia */
export function emptyBagHint(kind: StoreKind): string {
  if (kind === "food") return "Escolha algo gostoso no cardápio e toque em “Adicionar”.";
  if (kind === "service") return "Escolha um serviço no catálogo e toque em “Adicionar”.";
  return "Escolha um produto no catálogo e toque em “Adicionar”.";
}

/** Categorias que já contam como serviço (a loja de outra categoria liga "presta serviços" no painel) */
export const SERVICE_CATEGORY_SLUGS: ReadonlySet<string> = SERVICE;

/** Tipo da loja levando em conta a chave "presta serviços" do painel */
export function storeKindOf(s: { categorySlug?: string | null; offersServices?: boolean | null }): StoreKind {
  return s.offersServices ? "service" : storeKind(s.categorySlug);
}

/** Nome do modo "entrega": em serviço o profissional vai até o cliente */
export function deliveryLabel(kind: StoreKind, serviceKind?: string | null): string {
  if (kind === "service" && serviceKind === "photo") return "Na sua casa ou evento";
  return kind === "service" ? "No seu endereço" : "Entrega";
}

/** Linha curta que explica o modo "entrega" */
export function deliveryHint(kind: StoreKind): string {
  return kind === "service" ? "O profissional vai até você" : "No seu endereço";
}

/** "Taxa de entrega" ou, em serviço, "Taxa de deslocamento" */
export function deliveryFeeLabel(kind: StoreKind): string {
  return kind === "service" ? "Taxa de deslocamento" : "Taxa de entrega";
}

/** O nome da área de itens, a partir da loja como vem do banco */
export const storeArea = (s: { category: { slug: string }; offersServices: boolean }) => itemsTitle(storeKindOf({ categorySlug: s.category.slug, offersServices: s.offersServices }));
