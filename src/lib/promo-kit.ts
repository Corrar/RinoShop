/**
 * Kit de divulgação da loja: cartaz com QR code, imagem para o status e o link pronto.
 * Aqui ficam só as regras puras (endereços e textos); as imagens são montadas em
 * promo-kit-image.tsx.
 */
import { rewardLabel, type LoyaltyRules, type RewardProduct } from "./loyalty";
import type { StoreKind } from "./verticals";

export const KIT_PIECES = [
  { id: "cartaz", label: "Cartaz com QR code", hint: "Folha A4 para imprimir e colar no balcão, na vitrine ou na sacola.", width: 1240, height: 1754 },
  { id: "status", label: "Imagem para status", hint: "Para o status do WhatsApp e os stories do Instagram.", width: 1080, height: 1920 },
  { id: "fidelidade", label: "Cartaz do cartão fidelidade", hint: "Folha A4 para o balcão: o cliente aponta a câmera e já cai no cartão da sua loja.", width: 1240, height: 1754 },
  { id: "avaliacao", label: "QR code para avaliar a loja", hint: "Folha A4 para o balcão ou a mesa: quem comprou na loja aponta a câmera e já cai na avaliação. Sai na cor da sua logo.", width: 2480, height: 3508 },
] as const;
export type KitPiece = (typeof KIT_PIECES)[number]["id"];

export const isKitPiece = (v: string): v is KitPiece => KIT_PIECES.some((p) => p.id === v);

const trimBase = (base: string) => base.replace(/\/+$/, "");

/** Endereço da loja com a origem "qr": o painel conta quantas visitas vieram do kit */
export const kitUrl = (base: string, slug: string) => `${trimBase(base)}/loja/${encodeURIComponent(slug)}?from=qr`;

/** Endereço curto para ler no cartaz ("vitraa.com.br/loja/minha-loja") */
export const kitDisplayUrl = (base: string, slug: string) => `${trimBase(base).replace(/^https?:\/\//, "")}/loja/${slug}`;

export const kitFilename = (slug: string, piece: KitPiece) => `vitraa-${piece}-${slug.replace(/[^a-z0-9-]/gi, "")}.png`;

/** Chamada, apoio e passos de cada peça (serviço agenda, garagem mostra os veículos, loja
 * sob consulta sem produtos responde no WhatsApp, o resto pede) */
export function kitCopy(kind: StoreKind, garage = false, onRequest = false): { title: string; subtitle: string; steps: [string, string, string] } {
  if (garage)
    return {
      title: "Veja nossos veículos",
      subtitle: "Fotos, preço e condições no seu celular.",
      steps: ["Aponte a câmera para o código", "Escolha o veículo", "Negocie no WhatsApp"],
    };
  if (onRequest)
    return {
      title: "Mande sua lista",
      subtitle: "Pergunte o preço e se tem, sem ligar.",
      steps: ["Aponte a câmera para o código", "Escreva o que você procura", "A loja responde no WhatsApp"],
    };
  if (kind === "service")
    return {
      title: "Agende pelo celular",
      subtitle: "Veja os serviços, escolha o dia e peça sem ligar.",
      steps: ["Aponte a câmera para o código", "Escolha o serviço e o dia", "A loja confirma com você"],
    };
  return {
    title: "Peça pelo celular",
    subtitle: kind === "food" ? "Veja o cardápio e faça o pedido sem ligar." : "Veja o catálogo e faça o pedido sem ligar.",
    steps: ["Aponte a câmera para o código", kind === "food" ? "Escolha no cardápio" : "Escolha no catálogo", "Envie o pedido"],
  };
}

/**
 * Texto pronto para o lojista mandar no WhatsApp ou colar na legenda. O nome vem na frente,
 * sem artigo: "na Mercado do João" e "com a Lava Rápido" soariam errado para o cliente.
 */
export function kitShareText(storeName: string, kind: StoreKind, url: string, garage = false, onRequest = false): string {
  const name = storeName.replace(/\s+/g, " ").trim();
  if (garage) return `${name} agora mostra os veículos no celular: veja fotos, preços e condições.\n${url}`;
  if (onRequest) return `${name} agora atende pelo celular: mande sua lista e a loja responde no WhatsApp.\n${url}`;
  return kind === "service"
    ? `${name} agora atende pelo celular: veja os serviços e agende sem ligar.\n${url}`
    : `${name} agora recebe pedidos pelo celular: veja tudo e peça sem ligar.\n${url}`;
}

/**
 * Tamanho de letra para um texto caber numa linha só da imagem (o gerador não encolhe
 * sozinho, e uma linha a mais empurra o resto do cartaz). Estimativa para Inter em negrito:
 * cada caractere ocupa cerca de 0,6 do tamanho da letra.
 */
export function fitFont(text: string, maxWidth: number, maxSize: number, minSize: number): number {
  const fit = Math.floor(maxWidth / (Math.max(1, text.length) * 0.6));
  return Math.max(minSize, Math.min(maxSize, fit));
}

/** Abre o WhatsApp com o texto pronto para escolher a conversa ou o status */
export const whatsappShareUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/**
 * Endereço do QR code de avaliação do balcão: leva o código secreto da loja, por isso não é escrito por
 * extenso no cartaz. Curto de propósito: quanto menor o endereço, mais limpo o QR code.
 */
export const reviewUrl = (base: string, code: string) => `${trimBase(base)}/a/${encodeURIComponent(code)}`;

/** Página do cartão fidelidade da loja, com a origem "qr" (destino do cartaz do cartão) */
export const cardUrl = (base: string, slug: string) => `${trimBase(base)}/loja/${encodeURIComponent(slug)}/cartao?from=qr`;
export const cardDisplayUrl = (base: string, slug: string) => `${kitDisplayUrl(base, slug)}/cartao`;

export type KitCardCopy = { prize: string; every: string; note: string };

/** O que o cartaz promete, pela regra de agora (null = cartão desligado ou prêmio fora do ar: sem cartaz) */
export function kitCardCopy(rules: LoyaltyRules, product: RewardProduct | null, money: (c: number) => string): KitCardCopy | null {
  if (!rules.enabled) return null;
  if (rules.rewardType === "PRODUCT" && product?.id !== rules.rewardProductId) return null;
  const min = rules.minOrder ? ` a partir de ${money(rules.minOrder)}` : "";
  const cap = rules.rewardType === "PERCENT" && rules.maxDiscount ? ` Desconto de até ${money(rules.maxDiscount)}.` : "";
  return {
    prize: rules.rewardType === "PERCENT" ? `${rules.rewardPercent}% de desconto` : rewardLabel(rules, product, money),
    every: `A cada ${rules.goal} compras`,
    note: `1 selo por dia, em pedidos${min} concluídos pelo app.${cap}`,
  };
}

/** Texto pronto para mandar o cartão no WhatsApp */
export function cardShareText(storeName: string, copy: KitCardCopy, url: string): string {
  const every = copy.every.charAt(0).toLowerCase() + copy.every.slice(1);
  return `${storeName.replace(/\s+/g, " ").trim()} tem cartão fidelidade: ${every} pelo app, você ganha ${copy.prize}. Pegue o seu:\n${url}`;
}
