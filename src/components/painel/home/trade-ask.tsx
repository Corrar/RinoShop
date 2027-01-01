"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { confirmTrade } from "@/app/painel/trade-actions";
import { toast } from "@/components/ui/toast";
import { runAction } from "@/lib/safe-action";
import { sectionHref } from "@/lib/store-sections";

const KEY = "vitraa:profissao:";
const NO = "nao";
/** depois disso, quem não respondeu não quer responder */
const TIMES = 5;
const noChange = () => () => {};

/** conta uma vez por carregamento da página: o Início se atualiza sozinho, e isso não é outro acesso */
const open = new Map<string, boolean>();
function asks(storeId: string): boolean {
  const known = open.get(storeId);
  if (known !== undefined) return known;
  let yes = false;
  try {
    const seen = localStorage.getItem(KEY + storeId);
    yes = seen !== NO && Number(seen ?? 0) < TIMES;
    if (yes) localStorage.setItem(KEY + storeId, String(Number(seen ?? 0) + 1));
  } catch {
    // sem armazenamento não dá para lembrar do Não: melhor não perguntar
  }
  open.set(storeId, yes);
  return yes;
}

/** A profissão que o app reconheceu pelo nome, confirmada com um toque */
export function TradeAsk({ storeId, trade, area }: { storeId: string; trade: string; area: string }) {
  const show = useSyncExternalStore(noChange, () => asks(storeId), () => false);
  const [no, setNo] = useState(false);
  const [busy, start] = useTransition();
  // disse Não agora: fica só o caminho para escolher, até sair da página
  if (!show && !no) return null;

  const yes = () =>
    start(async () => {
      const done = await runAction(() => confirmTrade(trade));
      if (done?.ok) toast.success("Pronto. O painel já fala a sua língua.");
    });
  function skip() {
    setNo(true);
    open.set(storeId, false);
    try {
      localStorage.setItem(KEY + storeId, NO);
    } catch {}
  }

  return (
    <section className="glass glass-flat flex items-center justify-between gap-3 rounded-[28px] py-3 pl-5 pr-3" aria-live="polite">
      <p className="min-w-0 text-balance text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{no ? "Qual é a sua profissão?" : `Você trabalha com ${area}?`}</p>
      {no ? (
        <Link href={sectionHref("servico")} className="grid h-11 shrink-0 place-items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink">
          Escolher
        </Link>
      ) : (
        <span className="flex shrink-0 gap-1.5">
          <button type="button" onClick={skip} disabled={busy} className="h-11 rounded-full bg-ink/[.07] px-4 text-[14px] font-semibold text-ink disabled:opacity-60">
            Não
          </button>
          <button type="button" onClick={yes} disabled={busy} aria-busy={busy} className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink disabled:opacity-60">
            {busy ? "Salvando…" : "Sim"}
          </button>
        </span>
      )}
    </section>
  );
}
