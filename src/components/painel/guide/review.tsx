"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Ban, Check, ChevronDown, Loader2, Sparkles, TriangleAlert, Undo2, type LucideIcon } from "lucide-react";
import { turnOffOnRequest, undoOffOnRequest } from "@/app/painel/assistente/review-actions";
import { dark } from "@/components/painel/addons/window";
import { SURFACE } from "@/components/painel/surface";
import { runAction } from "@/lib/safe-action";
import { reviewClear, reviewTitle, withDone, type DoneFinding } from "@/lib/store-review/text";
import type { ReviewFinding, ReviewWeight, StoreReview } from "@/lib/store-review/types";
import { cn } from "@/lib/utils";
import { quiet } from "./parts";

const WEIGHT: Record<ReviewWeight, { icon: LucideIcon; tone: string; /** a cor sozinha não chega a quem ouve a tela */ say: string }> = {
  stops: { icon: Ban, tone: "bg-coral-soft text-coral", say: "Impede o cliente de comprar" },
  hurts: { icon: TriangleAlert, tone: "bg-amber-soft text-amber-deep", say: "Atrapalha o cliente" },
  better: { icon: Sparkles, tone: "bg-sunken text-fg-2", say: "Dá para melhorar" },
};

/** O que resolve em um toque, e a volta */
const ACTS = { "off-request": { run: turnOffOnRequest, undo: undoOffOnRequest } } as const;

/**
 * Topo do Assistente: o que está atrapalhando a loja hoje. O mais grave já vem aberto com o botão que resolve; os
 * outros aparecem ao tocar. Com tudo certo, uma linha só.
 */
export function StoreReviewCard({ review }: { review: StoreReview }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  // depois do toque a revisão nova já vem sem o ponto: a resposta e o Desfazer ficam no lugar dele
  const [done, setDone] = useState<DoneFinding | null>(null);
  const [busy, start] = useTransition();
  const doneText = useRef<HTMLParagraphElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const focus = useRef<"done" | "back" | null>(null);

  useEffect(() => {
    if (!focus.current) return;
    (focus.current === "done" ? doneText : back).current?.focus({ preventScroll: true });
    focus.current = null;
  }, [done]);

  const rows = withDone(review.findings, done);
  const left = rows.filter((r) => r.kind === "finding").length;

  function act(f: ReviewFinding, at: number) {
    if (!f.act || busy) return;
    const { run } = ACTS[f.act];
    start(async () => {
      if (!(await runAction(run))) return;
      focus.current = "done";
      start(() => setDone({ finding: f, at }));
    });
  }
  function undo() {
    const what = done?.finding.act;
    if (!what || busy) return;
    start(async () => {
      if (!(await runAction(ACTS[what].undo))) return;
      focus.current = "back";
      start(() => setDone(null));
    });
  }

  if (!rows.length) {
    return (
      <p className="flex items-center gap-2 px-1 text-[14px] leading-snug text-fg-2">
        <Check className="size-[18px] shrink-0 text-mint-deep" strokeWidth={2.4} aria-hidden />
        {reviewClear(review.checked)}
      </p>
    );
  }

  const shown = all ? rows : rows.slice(0, 1);
  const hidden = rows.length - 1;
  return (
    <section className={cn(SURFACE, "min-w-0 overflow-hidden")} aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="px-4 pt-4 text-[17px] font-bold leading-tight tracking-[-0.01em] text-ink sm:px-5 sm:pt-5">
        {left ? reviewTitle(left) : "Tudo certo na loja agora"}
      </h2>
      <ul id={`${id}-l`} className="mt-1.5 divide-y divide-line px-4 sm:px-5">
        {shown.map((row, i) => {
          const f = row.finding;
          if (row.kind === "done") {
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
                  <Check className="size-[18px]" strokeWidth={2.4} />
                </span>
                <p ref={doneText} tabIndex={-1} className="min-w-[150px] flex-1 text-[15px] font-semibold leading-snug text-ink outline-none">
                  {f.done ?? "Pronto."}
                </p>
                <button type="button" onClick={undo} aria-disabled={busy} className={cn(quiet, "shrink-0 bg-sunken hover:bg-raised aria-disabled:opacity-60")}>
                  {busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Undo2 aria-hidden />} Desfazer
                </button>
              </li>
            );
          }
          // o primeiro começa aberto, os outros fechados
          const open = (i === 0) !== toggled.has(f.id);
          const { icon: Icon, tone, say } = WEIGHT[f.weight];
          return (
            <li key={f.id} className={cn(i > 0 && "motion-safe:animate-fade-up")}>
              <h3>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`${id}-${f.id}`}
                  onClick={() => setToggled((was) => new Set(was.has(f.id) ? [...was].filter((x) => x !== f.id) : [...was, f.id]))}
                  className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-left"
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)} aria-hidden>
                    <Icon className="size-[18px]" strokeWidth={2.1} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                    <span className="sr-only">{say}: </span>
                    {f.title}
                  </span>
                  <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
                </button>
              </h3>
              <div id={`${id}-${f.id}`} hidden={!open} className="pb-4 sm:pl-12">
                <p className="text-[14.5px] leading-snug text-fg-2">{f.why}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {f.act ? (
                    <>
                      <button ref={back} type="button" onClick={() => act(f, i)} aria-disabled={busy} className={cn(dark, "flex-1 aria-disabled:opacity-60 sm:flex-none")}>
                        {busy && <Loader2 className="motion-safe:animate-spin" aria-hidden />} {f.label}
                      </button>
                      <Link href={f.href} className={cn(quiet, "text-fg-2 hover:text-ink")}>
                        Ver a opção
                      </Link>
                    </>
                  ) : (
                    <Link href={f.href} className={cn(dark, "w-full sm:w-auto")}>
                      {f.label}
                    </Link>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={all}
          aria-controls={`${id}-l`}
          onClick={() => setAll(!all)}
          className="flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-line text-[14.5px] font-semibold text-fg-2 transition-colors hover:text-ink"
        >
          {all ? "Mostrar menos" : hidden === 1 ? "Ver mais 1 ponto" : `Ver mais ${hidden} pontos`}
          <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", all && "rotate-180")} aria-hidden />
        </button>
      )}
    </section>
  );
}
