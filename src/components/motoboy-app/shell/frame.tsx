"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/logo";
import { RIDER_APP } from "./app";
import { InstallRider } from "./install";
import { EXAMPLE } from "./tabs";

/** No Início o mapa começa no topo da tela: sem cabeçalho, e a página cuida da área segura de cima. Nas outras, o nome do app em cima */
export function RiderFrame({ children }: { children?: ReactNode }) {
  const path = usePathname();
  const home = path === RIDER_APP.start || path === `${EXAMPLE}/entregas`;
  return (
    <>
      {!home && (
        <header className="mx-auto flex w-full max-w-[560px] items-center gap-2 px-5 pb-3 pt-[calc(1rem+env(safe-area-inset-top))]">
          <Wordmark title="Vitraa" plain className="h-[19px] text-brand" />
          <span className="text-[17px] font-bold leading-none tracking-[-0.02em] text-ink">{RIDER_APP.shortName}</span>
        </header>
      )}
      {/* a folga de baixo é a altura da barra de abas: nada termina atrás dela */}
      <main className="mx-auto w-full max-w-[560px] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">
        {children}
        {!home && <InstallRider className="mt-6" />}
      </main>
    </>
  );
}
