"use client";

import { useSyncExternalStore } from "react";

/**
 * O link aberto dentro do Instagram ou do Facebook fica no navegador do próprio app, e o Google recusa o login
 * em navegador embutido. Só estes dois: o app da Play Store roda no Chrome e não pode cair aqui.
 */
export function inAppBrowser(userAgent: string): "Instagram" | "Facebook" | null {
  if (/\bInstagram\b/.test(userAgent)) return "Instagram";
  return /\b(FBAN|FBAV|FB_IAB)\b/.test(userAgent) ? "Facebook" : null;
}

const never = () => () => {};
/** O app em que a página está aberta (null = navegador comum, e no servidor) */
export const useInAppBrowser = () => useSyncExternalStore(never, () => inAppBrowser(navigator.userAgent), () => null);
