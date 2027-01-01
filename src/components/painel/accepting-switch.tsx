"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { setAcceptingOrders } from "@/app/painel/pedidos/actions";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { titleOf, type BoardWords } from "./order-words";
import { PauseDialog } from "./pause-dialog";

/**
 * "Recebendo pedidos" no cartão de vendas: a chave desliga perguntando por quanto
 * tempo e liga na hora. O estado vem sempre do servidor (a ação atualiza a página), então a
 * pausa que venceu e a mudança feita em outro aparelho aparecem iguais aqui e no quadro.
 */
export function AcceptingSwitch({ accepting, resume, words }: { accepting: boolean; resume: string | null; words: Pick<BoardWords, "one" | "female"> }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, start] = useTransition();
  const apply = (next: boolean, minutes: number | null) => {
    setChoosing(false);
    start(async () => {
      await runAction(() => setAcceptingOrders(next, minutes));
    });
  };
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={accepting}
        aria-label={`Receber ${words.one}s pelo app`}
        aria-describedby="recebendo-nota"
        disabled={busy}
        onClick={() => (accepting ? setChoosing(true) : apply(true, null))}
        className="flex min-h-[52px] w-full items-center gap-3 text-left disabled:opacity-60"
      >
        <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <b className="text-[15px] font-semibold text-ink">{accepting ? `Recebendo ${words.one}s` : `${titleOf(words)} ${words.female ? "pausadas" : "pausados"}`}</b>
          {/* ligada, a chave já se explica; a frase fica para quem ouve a tela */}
          <span id="recebendo-nota" className={accepting ? "sr-only" : "text-[13px] font-medium text-coral"}>
            {accepting ? "Desligue para pausar um pouco" : resume ? `A loja ${resume} sozinha` : "Ligue quando quiser voltar"}
          </span>
        </span>
        {busy && <Loader2 className="size-4 shrink-0 animate-spin text-fg-2" aria-hidden />}
        <span aria-hidden className={cn("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300", accepting ? "bg-[#2f8f54]" : "bg-ink/20")}>
          <i
            className={cn(
              "absolute left-[2px] top-[2px] size-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/.3)] transition-transform duration-300 ease-soft",
              accepting && "translate-x-5",
            )}
          />
        </span>
      </button>
      {choosing && <PauseDialog onClose={() => setChoosing(false)} onPick={(m) => apply(false, m)} />}
    </>
  );
}
