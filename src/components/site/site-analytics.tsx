"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { isPrivatePath, measured, scrubPath } from "@/lib/analytics-url";

/** Métricas da Vercel sem o código do pedido na URL (quem tem o código abre o pedido) */
export function SiteAnalytics() {
  const page = usePathname();
  if (isPrivatePath(page)) return null;
  // o Analytics também entrega o caminho da página fora do beforeSend; este troca o que ele leria sozinho
  const path = scrubPath(page);
  return (
    <>
      <Analytics {...{ path }} beforeSend={measured} />
      <SpeedInsights beforeSend={measured} />
    </>
  );
}
