"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { startLive } from "@/components/site/quote/quote-live";

/** A loja mexe do outro lado: com a tela aberta, lê de novo a cada 20 segundos e ao voltar para o app */
export function Live() {
  const router = useRouter();
  useEffect(() => startLive(async () => router.refresh()), [router]);
  return null;
}
