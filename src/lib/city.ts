import "server-only";
import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";
import { visibleStoreWhere } from "./billing";
import { CITY_COOKIE, DEFAULT_CITY, servedCityBySlug, type ServedCity } from "./served-cities";

/**
 * Cidade que o cliente está vendo (cookie do seletor de cidade). Fora de uma requisição
 * (testes, tarefas em segundo plano) ou sem escolha, é a cidade padrão.
 */
export async function currentCity(): Promise<ServedCity> {
  try {
    return servedCityBySlug((await cookies()).get(CITY_COOKIE)?.value) ?? DEFAULT_CITY;
  } catch {
    return DEFAULT_CITY;
  }
}

/** Lojas da cidade (nome e UF como a loja guarda, sem diferenciar maiúsculas) */
export const cityStoreWhere = (c: ServedCity): Prisma.StoreWhereInput => ({
  city: { equals: c.name, mode: "insensitive" },
  state: c.uf,
});

/**
 * Lojas que aparecem nas vitrines: visíveis, da cidade que o cliente está vendo e que não são
 * loja de teste. Página da loja, pedido e favoritos não filtram cidade nem teste (link direto sempre abre).
 */
export async function listingStoreWhere(city?: ServedCity): Promise<Prisma.StoreWhereInput> {
  const [visible, c] = await Promise.all([visibleStoreWhere(), city ?? currentCity()]);
  return { AND: [visible, cityStoreWhere(c), { isTest: false }] };
}
