/**
 * Fuso da loja, pela UF gravada nela: "abre às 08:00" é no relógio da cidade da loja.
 * Mato Grosso do Sul fica 1 hora atrás de Brasília. Nenhum dos dois tem horário de verão
 * desde 2019, então a diferença para o UTC é fixa. Usado no servidor e no navegador.
 * Cidade nova em outro fuso (MT, RO, AC, AM, RR): acrescente a UF aqui.
 */
export type StoreZone = "America/Sao_Paulo" | "America/Campo_Grande";

export const DEFAULT_ZONE: StoreZone = "America/Sao_Paulo";
const BY_UF: Record<string, StoreZone> = { MS: "America/Campo_Grande" };

export const storeZone = (uf: string | null | undefined): StoreZone => BY_UF[(uf ?? "").trim().toUpperCase()] ?? DEFAULT_ZONE;

/** Filtro do banco: as lojas deste fuso (UF sem fuso próprio na tabela fica no padrão) */
export function zoneStoreWhere(tz: StoreZone): { state: { in: string[] } | { notIn: string[] } } {
  if (tz === DEFAULT_ZONE) return { state: { notIn: Object.keys(BY_UF) } };
  return { state: { in: Object.keys(BY_UF).filter((uf) => BY_UF[uf] === tz) } };
}

/** horas atrás do UTC */
export const ZONE_UTC_HOURS: Record<StoreZone, number> = { "America/Sao_Paulo": 3, "America/Campo_Grande": 4 };

export const STORE_ZONES = Object.keys(ZONE_UTC_HOURS) as StoreZone[];
