"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { pillInk, pillLine } from "./ui";

/** Mensagem pronta: abre o WhatsApp para a pessoa escolher o grupo ou o contato, ou copia */
export function ShareText({ text, label, quiet }: { text: string; label: string; /** segunda ação da tela */ quiet?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={cn(quiet ? pillLine : pillInk, "min-w-0 flex-1")}>
        <WhatsAppIcon className="size-4 text-[#25D366]" /> {label}
      </a>
      <button
        type="button"
        aria-label="Copiar a mensagem"
        onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); toast.success("Mensagem copiada."); }, () => toast.error("Não deu para copiar."))}
        className={cn(pillLine, "size-11 shrink-0 px-0!")}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}
