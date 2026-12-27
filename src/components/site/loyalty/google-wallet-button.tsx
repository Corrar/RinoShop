"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** iPhone, iPad e iPod (o iPad novo se diz "Macintosh", mas tem toque): a Carteira do Google não existe lá */
function isApple() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}
const noop = () => () => {};

/* Saiu agora para a página do Google: vale para todas as telas da aba (a volta pode ser outra tela,
   ou esta recarregada, com o que o servidor sabia antes). */
const ASKED_FOR = 10 * 60_000;
const askedKey = (storeId: string) => `vitraa:carteira:${storeId}`;
function markAsked(storeId: string) {
  try {
    sessionStorage.setItem(askedKey(storeId), String(Date.now()));
  } catch {}
}
function justAsked(storeId: string) {
  try {
    return Date.now() - Number(sessionStorage.getItem(askedKey(storeId)) ?? 0) < ASKED_FOR;
  } catch {
    return false;
  }
}

/**
 * "Adicionar à Carteira do Google": pede o link ao servidor e abre a página do Google.
 * O desenho é o selo oficial do Google em português do Brasil (diretrizes de marca da
 * Google Wallet API): não mudar cor, texto nem proporção.
 * Some no iPhone/iPad (lá não tem Carteira do Google).
 *
 * Cartão já salvo: no lugar do selo fica "Salvo na Carteira do Google", que abre o cartão. Quem
 * diz se está salvo é o Google (GET /api/wallet/google); pergunta ao abrir a tela e na volta da
 * página do Google, e só para quem já pediu para salvar (`asked`).
 */
export function GoogleWalletButton({
  storeId,
  asked,
  saved: savedBefore,
  className,
}: {
  storeId: string;
  /** já abriu a página de salvar alguma vez */
  asked: boolean;
  /** a última resposta do Google: estava salvo */
  saved: boolean;
  className?: string;
}) {
  // no servidor (e no 1º desenho) fica escondido; no aparelho decide de verdade
  const hidden = useSyncExternalStore(noop, isApple, () => true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(savedBefore);
  // voltou da página do Google (cache do "voltar" do Android, aba aberta por cima ou página
  // recarregada): o botão volta a funcionar, e confere se o cartão foi salvo
  useEffect(() => {
    if (hidden) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    let last = 0;
    let sent = 0;
    let seen = 0;
    const check = async () => {
      const n = ++sent;
      try {
        const res = await fetch(`/api/wallet/google?loja=${encodeURIComponent(storeId)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { saved?: boolean };
        // resposta atrasada não desfaz uma mais nova
        if (n < seen) return;
        seen = n;
        setSaved(data.saved === true);
        if (data.saved) timers.forEach(clearTimeout);
      } catch {
        // sem internet: fica como estava
      }
    };
    /** quem acabou de sair para salvar: o Google leva uns segundos, pergunta de novo. O resto, 1 vez */
    const round = (pause: number) => {
      const fresh = justAsked(storeId);
      if ((!asked && !fresh) || Date.now() - last < (fresh ? 1000 : pause)) return;
      last = Date.now();
      timers.forEach(clearTimeout);
      timers = (fresh ? [0, 3000, 8000] : [0]).map((ms) => setTimeout(check, ms));
    };
    const back = () => {
      if (document.visibilityState !== "visible") return;
      setBusy(false);
      round(60_000);
    };
    round(0);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [hidden, storeId, asked]);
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
        markAsked(storeId);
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
      {saved ? (
        <button
          type="button"
          onClick={add}
          disabled={busy}
          aria-busy={busy}
          className="flex min-h-11 w-full items-center gap-2.5 rounded-[14px] bg-mint-soft px-3.5 py-2 text-left transition-transform active:scale-[.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60"
        >
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint text-white">
            <Check className="size-3.5" strokeWidth={3} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-[13px] sm:text-[14px] font-semibold leading-snug text-mint">Salvo na Carteira do Google</span>
          <span className="flex shrink-0 items-center gap-0.5 text-[12.5px] sm:text-[13px] font-medium text-mint">
            Abrir
            <ChevronRight className="size-4" aria-hidden />
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={add}
          disabled={busy}
          aria-busy={busy}
          aria-label="Adicionar à Carteira do Google"
          className="hit relative rounded-full transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60"
        >
          <img src="/wallet/adicionar-a-carteira-do-google.svg" alt="" width={372} height={50} className="block h-auto w-[264px] sm:w-[300px] max-w-full" />
        </button>
      )}
      {busy ? <p className="text-[12.5px] sm:text-[13px] text-fg-2">Abrindo a Carteira…</p> : null}
      {error ? (
        <p role="alert" className="text-center text-[12.5px] sm:text-[13px] text-danger-deep">
          {error}
        </p>
      ) : null}
    </div>
  );
}
