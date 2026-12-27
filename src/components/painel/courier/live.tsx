"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { startLive } from "@/components/site/quote/quote-live";

/** O outro lado mexe no combinado enquanto a loja olha: a tela se atualiza sozinha, só com a aba à vista */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => startLive(async () => router.refresh()), [router]);
  return null;
}
