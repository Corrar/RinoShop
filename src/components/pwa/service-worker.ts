"use client";

import { WARM_KEY } from "@/lib/saved-copy";

type Keep = {
  type: "vitraa:guardar";
  /** endereços a guardar: só o caminho (e o ?t= de pedido e orçamento) */
  paths: string[];
  /** conta da página que pede: se o aparelho já é de outra, nada é guardado */
  account: string;
  city: string;
  images?: string[];
  /** guarda de novo mesmo com cópia recente */
  again?: boolean;
};

/**
 * Manda um recado para o service worker (public/sw.js). Sem ele (navegador antigo, desenvolvimento), nada acontece.
 * `done` recebe se todas as páginas pedidas ficaram guardadas.
 */
export function tellServiceWorker(message: { type: "vitraa:conta"; account: string } | Keep, done?: (all: boolean) => void) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.ready
    .then((r) => {
      if (!done) return r.active?.postMessage(message);
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = (e) => done(e.data === true);
      r.active?.postMessage(message, [port2]);
    })
    .catch(() => {});
}

/** Ao tocar em Sair: apaga na hora as páginas guardadas, mesmo que a internet não deixe a saída terminar */
export function forgetSavedPages() {
  tellServiceWorker({ type: "vitraa:conta", account: "" });
  try {
    // quem entrar de novo hoje guarda as telas principais outra vez
    localStorage.removeItem(WARM_KEY);
  } catch {
    /* storage bloqueado: nem foi anotado */
  }
}
