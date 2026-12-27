"use client";

import { useSyncExternalStore } from "react";
import { RIDER_APP } from "./app";

const never = () => () => {};
/**
 * A página foi carregada já dentro do Vitraa Entrega? Vindo de outra tela sem recarregar (a de entrar, por
 * exemplo), o convite de instalar que o navegador guardou é o do app do cliente.
 */
export const useOwnLoad = () =>
  useSyncExternalStore(never, () => {
    const load = performance.getEntriesByType("navigation")[0];
    return Boolean(load) && new URL(load.name, location.origin).pathname.startsWith(RIDER_APP.scope);
  }, () => false);
