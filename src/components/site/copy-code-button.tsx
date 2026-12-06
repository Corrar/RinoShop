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

/** Código do cupom com botão "copiar" (registra COUPON_COPY) */
export function CopyCodeButton({
  code,
  storeId,
  couponId,
  source,
  tone = "dark",
  className,
}: {
  code: string;
  storeId: string;
  couponId: string;
  source: EventSource;
  /** "dark" = sobre cartão vívido claro; "light" = sobre fundo escuro */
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
        "group/copy inline-flex h-10 items-center justify-between gap-3 rounded-full border-[1.5px] border-dashed pl-4 pr-1 font-mono text-[13px] font-medium tracking-[.08em] transition-colors",
        tone === "dark" ? "border-black/25 bg-white/35 text-ink hover:bg-white/55" : "border-line-2 bg-sunken text-fg hover:bg-raised",
        className,
      )}
      aria-label={`Copiar código ${code}`}
    >
      <span className="truncate">{code}</span>
      <span
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 font-sans text-[12px] font-semibold tracking-normal transition-colors",
          copied ? "bg-mint text-white" : tone === "dark" ? "bg-ink text-white" : "bg-fg text-ink",
        )}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "Copiado!" : "Copiar"}
      </span>
    </button>
  );
}
