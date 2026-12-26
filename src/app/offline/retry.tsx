"use client";

import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { reloadPlan } from "./reload-plan";

const EVERY_MS = 10_000;
const KEY = "vitraa:offline-reload";

/** "Tentar de novo" + recarrega sozinho quando a conexão volta */
export function RetryButton() {
  const [trying, setTrying] = useState(false);

  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener("online", back);

    // sinal fraco, ou Wi-Fi sem internet: o celular acha que está conectado e não avisa quando volta.
    // Pergunta ao servidor enquanto a tela está à vista
    let asking = false;
    const ask = async () => {
      if (asking || document.hidden) return;
      asking = true;
      try {
        const answered = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout?.(8_000) }).then((r) => r.ok, () => false);
        const plan = reloadPlan(answered, sessionStorage.getItem(KEY), Date.now());
        if (!plan.reload) return;
        sessionStorage.setItem(KEY, plan.save);
        back();
      } catch {
        /* sem onde contar as vezes, não recarrega sozinho: evita recarregar sem parar */
      } finally {
        asking = false;
      }
    };
    const timer = window.setInterval(ask, EVERY_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.removeEventListener("online", back);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        setTrying(true);
        window.location.reload();
      }}
      className="press mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-coral px-6 text-[15px] font-semibold text-white transition-colors hover:brightness-95"
    >
      <RotateCw className={cn("size-[18px]", trying && "animate-spin")} strokeWidth={2.2} />
      Tentar de novo
    </button>
  );
}
