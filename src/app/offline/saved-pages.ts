/* A lista da tela "sem internet": o que o service worker guardou neste aparelho (public/sw.js) */

export type SavedLink = { href: string; label: string };

const MAIN: Record<string, string> = { "/": "Início", "/buscar": "Buscar", "/pedidos": "Meus pedidos", "/favoritos": "Favoritos", "/cupons": "Cupons", "/perfil": "Perfil" };
const MAX_STORES = 8;

/** `pages`: do mais antigo para o mais novo, com o título da página */
export function savedLinks(pages: { path: string; title: string }[]): { main: SavedLink[]; stores: SavedLink[] } {
  const have = new Set(pages.map((p) => p.path));
  return {
    main: Object.entries(MAIN).filter(([href]) => have.has(href)).map(([href, label]) => ({ href, label })),
    stores: pages
      .filter((p) => p.path.startsWith("/loja/") && p.title)
      .reverse()
      .slice(0, MAX_STORES)
      .map((p) => ({ href: p.path, label: p.title })),
  };
}

const plain = (html: string) => new DOMParser().parseFromString(html, "text/html").documentElement.textContent ?? "";

export async function readSavedPages(): Promise<{ path: string; title: string }[]> {
  if (!("caches" in window)) return [];
  const name = (await caches.keys()).find((k) => /^rs-v\d+-pages$/.test(k));
  if (!name) return [];
  const cache = await caches.open(name);
  const out: { path: string; title: string }[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    const title = res?.headers.get("x-vitraa-titulo");
    if (title) out.push({ path: new URL(req.url).pathname + new URL(req.url).search, title: storeName(plain(decodeURIComponent(title))) });
  }
  return out;
}

/** "Cantina da Nonna — Massas em Rinópolis · Vitraa" → "Cantina da Nonna" */
export const storeName = (title: string) => title.replace(/ · Vitraa$/, "").split(/ (?:—|–|\|) /)[0].trim();
