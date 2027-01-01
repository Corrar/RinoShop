import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { MAX_LINK_PHOTOS } from "./limits";

/** Fotos da página que ainda vão para os itens. Ficam no aparelho: fechar no meio não perde as que faltam */
export type LinkPhotoRow = { /** nome e seção com que o item foi gravado */ name: string; section: string; url: string };
type Saved = { at: number; list: LinkPhotoRow[] };
const DAYS = 7 * 86_400_000;

const isRow = (r: unknown): r is LinkPhotoRow => {
  const x = r as Record<string, unknown> | null;
  return !!x && ["name", "section", "url"].every((k) => typeof x[k] === "string");
};
const stores = new Map<string, LocalStore<Saved | null>>();
export function photosStore(slug: string): LocalStore<Saved | null> {
  const known = stores.get(slug);
  if (known) return known;
  const made = createLocalStore<Saved | null>(`vitraa:fotos-do-link:${slug}`, null, (v) => {
    const s = v as Partial<Saved> | null;
    if (typeof s?.at !== "number" || s.at < Date.now() - DAYS || !Array.isArray(s.list)) return null;
    const list = s.list.filter(isRow);
    return list.length ? { at: s.at, list } : null;
  });
  stores.set(slug, made);
  return made;
}

const same = (a: LinkPhotoRow, b: LinkPhotoRow) => a.name === b.name && a.section === b.section;
const write = (slug: string, list: LinkPhotoRow[]) => (list.length ? photosStore(slug).set({ at: Date.now(), list }) : photosStore(slug).remove());

/** Junta as desta importação com as que faltavam de outra */
export function keepPhotos(slug: string, list: readonly LinkPhotoRow[]) {
  const old = photosStore(slug).get()?.list ?? [];
  write(slug, [...list, ...old.filter((o) => !list.some((p) => same(o, p)))].slice(0, MAX_LINK_PHOTOS));
}
/** Estas já foram: trazidas, ou não deu */
export const dropPhotos = (slug: string, list: readonly LinkPhotoRow[]) => write(slug, (photosStore(slug).get()?.list ?? []).filter((o) => !list.some((p) => same(o, p))));

export const photosText = (n: number) => `${n === 1 ? "1 foto" : `${n} fotos`} esperando você`;
