import type { Metadata } from "next";
import { LaunchFlow } from "@/components/admin/launch-flow";
import { db } from "@/lib/db";
import { createManualRevenue } from "../actions";

export const metadata: Metadata = { title: "Lançar receita" };

/** Receita avulsa (patrocínio, parceria…) por etapas */
export default async function NewRevenuePage() {
  const recent = await db.transaction.findMany({
    where: { type: "OTHER", description: { not: "" } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { description: true },
  });
  const descriptions = [...new Set(recent.map((r) => r.description).filter((d): d is string => Boolean(d)))].slice(0, 3);
  return <LaunchFlow kind="receita" action={createManualRevenue} backHref="/admin/financeiro?tab=receitas" recent={descriptions} />;
}
