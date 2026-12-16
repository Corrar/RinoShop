"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ANDROID_PACKAGE_DEFAULT, APP_COOKIE } from "@/lib/app-mode";

const TAB_MARK = "vt_app_tab";
const ON = `${APP_COOKIE}=android`;

/**
 * Mantém o cookie do modo app certo nas duas pontas, porque o app Android (TWA) e o Chrome do
 * mesmo celular dividem os cookies:
 * - aba aberta pelo app (marca na sessão da aba): se o cookie sumiu (a pessoa abriu um link no
 *   Chrome, que apagou), grava de novo e recarrega, para as telas de compra não voltarem no app;
 * - aba comum do navegador, nunca aberta pelo app: apaga o cookie e recarrega com tudo do site.
 * Confere ao abrir, a cada troca de página e quando o app volta para a frente.
 */
export function AppModeSync() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const sync = () => {
      try {
        const fromApp =
          new URLSearchParams(window.location.search).get("app") === "android" ||
          document.referrer.startsWith(`android-app://${ANDROID_PACKAGE_DEFAULT}`);
        if (fromApp) sessionStorage.setItem(TAB_MARK, "1");
        const marked = sessionStorage.getItem(TAB_MARK) === "1";
        const has = document.cookie.split("; ").includes(ON);
        if (marked && !has) {
          document.cookie = `${ON}; path=/; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
          router.refresh();
        } else if (!marked && has && window.matchMedia("(display-mode: browser)").matches) {
          document.cookie = `${APP_COOKIE}=; path=/; max-age=0; samesite=lax`;
          router.refresh();
        }
      } catch {
        // sem sessionStorage (modo restrito): deixa como está
      }
    };
    sync();
    const onShow = () => document.visibilityState === "visible" && sync();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [router, pathname]);
  return null;
}
