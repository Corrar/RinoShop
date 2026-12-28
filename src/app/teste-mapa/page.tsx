import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MapTrial } from "@/components/map-trial/map-trial";
import { geoapifyKey } from "@/lib/geoapify";
import { trialOpen } from "@/lib/map-trial";
import { SERVED_CITIES } from "@/lib/served-cities";

/* Para testar o mapa com endereços de verdade, no celular. Só na prévia: o connection() faz a conferência valer a cada
   pedido, e não na montagem do site */

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return trialOpen() ? { title: "Teste do mapa", robots: { index: false, follow: false } } : {};
}

export default async function MapTrialPage() {
  await connection();
  if (!trialOpen()) notFound();
  return <MapTrial ready={geoapifyKey() !== null} cities={SERVED_CITIES} />;
}
