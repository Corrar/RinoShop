import type { Metadata } from "next";
import { HistoryScreen } from "@/components/motoboy-app/history/screen";
import { requireRider } from "@/lib/courier/app-access";
import { rideHistory } from "@/lib/courier/rides";

export const metadata: Metadata = { title: "Entregas feitas" };

export default async function RiderHistoryPage({ searchParams }: PageProps<"/motoboy/historico">) {
  const { user } = await requireRider("/motoboy/historico");
  const { m } = await searchParams;
  return <HistoryScreen history={await rideHistory(user.id, m)} />;
}
