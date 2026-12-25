"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Gift } from "lucide-react";
import { referralLinkAction } from "@/app/(site)/indica/actions";
import type { ReferralOffer } from "@/lib/referral";
import { referralMessage, referralMinText, referralValueText } from "@/lib/referral-rules";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { copyText } from "@/components/site/copy-code-button";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";

const pill = "hit relative inline-flex h-9 sm:h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] sm:text-[14px] font-semibold transition-[opacity,background-color] disabled:opacity-60";

/** "Indique um amigo": cria o link da pessoa e oferece mandar no WhatsApp ou copiar */
export function ReferralCard({ offer, className }: { offer: ReferralOffer; className?: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();
  const { rules, invited, ordered } = offer;
  return (
    <section aria-label="Indique um amigo" className={cn("rounded-[20px] bg-card p-3 sm:p-4 shadow-float", className)}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 sm:size-10 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
          <Gift className="size-[18px] sm:size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] sm:text-[16px] font-semibold leading-tight text-ink">Indique um amigo: {referralValueText(rules)} para cada um</h2>
          <p className="mt-1 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">
            Seu amigo usa no primeiro pedido na {offer.storeName}{referralMinText(rules)}. O seu cupom chega quando o pedido dele for concluído.
          </p>
          {invited > 0 && (
            <p className="mt-1.5 text-[12.5px] sm:text-[13px] font-medium text-ink">
              {invited === 1 ? "1 amigo aceitou" : `${invited} amigos aceitaram`}
              {ordered > 0 && ` · ${ordered === 1 ? "1 já pediu" : `${ordered} já pediram`}`}
            </p>
          )}
        </div>
      </div>
      {link ? (
        <div className="mt-3.5 flex flex-wrap gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(referralMessage(offer.storeName, rules, link))}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(pill, "flex-1 bg-ink text-on-ink hover:opacity-90")}
          >
            <WhatsAppIcon className="size-4 shrink-0" /> Mandar no WhatsApp
          </a>
          <button
            type="button"
            onClick={async () => {
              if (!(await copyText(link))) {
                toast.error(`Não deu para copiar automaticamente. O link é ${link}`);
                return;
              }
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1800);
            }}
            className={cn(pill, "flex-1 border-[1.5px] border-ink text-ink")}
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copiado" : "Copiar link"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await runAction(() => referralLinkAction(offer.storeSlug));
              if (r?.ok && r.link) setLink(r.link);
            })
          }
          className={cn(pill, "mt-3.5 w-full bg-ink text-on-ink hover:opacity-90")}
        >
          {busy ? "Um instante…" : "Convidar um amigo"}
        </button>
      )}
    </section>
  );
}
