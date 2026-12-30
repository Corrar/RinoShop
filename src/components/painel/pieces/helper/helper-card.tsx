"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, X } from "lucide-react";
import { useLocalStore } from "@/components/site/cart/local-store";
import { PieceArt } from "@/components/site/piece-art";
import type { NextStep } from "@/lib/piece-agent/types";
import { cn } from "@/lib/utils";
import { listStore, waitingText } from "../../photo/saved";
import { SURFACE } from "../../surface";
import type { Notice, PieceRow } from "../list";
import { firstStep, hide } from "./view";
import { hiddenStore, useWaiting, waitingPieces } from "./waiting";

/**
 * Um cartão por vez: o que trava a venda, o que ficou pela metade no aparelho, a melhor coisa a fazer agora e,
 * por fim, o limite do plano e a conferência do cadastro
 */
export function HelperCard({ notice, steps, rows, storeSlug, onGo, onHide }: { notice: Notice | null; steps: NextStep[]; rows: PieceRow[]; storeSlug: string; onGo: (step: NextStep) => void; /** dispensou: o botão sumiu, e o foco precisa de lugar */ onHide: () => void }) {
  const read = waitingText(useLocalStore(listStore(storeSlug)));
  const left = useWaiting(storeSlug);
  const store = hiddenStore(storeSlug);
  const hidden = useLocalStore(store);
  // dispensou um: o próximo só na outra visita, senão a pessoa fecha um cartão atrás do outro
  const [quiet, setQuiet] = useState(false);

  if (notice?.key === "stuck") return <LinkCard {...notice} />;
  if (read) return <LinkCard title={read} text="Falta conferir e colocar na loja." href="/painel/produtos/foto" />;
  if (left) return <LinkCard title={waitingPieces(left)} text="Falta completar e publicar." href="/painel/produtos/pecas" />;
  if (quiet) return null;
  const step = firstStep(steps, hidden, rows);
  if (!step) return notice && <LinkCard {...notice} />;
  const dismiss = () => {
    store.set((h) => hide(h, step, Date.now()));
    setQuiet(true);
    onHide();
  };
  return <StepCard step={step} onGo={() => onGo(step)} onHide={dismiss} />;
}

function LinkCard({ title, text, href }: { title: string; text: string; href: string | null }) {
  const inside = (
    <>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
        <b className="text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{title}</b>
        <span className="text-[13px] text-fg-2">{text}</span>
      </span>
      {href && <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />}
    </>
  );
  const box = cn(SURFACE, "flex min-h-14 items-center gap-3 px-5 py-3.5");
  return href ? (
    <Link href={href} className={cn(box, "transition-transform active:scale-[.99] motion-reduce:transition-none")}>
      {inside}
    </Link>
  ) : (
    <div className={box}>{inside}</div>
  );
}

const act = "mt-2.5 inline-flex h-11 items-center justify-center justify-self-start whitespace-nowrap rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] motion-reduce:transition-none";
function StepCard({ step, onGo, onHide }: { step: NextStep; onGo: () => void; onHide: () => void }) {
  const images = step.images.slice(0, 3);
  return (
    <section aria-label="Sugestão" className={cn(SURFACE, "relative flex items-start gap-3.5 py-4 pl-4 pr-12 sm:pl-5")}>
      {images.length > 0 && (
        <span className="flex shrink-0" aria-hidden>
          {images.map((url, i) => (
            <PieceArt key={url} name="" imageUrl={url} emoji="" sizes="52px" rounded="rounded-[12px]" className={cn("h-[66px] w-[52px]", images.length > 1 && "ring-2 ring-card", i > 0 && "-ml-8")} />
          ))}
        </span>
      )}
      <div className="grid min-w-0 flex-1 leading-snug">
        <b className="text-[15.5px] font-semibold text-ink [overflow-wrap:anywhere]">{step.title}</b>
        <span className="mt-0.5 text-[13.5px] text-fg-2">{step.text}</span>
        {"href" in step.go ? (
          <Link href={step.go.href} className={act}>
            {step.button}
          </Link>
        ) : (
          <button type="button" onClick={onGo} className={act}>
            {step.button}
          </button>
        )}
      </div>
      <button type="button" onClick={onHide} aria-label="Agora não" title="Agora não" className="absolute right-1 top-1 grid size-11 place-items-center rounded-full text-fg-3 hover:text-ink">
        <X className="size-4" />
      </button>
    </section>
  );
}
