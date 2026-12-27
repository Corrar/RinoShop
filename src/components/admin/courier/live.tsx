"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { startLive } from "@/components/site/quote/quote-live";

/** Cadastro ou relato novo aparece na fila sem recarregar, só com a aba à vista */
export function QueueLive() {
  const router = useRouter();
  useEffect(() => startLive(async () => router.refresh()), [router]);
  return null;
}
