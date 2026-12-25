"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/components/site/copy-code-button";
import { toast } from "@/components/ui/toast";

/** Copia a mensagem pronta para mandar a um comerciante do ramo */
export function CopyInviteButton({ text, subject }: { text: string; /** "sushi em Piacatu" */ subject: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      title={text}
      aria-label={`Copiar convite: ${subject}`}
      onClick={async () => {
        if (!(await copyText(text))) return toast.error("Não deu para copiar o convite.");
        setCopied(true);
        toast.success("Convite copiado. Cole no WhatsApp do comerciante.");
      }}
      className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-sunken px-4 text-[13px] font-medium text-ink transition-colors hover:bg-raised"
    >
      {copied ? <Check aria-hidden className="size-4 text-mint" /> : <Copy aria-hidden className="size-4" />}
      {copied ? "Copiado" : <>Copiar<span className="max-sm:hidden">convite</span></>}
    </button>
  );
}
