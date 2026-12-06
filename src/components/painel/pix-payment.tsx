"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Copy, Loader2, RefreshCw, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ActionButton } from "./confirm-button";

export function PixPayment({
  amount,
  description,
  pixCopyPaste,
  qrCodeSvg,
  expiresAt,
  serverNow,
  isMock,
  confirmAction,
  renewAction,
  cancelAction,
}: {
  amount: number;
  description: string;
  pixCopyPaste: string;
  qrCodeSvg?: string;
  expiresAt: string;
  serverNow: number;
  isMock: boolean;
  confirmAction: (prev: ActionState) => Promise<ActionState>;
  renewAction: () => Promise<unknown>;
  cancelAction: () => Promise<unknown>;
}) {
  const [state, confirm, pending] = useActionState(confirmAction, null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  const expired = left <= 0;
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");

  async function copy() {
    try {
      await navigator.clipboard.writeText(pixCopyPaste);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = pixCopyPaste;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
      <section className="grid gap-5 rounded-3xl border-[.5px] border-line-2 bg-card p-5 shadow-mat sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Pagamento via PIX</span>
            <p className="mt-2 font-display text-[40px] font-bold leading-none tracking-[-0.045em]">{money(amount)}</p>
            <p className="mt-1.5 text-[13.5px] text-fg-3">{description}</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[12.5px] font-medium",
              expired ? "bg-danger/15 text-danger" : "bg-sunken text-fg-2",
            )}
          >
            <Timer className="size-3.5" />
            {expired ? "Código vencido" : `Vence em ${mm}:${ss}`}
          </span>
        </div>

        <div className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
          <div className={cn("relative mx-auto w-full max-w-[240px] rounded-3xl bg-white p-3", expired && "opacity-30 blur-[2px]")}>
            {qrCodeSvg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCodeSvg)}`}
                alt="QR Code PIX"
                className="aspect-square w-full"
              />
            ) : (
              <div className="aspect-square w-full" />
            )}
          </div>
          <ol className="grid gap-3 text-[13.5px] text-fg-2">
            {[
              "Abra o app do seu banco e escolha pagar com PIX.",
              "Escaneie o QR Code ou use o PIX copia e cola abaixo.",
              "Confirme o pagamento e volte aqui para tocar em “Já paguei”.",
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sunken font-mono text-[11px] text-fg">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </div>

        <div className="grid gap-2">
          <span className="text-[13px] font-medium text-fg-2">PIX copia e cola</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <code className="min-w-0 flex-1 break-all rounded-[14px] border-[.5px] border-line bg-sunken px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
              {pixCopyPaste}
            </code>
            <Button type="button" variant={copied ? "secondary" : "primary"} size="lg" onClick={copy} disabled={expired}>
              {copied ? <Check className="size-4 text-mint" /> : <Copy className="size-4" />}
              {copied ? "Copiado!" : "Copiar código"}
            </Button>
          </div>
        </div>

        {isMock && (
          <p className="rounded-2xl bg-amber/10 px-4 py-3 text-[12.5px] leading-relaxed text-amber">
            Modo demonstração: nenhum valor é cobrado de verdade. O QR Code é ilustrativo e o botão “Já paguei” confirma o
            pagamento na hora.
          </p>
        )}

        <FormMessage state={state} />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <ActionButton
            action={cancelAction}
            confirm="Desistir deste pagamento? O pedido será cancelado."
            variant="ghost"
            size="lg"
          >
            Cancelar pedido
          </ActionButton>
          {expired && !isMock ? (
            <ActionButton action={renewAction} variant="primary" size="lg">
              <RefreshCw className="size-4" /> Gerar novo código
            </ActionButton>
          ) : (
            <form action={confirm}>
              <Button type="submit" variant="coral" size="lg" disabled={pending} className="w-full sm:w-auto">
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                {pending ? "Confirmando…" : "Já paguei"}
              </Button>
            </form>
          )}
        </div>
        {expired && isMock && (
          <button type="button" onClick={() => renewAction()} className="text-center text-xs text-fg-3 hover:text-fg">
            Gerar um novo código
          </button>
        )}
      </section>

      <aside className="grid gap-3 rounded-3xl border-[.5px] border-line-2 bg-card p-5 text-[13px] text-fg-2 shadow-mat">
        <p className="flex gap-2.5">
          <ShieldCheck className="size-4 shrink-0 text-mint" /> Pagamento processado com segurança. O RinoShop nunca pede
          sua senha do banco.
        </p>
        <p className="flex gap-2.5">
          <Smartphone className="size-4 shrink-0 text-sky" /> O PIX cai na hora, inclusive fins de semana e feriados.
        </p>
        <p className="text-xs text-fg-3">Dúvidas? Fale com o suporte do RinoShop pelo WhatsApp.</p>
      </aside>
    </div>
  );
}
