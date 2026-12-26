"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { scrubPath, scrubUrl } from "@/lib/analytics-url";

/** Métricas da Vercel sem o código do pedido na URL (quem tem o código abre o pedido) */
export function SiteAnalytics() {
  // o Analytics também entrega o caminho da página fora do beforeSend; este troca o que ele leria sozinho
  const path = scrubPath(usePathname());
  return (
    <>
      <Analytics {...{ path }} beforeSend={(event) => ({ ...event, url: scrubUrl(event.url) })} />
      <SpeedInsights beforeSend={(event) => ({ ...event, url: scrubUrl(event.url) })} />
    </>
  );
}
