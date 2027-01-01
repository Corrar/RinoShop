import type { NextRequest } from "next/server";
import { requireMerchant } from "@/lib/auth";
import { localDayKey } from "@/lib/dates";
import { storeBoardWords } from "@/lib/queries/order-area";
import { readCash } from "@/lib/store-cash";
import { cashFile, monthFrom, monthInfo } from "@/lib/store-cash-rules";
import { storeZone } from "@/lib/store-zone";

/** O mês do caixa em CSV (?mes=AAAA-MM). Só o dono: quem não entrou vai para a tela de entrar */
export async function GET(request: NextRequest) {
  const { store } = await requireMerchant();
  const tz = storeZone(store.state);
  const today = localDayKey(new Date(), tz);
  const month = monthInfo(monthFrom(request.nextUrl.searchParams.get("mes"), today), today);
  const [{ entries, app }, { one }] = await Promise.all([readCash(store.id, tz, month), storeBoardWords(store)]);
  const { name, text } = cashFile(month, entries, app, one);
  return new Response(text, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
