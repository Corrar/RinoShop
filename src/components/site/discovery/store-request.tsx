"use client";

import { useState, useTransition } from "react";
import { Check, Store } from "lucide-react";
import { requestStore } from "@/app/(site)/buscar/actions";
import { runAction } from "@/lib/safe-action";
import { pillButton } from "./empty";

/** fora do componente: com a mesma função, o foco só vem quando o aviso aparece, não a cada atualização da tela */
const focusOnce = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/**
 * "Quero essa loja no Vitraa": aparece quando a busca não acha nada e na categoria vazia.
 * Quem usa passa `key` com o termo e a cidade, para o "Anotado!" não ficar na busca seguinte.
 */
export function StoreRequest({ term, city, tone = "coral" }: { term: string; city: string; tone?: "coral" | "light" }) {
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (done)
    return (
      <p
        // o botão some: o foco vem para a resposta (e o leitor de tela lê)
        ref={focusOnce}
        tabIndex={-1}
        className="flex max-w-sm items-start gap-2 rounded-[14px] bg-mint-soft px-3.5 py-2.5 text-left text-[13px] leading-relaxed text-ink outline-none sm:px-4 sm:py-3 sm:text-[14px]"
      >
        <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-mint" strokeWidth={2.6} />
        <span>
          <b className="font-semibold">Anotado!</b> Vamos mostrar a comerciantes de {city} que tem gente procurando. Não dá para
          prometer, mas cada pedido ajuda.
        </span>
      </p>
    );

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          // falha (limite, sem internet) já vira aviso na tela
          const res = await runAction(() => requestStore(term));
          if (res?.ok) setDone(true);
        })
      }
      className={pillButton(tone)}
    >
      <Store aria-hidden className="size-4 shrink-0" />
      {pending ? "Anotando…" : "Quero essa loja no Vitraa"}
    </button>
  );
}
