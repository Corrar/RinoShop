import { clientsExport } from "@/lib/clients/export";
import { requireClientsCopy } from "@/lib/clients/gate";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";

/** Todas as fichas da loja num arquivo só */
export async function GET() {
  const store = await requireClientsCopy();
  const parts = clientsExport(store);
  const text = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      const { done, value } = await parts.next();
      if (done) c.close();
      else c.enqueue(text.encode(value));
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="pacientes-${slotDay(new Date(), 0, storeZone(store.state))}.html"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
