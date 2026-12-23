"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { markKitShared } from "@/app/painel/divulgar/actions";

/** Link da loja para divulgar: copiar e mandar no WhatsApp com um texto pronto */
export function PromoKitShare({ url, display, whatsappHref, label = "Link da sua loja" }: { url: string; display: string; whatsappHref: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      // conta para o checklist do painel; falha de rede aqui não atrapalha a cópia
      markKitShared("copy").catch(() => undefined);
      setFailed(false);
      // volta ao normal depois de um tempo: o botão serve para copiar de novo
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
    }
  }
  const pill = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-colors";
  return (
    <div className="grid gap-3">
      <input
        readOnly
        value={url}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="h-12 min-w-0 rounded-[16px] bg-sunken px-4 text-[14px] text-ink outline-none focus:ring-[1.5px] focus:ring-ink"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copy} className={cn(pill, "bg-ink text-on-ink")}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Link copiado" : "Copiar link"}
        </button>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            markKitShared("whatsapp").catch(() => undefined);
          }}
          className={cn(pill, "border-[1.5px] border-line-2 text-ink hover:border-ink")}>
          <MessageCircle className="size-4" /> Mandar no WhatsApp
        </a>
      </div>
      <p className="text-[12.5px] leading-snug text-fg-2">
        No cartaz o endereço aparece como <b className="font-semibold text-ink">{display}</b>.
      </p>
      {/* lido por leitores de tela quando muda */}
      <p role="status" className="text-[12.5px] leading-snug text-fg-2 empty:hidden">
        {copied ? "Link copiado." : failed ? "Não deu para copiar: toque no link e copie na mão." : ""}
      </p>
    </div>
  );
}
