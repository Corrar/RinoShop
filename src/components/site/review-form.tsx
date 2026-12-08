"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Star } from "lucide-react";
import { submitReview, type ReviewState } from "@/app/(site)/loja/[slug]/actions";
import { Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";
import { safeAction } from "@/lib/safe-action";

const safeSubmitReview = safeAction(submitReview);

const LABELS = ["", "Ruim", "Poderia melhorar", "Bom", "Muito bom", "Excelente!"];

export function ReviewForm({
  storeId,
  existing,
  loggedIn,
  isOwner,
  loginHref,
  initialRating = 0,
}: {
  storeId: string;
  existing: { rating: number; comment: string } | null;
  loggedIn: boolean;
  isOwner: boolean;
  loginHref: string;
  /** nota já escolhida em "Meus pedidos" (?nota=) */
  initialRating?: number;
}) {
  const [state, action] = useActionState<ReviewState, FormData>(safeSubmitReview, null);
  const [rating, setRating] = useState(existing?.rating ?? initialRating);
  const [hover, setHover] = useState(0);
  const shown = hover || rating;

  if (!loggedIn) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-[8px] border border-line-2 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[16px] font-semibold text-ink">Já comprou aqui?</p>
          <p className="text-[14px] text-fg-2">Entre na sua conta para deixar sua avaliação.</p>
        </div>
        <Link
          href={loginHref}
          className="inline-flex h-11 items-center rounded-[8px] bg-coral px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#d01a27]"
        >
          Entrar para avaliar
        </Link>
      </div>
    );
  }
  if (isOwner) {
    return (
      <p className="rounded-[8px] bg-sunken p-4 text-[14px] text-fg-2">
        Esta é a sua loja — as avaliações são feitas pelos clientes. Responda pelo painel do lojista.
      </p>
    );
  }

  return (
    <form
      action={action}
      data-flash={!existing && initialRating > 0 ? "true" : undefined}
      className="grid gap-3 rounded-[8px] border border-line-2 bg-card p-4"
    >
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="rating" value={rating || ""} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[16px] font-semibold text-ink">
          {existing ? "Atualize sua avaliação" : "Avalie esta loja"}
        </p>
        <span className="text-[13px] font-medium text-[#D69A00]">{LABELS[shown]}</span>
      </div>
      <div className="flex gap-1" role="radiogroup" aria-label="Nota" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setRating(n)}
            className="grid size-10 place-items-center rounded-[8px] transition-transform duration-200 ease-spring hover:scale-110 active:scale-90"
          >
            <Star className={cn("size-7 transition-colors", n <= shown ? "fill-amber text-amber" : "fill-line-2 text-line-2")} />
          </button>
        ))}
      </div>
      {state?.errors?.rating && <p className="text-xs text-danger">{state.errors.rating[0]}</p>}
      <Textarea
        name="comment"
        defaultValue={existing?.comment ?? ""}
        maxLength={600}
        placeholder="Conte como foi o atendimento, o produto, a entrega… (opcional)"
        className="min-h-20"
      />
      <FormMessage state={state} />
      <SubmitButton className="justify-self-start" pendingText="Enviando…" disabled={!rating}>
        {existing ? "Atualizar avaliação" : "Publicar avaliação"}
      </SubmitButton>
    </form>
  );
}
