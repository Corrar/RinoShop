import type { Metadata } from "next";
import { CashScreen } from "@/components/painel/cash/screen";
import { requireMerchant } from "@/lib/auth";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { storeBoardWords } from "@/lib/queries/order-area";
import { readCash } from "@/lib/store-cash";
import { monthFrom, monthInfo } from "@/lib/store-cash-rules";
import { cashWords } from "@/lib/store-cash-words";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Caixa" };

/** Só do dono: a equipe não entra no painel */
export default async function CashPage({ searchParams }: PageProps<"/painel/caixa">) {
  const { store } = await requireMerchant();
  const tz = storeZone(store.state);
  const today = localDayKey(new Date(), tz);
  const month = monthInfo(monthFrom((await searchParams).mes, today), today);
  const [{ entries, app }, { one }, extraCategory] = await Promise.all([
    readCash(store.id, tz, month),
    storeBoardWords(store),
    store.extraCategoryId ? db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null,
  ]);
  return <CashScreen month={month} today={today} tz={tz} one={one} entries={entries} app={app} words={cashWords({ ...store, extraCategory })} />;
}
