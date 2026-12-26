"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CITY_COOKIE, servedCityBySlug } from "@/lib/served-cities";
import { leaveCityAddress } from "@/components/site/address-store";

/** Botão que troca a vitrine para outra cidade atendida (mesmo efeito do seletor do topo) */
export function CityJump({ slug, className }: { slug: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const city = servedCityBySlug(slug);
  if (!city) return null;
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() => {
        document.cookie = `${CITY_COOKIE}=${city.slug}; path=/; max-age=${365 * 86_400}; samesite=lax`;
        // o endereço salvo era da outra cidade
        leaveCityAddress();
        start(() => router.refresh());
      }}
    >
      {pending ? "Abrindo…" : `Ver lojas de ${city.name}`}
    </button>
  );
}
