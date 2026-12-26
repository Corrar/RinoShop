"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { track } from "./track";
import { toast } from "@/components/ui/toast";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // fallback para navegadores sem Clipboard API / sem HTTPS
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    try {
      document.body.appendChild(ta);
      ta.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

/** Código do cupom com "Copiar" (registra COUPON_COPY) — caixa tracejada estilo iFood */
export function CopyCodeButton({
  code,
  storeId,
  couponId,
  source,
  className,
}: {
  code: string;
  storeId: string;
  couponId: string;
  source: EventSource;
  /** mantido por compatibilidade */
  tone?: "dark" | "light";
  /** traz a altura do botão (h-*) */
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!(await copyText(code))) {
          toast.error(`Não deu para copiar automaticamente. O código é ${code}.`);
          return;
        }
        track({ storeId, type: "COUPON_COPY", source, refId: couponId });
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className={cn(
        "inline-flex items-center justify-between gap-2 rounded-full min-[380px]:gap-3 pl-3.5 pr-3 text-[13px] sm:pl-4 sm:text-[14px] transition-colors",
        copied ? "bg-mint-soft" : "bg-sunken hover:bg-raised",
        className,
      )}
      aria-label={`Copiar código ${code}`}
    >
      <span className="min-w-0 truncate font-semibold tracking-[.04em] text-ink">{code}</span>
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold sm:text-[13px]", copied ? "text-mint-deep" : "text-coral-deep")}>
        {copied ? <Check className="size-3.5 sm:size-4" /> : <Copy className="size-3.5 sm:size-4" />}
        {/* em telas bem estreitas o código tem prioridade: fica só o ícone */}
        <span className="max-[379px]:sr-only">{copied ? "Copiado!" : "Copiar"}</span>
      </span>
    </button>
  );
}
