import "server-only";
import { cache } from "react";
import { boardWords, type BoardWords } from "@/components/painel/order-words";
import type { requireMerchant } from "@/lib/auth";
import { parseBooking } from "@/lib/booking";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { livesByHour } from "@/lib/home-kit";
import { homeUse } from "@/lib/home/use";
import { panelKit } from "@/lib/painel-kit";
import { quoteButtonOff } from "@/lib/queries/quote-desk";
import { countNewQuotes } from "@/lib/quotes";
import { servicePack } from "@/lib/trade-fill";
import { storeKindOf } from "@/lib/verticals";

/* O que a área de Pedidos mostra para cada loja: as palavras do quadro e a aba de orçamentos */

type Store = Omit<Awaited<ReturnType<typeof requireMerchant>>["store"], "subscription">;
const isService = (s: Store) => storeKindOf({ categorySlug: s.category.slug, offersServices: s.offersServices }) === "service";

/** Orçamentos sem resposta, para a aba. null = ninguém pede orçamento aqui e não há nenhum guardado: a aba não aparece */
export const quotesTab = cache(async (store: Store): Promise<number | null> => {
  if (await db.quote.findFirst({ where: { storeId: store.id }, select: { id: true } })) return countNewQuotes(store.id);
  // loja de produtos ainda vazia tem o botão na página, mas não vive disso: a aba nasce com o primeiro pedido
  if (!isService(store)) return null;
  const off = await quoteButtonOff(store);
  return off === null || off === "paused" ? 0 : null;
});

const TEACHES: ReadonlySet<string> = new Set(["personal", "aulas", "idiomas"]);

/** `preorder`: quem já sabe o uso da loja (Início) não busca de novo */
export async function storeBoardWords(store: Store, preorder?: boolean): Promise<BoardWords> {
  const timed = parseBooking(store.booking).mode === "TIME";
  const discreet = discreetStore(store);
  if (!isService(store)) return boardWords({ preorder: preorder ?? (await homeUse(store, panelKit(store, false), { timed, discreet })).preorder });
  const pack = servicePack({ ...store, categorySlug: store.category.slug });
  return boardWords({
    service: true,
    health: pack ? pack.kind === "health" : discreet,
    teaches: pack !== null && TEACHES.has(pack.id),
    agenda: timed || livesByHour(pack) || store.category.slug === "beleza",
  });
}
