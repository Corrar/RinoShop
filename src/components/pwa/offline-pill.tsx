"use client";

import { useEffect, useRef, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WifiOff } from "lucide-react";
import { pillText } from "@/lib/saved-copy";
import { cn } from "@/lib/utils";
import { reloadPlan } from "@/app/offline/reload-plan";
import { clearSavedCopy, useSavedCopy } from "./saved-copy-store";

const EVERY_MS = 10_000;
const KEY = "vitraa:copia-atualizada";

const useOnline = () =>
  useSyncExternalStore(
    (l) => {
      window.addEventListener("online", l);
      window.addEventListener("offline", l);
      return () => {
        window.removeEventListener("online", l);
        window.removeEventListener("offline", l);
      };
    },
    () => navigator.onLine,
    () => true,
  );

/**
 * Diz que a pessoa está sem internet e de quando é o que ela vê. Quando o servidor volta a responder, a página se
 * atualiza sozinha, sem recarregar: a sacola e a ficha aberta continuam como estavam.
 */
export function OfflinePill() {
  const online = useOnline();
  const at = useSavedCopy();
  const router = useRouter();
  const pathname = usePathname();
  const onStore = pathname.startsWith("/loja/");
  const [refreshing, start] = useTransition();
  const asked = useRef(false);

  // o refresh terminou com esta página ainda de pé: os dados já são os da rede. (Se a rede caiu no meio, o Next
  // troca o refresh por uma navegação, e a cópia abre de novo com a marca)
  useEffect(() => {
    if (refreshing || !asked.current) return;
    asked.current = false;
    try {
      // deu certo: o limite de vezes é para quando o servidor responde e a página não vem
      sessionStorage.removeItem(KEY);
    } catch {
      /* storage bloqueado: nem chegou a contar */
    }
    clearSavedCopy();
  }, [refreshing]);

  useEffect(() => {
    if (at === null) return;
    let asking = false;
    const ask = async () => {
      if (asking || asked.current || document.hidden) return;
      asking = true;
      try {
        const answered = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout?.(6_000) }).then((r) => r.ok, () => false);
        const plan = reloadPlan(answered, sessionStorage.getItem(KEY), Date.now());
        if (!plan.reload) return;
        sessionStorage.setItem(KEY, plan.save);
        asked.current = true;
        start(() => router.refresh());
      } catch {
        /* sem onde contar as vezes, não atualiza sozinha */
      } finally {
        asking = false;
      }
    };
    const timer = window.setInterval(ask, EVERY_MS);
    // com sinal (só estava lento), já tenta; sem sinal, espera voltar
    const soon = window.setTimeout(ask, 1_500);
    window.addEventListener("online", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(soon);
      window.removeEventListener("online", ask);
      document.removeEventListener("visibilitychange", ask);
    };
    // outra tela aberta pelo app: ela já veio da rede, tenta logo a moldura também
  }, [at, router, pathname]);

  // eslint-disable-next-line react-hooks/purity -- a hora só decide "às", "ontem às" ou a data
  const text = pillText(online, at, Date.now());
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4 md:bottom-5 md:justify-start md:pl-5 lg:left-[232px]",
        // acima da barra de abas (ou da barra "Ver sacola", na loja com itens)
        onStore ? "bottom-[calc(env(safe-area-inset-bottom)+16px)] [body:has([data-bag-bar])_&]:bottom-[calc(env(safe-area-inset-bottom)+78px)] [body:has([data-bag-gift])_&]:bottom-[calc(env(safe-area-inset-bottom)+132px)]" : "bottom-[calc(max(14px,env(safe-area-inset-bottom))+72px)]",
      )}
    >
      {text && (
        <span className="theme-ink inline-flex items-center gap-2 rounded-full bg-ink py-2 pl-3 pr-3.5 text-[12.5px] font-medium text-on-ink shadow-pop animate-[rs-toast_.35s_var(--ease-spring)_both]">
          <WifiOff className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          {text}
        </span>
      )}
    </div>
  );
}
