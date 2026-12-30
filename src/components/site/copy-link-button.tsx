"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/components/site/copy-code-button";
import { toast } from "@/components/ui/toast";

/** "Copiar link": para colar no navegador, quando o botão não abre */
export function CopyLinkButton({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyText(link))) return toast.error("Não deu para copiar o link.");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" onClick={copy} className="press inline-flex h-11 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold text-ink hover:bg-hover sm:text-[14px]">
      {copied ? <Check className="size-4 text-mint" strokeWidth={2.4} aria-hidden /> : <Copy className="size-4" strokeWidth={2} aria-hidden />}
      <span aria-live="polite">{copied ? "Link copiado" : "Copiar link"}</span>
    </button>
  );
}
