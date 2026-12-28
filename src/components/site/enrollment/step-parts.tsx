"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, RotateCw } from "lucide-react";
import { SheetClose } from "@/components/site/store/sheet";
import { cn } from "@/lib/utils";

/* Peças das folhas com mais de um passo: cabeçalho com voltar, miolo que rola e o botão do pé. */

export function StepHeader({ title, titleId, eyebrow, onBack, onClose, busy }: { title: string; titleId: string; eyebrow?: string; /** ausente = primeiro passo */ onBack?: () => void; onClose: () => void; busy?: boolean }) {
  const h = useRef<HTMLHeadingElement>(null);
  const was = useRef(title);
  // passo novo: o foco (e o leitor de tela) vai para o título; na abertura quem cuida é a folha
  useEffect(() => {
    if (was.current === title) return;
    was.current = title;
    h.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="flex shrink-0 items-center gap-1.5 border-b border-line px-4 pb-2.5 pt-5 sm:px-5 sm:pb-3.5">
      {onBack && (
        <button type="button" onClick={onBack} disabled={busy} aria-label="Voltar" className="hit relative -ml-2 grid size-9 shrink-0 place-items-center rounded-full text-ink hover:bg-hover disabled:opacity-40">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      )}
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="mb-0.5 truncate text-[12.5px] text-fg-2 sm:text-[13px]">{eyebrow}</p>}
        <h2 ref={h} id={titleId} tabIndex={-1} className="text-[16px] font-semibold leading-tight text-ink outline-none sm:text-[18px]">
          {title}
        </h2>
      </div>
      <SheetClose onClick={onClose} disabled={busy} className="hit relative z-30 -mr-1.5 sm:mr-0" />
    </div>
  );
}

export function StepBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("no-scrollbar grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:p-5", className)}>{children}</div>;
}

export function StepFoot({ error, href, children }: { error?: string | null; /** onde resolver o que o erro diz */ href?: string; children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-line px-4 py-2.5 sm:px-5 sm:py-3.5">
      {error && (
        <p role="alert" className="mb-2.5 text-[13px] leading-snug text-danger sm:text-[14px]">
          {error}
          {href && (
            <Link href={href} className="hit relative ml-1.5 font-semibold underline underline-offset-4">
              Abrir
            </Link>
          )}
        </p>
      )}
      {children}
    </div>
  );
}

export function MainButton({ children, busy, ...props }: { children: ReactNode; busy?: boolean } & Omit<React.ComponentProps<"button">, "className">) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-2 text-[15px] font-semibold text-on-ink transition-[transform,opacity] active:scale-[.98] disabled:opacity-50">
      {busy && <Loader2 className="size-[18px] animate-spin motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}

/** Texto que é botão: "Nenhum horário serve" */
export function TextButton({ children, ...props }: { children: ReactNode } & Omit<React.ComponentProps<"button">, "className">) {
  return (
    <button type="button" {...props} className="mx-auto flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-ink underline decoration-line-2 decoration-2 underline-offset-4 hover:decoration-fg-3 disabled:opacity-50">
      {children}
    </button>
  );
}

export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="grid justify-items-start gap-2.5 rounded-[16px] bg-bone p-4">
      <p className="text-[14px] leading-snug text-fg">{message}</p>
      <button type="button" onClick={onRetry} className="hit press relative inline-flex min-h-9 items-center gap-2 rounded-full bg-card px-4 text-[13.5px] font-semibold text-ink ring-1 ring-line-2">
        <RotateCw className="size-4" aria-hidden /> Tentar de novo
      </button>
    </div>
  );
}

const BONE = "block animate-pulse bg-sunken motion-reduce:animate-none";
/** Enquanto monta: o desenho do calendário e dos quadrados, para nada pular */
export function PlanSkeleton() {
  return (
    <div role="status" aria-label="Montando suas aulas" className="grid gap-3">
      <span className={cn(BONE, "h-6 w-40 rounded-[8px]")} />
      <span className={cn(BONE, "h-[170px] rounded-[16px]")} />
      <div className="grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn(BONE, "h-[54px] rounded-[14px]")} />
        ))}
      </div>
    </div>
  );
}
