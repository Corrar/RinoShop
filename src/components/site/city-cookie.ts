import { CITY_COOKIE } from "@/lib/served-cities";

/** o servidor lê a cidade deste cookie (vitrines, busca e cupons da cidade) */
export function saveCityCookie(slug: string) {
  document.cookie = `${CITY_COOKIE}=${slug}; path=/; max-age=${365 * 86_400}; samesite=lax`;
}
