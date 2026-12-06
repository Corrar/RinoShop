"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { track } from "./track";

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
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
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
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await copyText(code);
        track({ storeId, type: "COUPON_COPY", source, refId: couponId });
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className={cn(
        "inline-flex h-10 items-center justify-between gap-3 rounded-[8px] border border-dashed pl-3.5 pr-3 text-[14px] transition-colors",
        copied ? "border-mint bg-mint-soft" : "border-fg-3/60 bg-card hover:bg-sunken",
        className,
      )}
      aria-label={`Copiar código ${code}`}
    >
      <span className="truncate font-semibold tracking-[.04em] text-ink">{code}</span>
      <span className={cn("inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold", copied ? "text-mint" : "text-coral")}>
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copiado!" : "Copiar"}
      </span>
    </button>
  );
}
