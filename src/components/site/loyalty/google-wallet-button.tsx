"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/** iPhone, iPad e iPod (o iPad novo se diz "Macintosh", mas tem toque): a Carteira do Google não existe lá */
function isApple() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}
const noop = () => () => {};

/** Símbolo da carteira: três cartões coloridos dentro de uma carteira */
function WalletMark() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className="shrink-0">
      <rect x="3" y="4" width="18" height="6" rx="2" fill="#4285F4" />
      <rect x="3" y="7" width="18" height="6" rx="2" fill="#34A853" />
      <rect x="3" y="10" width="18" height="6" rx="2" fill="#FBBC04" />
      <path d="M3 13.5c0-1.1.9-2 2-2h4.2c.6 0 1.1.3 1.5.8l.6.8c.4.5.9.8 1.5.8H19c1.1 0 2 .9 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#EA4335" />
    </svg>
  );
}

/**
 * "Adicionar à Carteira do Google": pede o link ao servidor e abre a página do Google.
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
        className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-[#1F1F1F] px-5 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-70"
      >
        <WalletMark />
        {busy ? "Abrindo…" : "Adicionar à Carteira do Google"}
      </button>
      {error ? (
        <p role="alert" className="text-center text-[13px] text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
