import type { Metadata } from "next";
import { CashScreen } from "@/components/motoboy-app/cash/screen";
import { requireRider } from "@/lib/courier/app-access";
import { riderCash } from "@/lib/courier/rides";

export const metadata: Metadata = { title: "Dinheiro das entregas" };

export default async function RiderCashPage() {
  const { user } = await requireRider("/motoboy/dinheiro");
  const now = new Date();
  return <CashScreen stores={await riderCash(user.id, now)} now={now.toISOString()} />;
}
