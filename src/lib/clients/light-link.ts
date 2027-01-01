import { parseBooking, timeBookingOn } from "@/lib/booking";
import { siteUrl } from "@/lib/site";
import { publicStoreHref } from "@/lib/store-live";

/** O link que vai na conversa: só se por ele der para marcar ou encomendar */
export function callLink(store: { slug: string; status: string; booking: unknown; openingHours: string | null }, orders: boolean): string | null {
  const shop = orders || timeBookingOn(parseBooking(store.booking), store.openingHours) ? publicStoreHref(store) : null;
  return shop && siteUrl() + shop;
}
