/**
 * Kit de divulgação da loja: cartaz com QR code, imagem para o status e o link pronto.
 * Aqui ficam só as regras puras (endereços e textos); as imagens são montadas em
 * promo-kit-image.tsx.
 */
import type { StoreKind } from "./verticals";

export const KIT_PIECES = [
  { id: "cartaz", label: "Cartaz com QR code", hint: "Folha A4 para imprimir e colar no balcão, na vitrine ou na sacola.", width: 1240, height: 1754 },
  { id: "status", label: "Imagem para status", hint: "Para o status do WhatsApp e os stories do Instagram.", width: 1080, height: 1920 },
] as const;
export type KitPiece = (typeof KIT_PIECES)[number]["id"];

export const isKitPiece = (v: string): v is KitPiece => KIT_PIECES.some((p) => p.id === v);

const trimBase = (base: string) => base.replace(/\/+$/, "");

/** Endereço da loja com a origem "qr": o painel conta quantas visitas vieram do kit */
export const kitUrl = (base: string, slug: string) => `${trimBase(base)}/loja/${encodeURIComponent(slug)}?from=qr`;

/** Endereço curto para ler no cartaz ("vitraa.com.br/loja/minha-loja") */
export const kitDisplayUrl = (base: string, slug: string) => `${trimBase(base).replace(/^https?:\/\//, "")}/loja/${slug}`;

export const kitFilename = (slug: string, piece: KitPiece) => `vitraa-${piece}-${slug.replace(/[^a-z0-9-]/gi, "")}.png`;

/** Chamada, apoio e passos de cada peça (serviço agenda; o resto pede) */
export function kitCopy(kind: StoreKind): { title: string; subtitle: string; steps: [string, string, string] } {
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
export function kitShareText(storeName: string, kind: StoreKind, url: string): string {
  const name = storeName.replace(/\s+/g, " ").trim();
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
