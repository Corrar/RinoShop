"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ANDROID_PACKAGE_DEFAULT, APP_COOKIE } from "@/lib/app-mode";

const TAB_MARK = "vt_app_tab";

/**
 * O app Android (TWA) e o Chrome do mesmo celular dividem os cookies. Se o cookie do modo app
 * aparecer numa aba comum do navegador, ele é apagado e a página recarrega com tudo do site.
 *
 * Na dúvida, mantém o modo app: só apaga quando a tela é de navegador ("display-mode: browser")
 * E esta aba nunca foi aberta pelo app (marca guardada na sessão da aba).
 */
export function AppModeSync() {
  const router = useRouter();
  useEffect(() => {
    try {
      const fromApp =
        new URLSearchParams(window.location.search).get("app") === "android" ||
        document.referrer.startsWith(`android-app://${ANDROID_PACKAGE_DEFAULT}`);
      if (fromApp) sessionStorage.setItem(TAB_MARK, "1");
      if (!document.cookie.split("; ").includes(`${APP_COOKIE}=android`)) return;
      if (sessionStorage.getItem(TAB_MARK) === "1") return;
      if (!window.matchMedia("(display-mode: browser)").matches) return;
      document.cookie = `${APP_COOKIE}=; path=/; max-age=0; samesite=lax`;
      router.refresh();
    } catch {
      // sem sessionStorage (modo restrito): deixa como está
    }
  }, [router]);
  return null;
}
