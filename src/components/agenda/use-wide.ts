"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)";
const watch = (tell: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", tell);
  return () => m.removeEventListener("change", tell);
};
/** Tela de computador? null = ainda não dá para saber (servidor): desenhe os dois, com lg:hidden e max-lg:hidden */
export const useWide = (): boolean | null => useSyncExternalStore<boolean | null>(watch, () => window.matchMedia(QUERY).matches, () => null);
