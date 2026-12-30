/** Endereços que abrem Painel › Peças já na folha certa. Quem lê é openFrom (components/painel/pieces/helper/view.ts) */
const REPOR = "repor:";
export const restockHref = (id: string) => `/painel/produtos?filtro=${REPOR}${encodeURIComponent(id)}`;
export const STALE_FILTER = "paradas";
export const STALE_HREF = `/painel/produtos?filtro=${STALE_FILTER}`;
export const restockIdOf = (filtro: unknown): string | null => (typeof filtro === "string" && filtro.startsWith(REPOR) ? filtro.slice(REPOR.length) : null);
