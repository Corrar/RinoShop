import type { Metadata } from "next";
import { LaunchFlow } from "@/components/admin/launch-flow";
import { db } from "@/lib/db";
import { createManualRevenue } from "../actions";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Lançar receita" };

/** Receita avulsa (patrocínio, parceria…) por etapas */
export default async function NewRevenuePage() {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const recent = await db.transaction.findMany({
    where: { type: "OTHER", description: { not: "" } },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { description: true },
  });
  const descriptions = [...new Set(recent.map((r) => r.description).filter((d): d is string => Boolean(d)))].slice(0, 3);
  return <LaunchFlow kind="receita" action={createManualRevenue} backHref="/admin/financeiro?tab=receitas" recent={descriptions} />;
}
