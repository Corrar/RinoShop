import type { StoreFilters, StoreSort } from "@/lib/queries/public";

/* ==========================================================================
   Filtros da descoberta (home, busca, categoria) — tudo via searchParams,
   filtrado no servidor. Os nomes dos parâmetros ficam curtos e em PT-BR.
   ========================================================================== */

export const SORT_OPTIONS: { value: StoreSort; label: string; hint?: string; hidden?: boolean }[] = [
  { value: "relevancia", label: "Relevância", hint: "Abertas, bem avaliadas e verificadas primeiro" },
  { value: "avaliacao", label: "Avaliação", hint: "Maiores notas primeiro" },
  { value: "rapida", label: "Entrega mais rápida", hint: "Menor tempo estimado" },
  { value: "taxa", label: "Menor taxa de entrega", hint: "Entrega grátis primeiro" },
  { value: "nome", label: "Nome (A–Z)", hidden: true },
];

export type DiscoveryFilters = {
  ordem: StoreSort;
  gratis: boolean;
  aberto: boolean;
  cupom: boolean;
  retirada: boolean;
  verificadas: boolean;
  /** "faz entrega" (links antigos e intenção da busca) */
  entrega: boolean;
};

export const TOGGLE_KEYS = ["gratis", "aberto", "cupom", "retirada", "verificadas", "entrega"] as const;
export type ToggleKey = (typeof TOGGLE_KEYS)[number];

type SP = Record<string, string | string[] | undefined>;

export const one = (sp: SP, k: string) => {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v) ?? "";
};

export function readFilters(sp: SP): DiscoveryFilters {
  const ordem = one(sp, "ordem");
  return {
    ordem: SORT_OPTIONS.find((s) => s.value === ordem)?.value ?? "relevancia",
    gratis: one(sp, "gratis") === "1",
    aberto: one(sp, "aberto") === "1",
    cupom: one(sp, "cupom") === "1",
    retirada: one(sp, "retirada") === "1",
    verificadas: one(sp, "verificadas") === "1",
    entrega: one(sp, "entrega") === "1",
  };
}

/** Escreve os filtros (só os ativos) num URLSearchParams */
export function writeFilters(qs: URLSearchParams, f: DiscoveryFilters) {
  for (const k of TOGGLE_KEYS) if (f[k]) qs.set(k, "1");
  if (f.ordem !== "relevancia") qs.set("ordem", f.ordem);
  return qs;
}

export const NO_FILTERS: DiscoveryFilters = {
  ordem: "relevancia",
  gratis: false,
  aberto: false,
  cupom: false,
  retirada: false,
  verificadas: false,
  entrega: false,
};

export function activeFilterCount(f: DiscoveryFilters) {
  return TOGGLE_KEYS.filter((k) => f[k]).length + (f.ordem !== "relevancia" ? 1 : 0);
}

export function toStoreFilters(f: DiscoveryFilters, extra?: Partial<StoreFilters>): StoreFilters {
  return {
    open: f.aberto,
    delivery: f.entrega,
    coupon: f.cupom,
    freeDelivery: f.gratis,
    pickup: f.retirada,
    verified: f.verificadas,
    sort: f.ordem,
    openFirst: true,
    ...extra,
  };
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
