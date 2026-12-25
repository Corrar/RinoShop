"use server";

import { currentCity } from "@/lib/city";
import { clientIp } from "@/lib/rate-limit";
import { saveStoreRequest, type StoreRequestResult } from "@/lib/store-request-server";

/** "Quero essa loja no Vitraa" (com ou sem conta). O visitante e a cidade do app vêm do servidor; a cidade escrita no pedido vale mais. */
export async function requestStore(term: string): Promise<StoreRequestResult> {
  const [city, ip] = await Promise.all([currentCity(), clientIp().catch(() => null)]);
  return saveStoreRequest(term, city.slug, ip);
}
