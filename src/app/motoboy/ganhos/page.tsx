import type { Metadata } from "next";
import { EarningsScreen } from "@/components/motoboy-app/earnings/screen";
import { requireRider } from "@/lib/courier/app-access";
import { earningsView } from "@/lib/courier/earnings";
import { isPeriod } from "@/lib/courier/earnings-text";

export const metadata: Metadata = { title: "Ganhos" };

export default async function EarningsPage({ searchParams }: PageProps<"/motoboy/ganhos">) {
  const { user, profile } = await requireRider("/motoboy/ganhos");
  const { p, d } = await searchParams;
  const view = await earningsView(user.id, isPeriod(p) ? p : "semana", typeof d === "string" ? d : null, new Date());
  return <EarningsScreen view={view} network={!!profile} />;
}
