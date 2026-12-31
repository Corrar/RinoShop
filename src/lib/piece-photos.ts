import { isOwnImage } from "./images";
import type { StoreKind } from "./verticals";

/** As outras fotos da peça ou do serviço (Product.photos). A principal continua em Product.imageUrl. Regras puras. */

/** `c` = id da cor que a foto mostra */
export type PiecePhoto = { url: string; c?: string };
/** sem contar a principal */
export const MAX_EXTRA_PHOTOS = 5;
/** Loja em que o item tem várias fotos: na roupa, as da peça; no serviço, as do trabalho feito */
export const hasExtraPhotos = (kind: string): boolean => (["fashion", "service"] satisfies StoreKind[] as string[]).includes(kind);

/** Só imagem nossa, sem repetir (nem a principal), até o limite. Só no servidor: o navegador não sabe qual Blob é o nosso */
export function cleanPhotos(raw: unknown, main?: string | null): PiecePhoto[] {
  const seen = new Set<string>(main ? [main] : []);
  const out: PiecePhoto[] = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    const { url, c } = (p ?? {}) as Record<string, unknown>;
    if (typeof url !== "string" || !isOwnImage(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(typeof c === "string" && c && c.length <= 60 ? { url, c } : { url });
    if (out.length === MAX_EXTRA_PHOTOS) break;
  }
  return out;
}

/** A cor da principal não é gravada: é a única da peça sem foto ligada. Mais de uma sem foto, ou uma cor só: não dá para saber */
function mainColor(photos: readonly PiecePhoto[], colors: readonly string[]): string | null {
  const left = colors.filter((id) => !photos.some((p) => p.c === id));
  return colors.length > 1 && left.length === 1 ? left[0] : null;
}

/** Onde está a foto desta cor na ficha (0 = a principal); null = não se sabe. `colors` = todas as cores da peça */
export function photoOfColor(photos: readonly PiecePhoto[], color: string, colors: readonly string[]): number | null {
  const at = photos.findIndex((p) => p.c === color);
  return at >= 0 ? at + 1 : mainColor(photos, colors) === color ? 0 : null;
}

/** Para onde a fila vai quando a pessoa escolhe a cor, estando na foto `at`; null = fica. Sem saber qual é a foto da cor, só sai da que é de outra */
export const photoToShow = (photos: readonly PiecePhoto[], color: string, colors: readonly string[], at: number): number | null => photoOfColor(photos, color, colors) ?? (photos[at - 1]?.c ? 0 : null);

/** "Usar como principal": a que era principal fica no lugar desta, com a cor dela quando dá para saber */
export function makeMain(photos: readonly PiecePhoto[], url: string, main: string, colors: readonly string[] = []): PiecePhoto[] {
  const was = mainColor(photos, colors);
  const list = photos.flatMap((p) => (p.url !== url ? [p] : main ? [was ? { url: main, c: was } : { url: main }] : []));
  // outra foto da cor da nova principal tomaria o lugar dela na ficha: solta a cor, se a principal continua achada sem isso
  const color = photos.find((p) => p.url === url)?.c;
  const loose = list.map((p) => (color && p.c === color ? { url: p.url } : p));
  return color && mainColor(loose, colors) === color ? loose : list;
}

/**
 * O que gravar ao salvar a peça. `sent` undefined = a tela não tem o campo (aba antiga): ficam as do banco. `opened`: as
 * de quando a tela abriu; sem mexer nelas, vale o que está no banco agora. null = mudaram aqui e em outro aparelho.
 * Sem a principal, a próxima assume: a peça não fica sem foto na loja.
 */
export function savedPhotos({ sent, opened, now, main }: { sent: unknown; opened: unknown; now: unknown; main: string | null }): { main: string | null; photos: PiecePhoto[] } | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(cleanPhotos(a)) === JSON.stringify(cleanPhotos(b));
  const changed = sent !== undefined && !(opened !== undefined && same(sent, opened));
  if (changed && opened !== undefined && !same(now, opened) && !same(now, sent)) return null;
  const photos = cleanPhotos(changed ? sent : now, main);
  if (main || !photos.length) return { main, photos };
  const [first, ...rest] = photos;
  // solta a cor da que assumiu: senão a cor da foto que saiu, agora sem nenhuma, passaria por ser a dela
  return { main: first.url, photos: rest.map((p) => (first.c && p.c === first.c ? { url: p.url } : p)) };
}
