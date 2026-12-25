"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/** iPhone, iPad e iPod (o iPad novo se diz "Macintosh", mas tem toque): a Carteira do Google não existe lá */
function isApple() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}
const noop = () => () => {};

/**
 * "Adicionar à Carteira do Google": pede o link ao servidor e abre a página do Google.
 * O desenho é o selo oficial do Google em português do Brasil (diretrizes de marca da
 * Google Wallet API): não mudar cor, texto nem proporção.
 * Some no iPhone/iPad (lá não tem Carteira do Google).
 */
export function GoogleWalletButton({ storeId, className }: { storeId: string; className?: string }) {
  // no servidor (e no 1º desenho) fica escondido; no aparelho decide de verdade
  const hidden = useSyncExternalStore(noop, isApple, () => true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // voltou da página do Google (cache do "voltar" do Android ou aba aberta por cima):
  // o botão volta a funcionar, para salvar de novo se precisar
  useEffect(() => {
    const reset = () => {
      if (document.visibilityState === "visible") setBusy(false);
    };
    window.addEventListener("pageshow", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  if (hidden) return null;

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/wallet/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      setError(data.error ?? "Não deu para abrir a Carteira agora. Tente de novo.");
    } catch {
      setError("Sem conexão. Confira a internet e tente de novo.");
    }
    setBusy(false);
  }

  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <button
        type="button"
        onClick={add}
        disabled={busy}
        aria-busy={busy}
        aria-label="Adicionar à Carteira do Google"
        className="rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60"
      >
        <img src="/wallet/adicionar-a-carteira-do-google.svg" alt="" width={372} height={50} className="block h-auto w-[264px] sm:w-[300px] max-w-full" />
      </button>
      {busy ? <p className="text-[12.5px] sm:text-[13px] text-fg-2">Abrindo a Carteira…</p> : null}
      {error ? (
        <p role="alert" className="text-center text-[12.5px] sm:text-[13px] text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
