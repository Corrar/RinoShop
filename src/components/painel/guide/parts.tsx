"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Loader2, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { WAIT_AT, thinkingText } from "./guide-state";

/* Peças pequenas da tela do Assistente */

/** Botão de apoio, em cinza. No cartão ou no fundo da página */
export const quiet = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14.5px] font-semibold text-ink transition-colors disabled:opacity-40 [&_svg]:size-4";
export const quietOnPage = cn(quiet, "bg-sunken hover:bg-raised");

export type Problem = { text: string; /** repetir pode dar certo */ again: boolean };

/** Campo que cresce com o texto. O texto invisível por baixo dá a altura: funciona em celular antigo também */
export function Grow({ value, className, box, ...props }: Omit<ComponentProps<"textarea">, "value"> & { value: string; /** a caixa em volta */ box?: string }) {
  return (
    <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] [&>*]:[grid-area:1/1]", box)}>
      <span aria-hidden className={cn(className, "pointer-events-none invisible whitespace-pre-wrap [overflow-wrap:anywhere]")}>
        {value || props.placeholder}{" "}
      </span>
      <textarea rows={1} value={value} {...props} className={cn(className, "block size-full resize-none overflow-hidden bg-transparent outline-none [overflow-wrap:anywhere]")} />
    </div>
  );
}

/** A espera, contada por etapas e sem percentual: ninguém sabe quanto falta. Recebe o foco: o botão tocado saiu da tela */
export function Thinking({ className }: { className?: string }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timers = WAIT_AT.slice(1).map((ms, i) => window.setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);
  return (
    <p role="status" data-guide-wait tabIndex={-1} className={cn("flex min-w-0 items-center gap-2.5 font-semibold leading-tight text-ink outline-none", className)}>
      <Loader2 className="size-5 shrink-0 text-coral motion-safe:animate-spin" aria-hidden />
      <span key={step} className="min-w-0 motion-safe:animate-fade-up">
        {thinkingText(step)}
      </span>
    </p>
  );
}

/** Não deu: o porquê e, se adianta, tentar de novo */
export function ProblemNote({ problem, onRetry, onClose }: { problem: Problem; onRetry: () => void; onClose?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // no meio da página o aviso pode nascer fora da vista, ou embaixo da barra do pé
  useEffect(() => {
    if (!onClose) box.current?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando muda o aviso
  }, [problem]);
  return (
    <div ref={box} role="alert" className="scroll-mb-32 scroll-mt-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[18px] bg-amber-soft py-2.5 pl-3.5 pr-2 text-[14.5px] leading-snug text-amber-deep">
      <p className="min-w-[170px] flex-1 [overflow-wrap:anywhere]">{problem.text}</p>
      {problem.again && (
        <button type="button" onClick={onRetry} className={cn(quiet, "shrink-0 bg-card")}>
          <RotateCcw aria-hidden /> Tentar de novo
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Fechar o aviso" className="grid size-11 shrink-0 place-items-center rounded-full">
          <X className="size-[18px]" aria-hidden />
        </button>
      )}
    </div>
  );
}
