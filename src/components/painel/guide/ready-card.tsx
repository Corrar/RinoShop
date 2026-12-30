"use client";

import { useId, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { ListChecks, Loader2 } from "lucide-react";
import { doReady } from "@/app/painel/assistente/deed-actions";
import { runAction } from "@/lib/safe-action";
import type { ReadyRow } from "@/lib/store-guide/deeds/ready";
import type { Deed, DeedReply } from "@/lib/store-guide/deeds/types";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { DeedCard } from "./deed-card";
import { Fold } from "./fold";
import { quiet, quietOnPage } from "./parts";

const SHOWN = 3;
const KEY = "vitraa:pronto:";
const noChange = () => () => {};

/**
 * "Já deixei pronto": o tempo e o retorno de cada serviço e o texto da loja, com um botão só. Nada muda antes do toque.
 * Fica montado com a lista vazia: feito, a página volta sem ela, e o Desfazer continua aqui.
 */
export function ReadyCard({ storeId, deeds, rows, next = null, quietly = false, onDone, onUndone }: { storeId: string; deeds: Deed[]; rows: ReadyRow[]; /** o próximo passo: só aparece quando a lista não está à vista, para sugerir uma coisa de cada vez */ next?: ReactNode; /** há uma pergunta ou um resultado na tela: o preto é dele */ quietly?: boolean; onDone?: (undo: Deed[]) => void; onUndone?: (undo: Deed[]) => void }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const [reply, setReply] = useState<DeedReply | null>(null);
  const [later, setLater] = useState(false);
  const [busy, start] = useTransition();
  // "Agora não" vale para esta lista: com um serviço novo, ela volta
  const sign = JSON.stringify(deeds);
  const skipped = useSyncExternalStore(noChange, () => {
    try {
      return localStorage.getItem(KEY + storeId) === sign;
    } catch {
      return false;
    }
  }, () => false);

  if (reply)
    return (
      <>
        <DeedCard reply={reply} focus onDone={onDone} onUndone={onUndone} />
        {next}
      </>
    );
  if (!rows.length || later || skipped) return next;

  function run() {
    if (busy) return;
    start(async () => {
      const r = await runAction(() => doReady(deeds));
      if (!r) return;
      start(() => {
        setReply(r);
        if (r.done) onDone?.(r.done.undo);
      });
    });
  }
  function skip() {
    if (busy) return;
    try {
      localStorage.setItem(KEY + storeId, sign);
    } catch {
      /* sem permissão: some só desta vez */
    }
    setLater(true);
  }
  const hidden = rows.length - SHOWN;
  return (
    <Fold icon={ListChecks} tone="bg-mint-soft text-mint-deep" title="Já deixei pronto" hint={rows.slice(0, SHOWN).map((r) => r.title).join(", ") + (hidden > 0 ? ` e mais ${hidden}` : "")}>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
      <p className="text-[14.5px] leading-snug text-fg-2">Confira. Só entra na loja quando você tocar.</p>
      <ul id={`${id}-l`} className="mt-1.5 divide-y divide-line">
        {(all ? rows : rows.slice(0, SHOWN)).map((r) => (
          <li key={r.title} className="py-2.5 text-[15px] leading-snug [overflow-wrap:anywhere]">
            <p className="font-semibold text-ink">{r.title}</p>
            <p className="mt-0.5 text-fg-2">{r.text}</p>
          </li>
        ))}
      </ul>
      {hidden > 0 && !all && (
        <button type="button" aria-expanded={false} aria-controls={`${id}-l`} onClick={() => setAll(true)} className={cn(quiet, "-ml-4 text-fg-2 hover:text-ink")}>
          Ver mais {hidden}
        </button>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={run} aria-disabled={busy} className={cn(quietly ? quietOnPage : dark, "flex-1 aria-disabled:opacity-60 sm:flex-none")}>
          {busy && <Loader2 className="motion-safe:animate-spin" aria-hidden />} Fazer tudo
        </button>
        <button type="button" onClick={skip} aria-disabled={busy} className={cn(quiet, "text-fg-2 hover:text-ink")}>
          Agora não
        </button>
      </div>
      </div>
    </Fold>
  );
}
