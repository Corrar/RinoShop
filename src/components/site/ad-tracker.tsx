"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { EventSource } from "@/lib/constants";
import { track, trackImpressionOnce } from "./track";

/**
 * Envolve um conteúdo patrocinado: registra AD_IMPRESSION quando ≥50% fica
 * visível (uma vez por sessão) e AD_CLICK em qualquer clique dentro dele.
 */
export function AdTracker({
  storeId,
  promotionId,
  source,
  className,
  children,
}: {
  storeId: string;
  promotionId: string;
  source: EventSource;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackImpressionOnce(storeId, promotionId, source);
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [storeId, promotionId, source]);

  return (
    <div
      ref={ref}
      className={className}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("a")) track({ storeId, type: "AD_CLICK", source, refId: promotionId });
      }}
    >
      {children}
    </div>
  );
}
