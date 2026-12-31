import { cleanPhotos, hasExtraPhotos, type PiecePhoto } from "@/lib/piece-photos";
import { normalize } from "@/lib/utils";

/** quantos destaques da loja aparecem na grade do topo do cardápio (3 linhas de 3 no celular) */
export const HIGHLIGHTS_MAX = 9;

type ShelfProduct = { featured: boolean; available: boolean; topRank: number | null };

/**
 * Prateleiras do topo do cardápio:
 * - destaques escolhidos pela loja (produtos marcados como destaque), em grade com fotos grandes;
 * - "Mais pedidos", quando a loja já tem pedidos suficientes (2 ou mais no ranking).
 * As duas convivem. Se a loja marcou tudo como destaque, a grade repetiria o cardápio inteiro e
 * não aparece. Com uma seção que já se chama "Destaques", a grade vira "Destaques da loja".
 * `skip`: o que já está em Novidades (loja de roupa) não se repete.
 */
export function menuShelves<P extends ShelfProduct>(products: P[], sectionLabels: string[], skip?: ReadonlySet<P>) {
  const top = products.filter((p) => p.topRank != null && p.available && !skip?.has(p)).sort((a, b) => (a.topRank as number) - (b.topRank as number));
  const featured = products.filter((p) => p.featured);
  const highlights = featured.length < products.length ? featured.filter((p) => p.available && !skip?.has(p)).slice(0, HIGHLIGHTS_MAX) : [];
  const clash = sectionLabels.some((s) => normalize(s).trim() === "destaques");
  return {
    highlights,
    highlightsLabel: clash ? "Destaques da loja" : "Destaques",
    top: top.length >= 2 ? top : [],
  };
}

/** As outras fotos da peça ou do serviço, para a loja: só quando há */
export function menuPhotos(kind: string, p: { imageUrl: string | null; photos: unknown }): { photos?: PiecePhoto[] } {
  const photos = hasExtraPhotos(kind) && p.imageUrl ? cleanPhotos(p.photos, p.imageUrl) : [];
  return photos.length ? { photos } : {};
}
