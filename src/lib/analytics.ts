import "server-only";
import { db } from "./db";
import type { EventSource, EventType } from "./constants";

/** Registra um evento de métrica para uma loja. Nunca lança erro. */
export async function trackEvent(
  storeId: string,
  type: EventType,
  source: EventSource = "DIRECT",
  refId?: string | null,
) {
  try {
    await db.storeEvent.create({ data: { storeId, type, source, refId: refId ?? null } });
  } catch (e) {
    console.error("trackEvent", e);
  }
}
