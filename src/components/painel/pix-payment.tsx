"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { runAction, safeAction } from "@/lib/safe-action";
import { copyText } from "@/components/site/copy-code-button";
import { toast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { Check, Copy, Hourglass, Loader2, RefreshCw, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ActionButton } from "./confirm-button";
import { refreshWhenReachable } from "./poll-outcome";

/** Losango do PIX (marca simplificada) */
function PixIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M5 8h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function PixPayment({
  amount,
  description,
  pixCopyPaste,
  qrCodeSvg,
  expiresAt,
  serverNow,
  isMock,
  isManual = false,
  claimedAt = null,
  reference,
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
  /** PIX manual: o admin confere o extrato e libera */
  isManual?: boolean;
  claimedAt?: string | null;
  reference?: string;
  confirmAction: (prev: ActionState) => Promise<ActionState>;
  renewAction: () => Promise<unknown>;
  cancelAction: () => Promise<unknown>;
}) {
  const safeConfirm = useMemo(() => safeAction(confirmAction), [confirmAction]);
  const [state, confirm, pending] = useActionState(safeConfirm, null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  const expired = left <= 0;
  const claimed = Boolean(claimedAt) || (isManual && state?.ok === true);
  const validUntil = new Date(expiresAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");

  // aguardando o admin: confere a situação a cada 30s (a página redireciona quando pagar)
  useEffect(() => {
    if (!claimed) return;
    const t = window.setInterval(() => void refreshWhenReachable(() => router.refresh()), 30_000);
    return () => window.clearInterval(t);
  }, [claimed, router]);

  const [checking, startCheck] = useTransition();
  const checkNow = () =>
    startCheck(async () => {
      if (!(await refreshWhenReachable(() => router.refresh()))) toast.error("Sem conexão agora. Tente de novo em instantes.");
    });

  async function copy() {
    if (!(await copyText(pixCopyPaste))) {
      toast.error("Não deu para copiar automaticamente. Toque e segure o código para copiar.");
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px] lg:items-start">
      <section className="grid gap-5 rounded-[20px] bg-card shadow-float p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-2.5 py-1 text-[12px] font-semibold text-mint-deep">
              <PixIcon /> Pagamento via PIX
            </span>
            <p className="mt-3 text-[36px] font-extrabold leading-none tracking-[-0.02em] text-ink">{money(amount)}</p>
            <p className="mt-1.5 text-[13.5px] text-fg-2">{description}</p>
          </div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold tabular-nums",
              expired ? "bg-coral-soft text-coral" : "bg-amber-soft text-amber-deep",
            )}
          >
            <Timer className="size-3.5" />
            {expired ? "Código vencido" : isManual ? `Válido até ${validUntil}` : `Vence em ${mm}:${ss}`}
          </span>
        </div>

        <div className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-center">
          <div
            className={cn(
              "relative mx-auto w-full max-w-[240px] rounded-[20px] bg-card shadow-float p-3",
              expired && "opacity-30 blur-[2px]",
            )}
          >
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
          <ol className="grid gap-3 text-[13.5px] text-fg">
            {[
              "Abra o app do seu banco e escolha pagar com PIX.",
              "Escaneie o QR Code ou use o PIX copia e cola abaixo.",
              "Confirme o pagamento e volte aqui para tocar em “Já paguei”.",
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-coral-soft text-[11.5px] font-bold text-coral">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
        </div>

        <div className="grid gap-2">
          <span className="text-[13px] font-semibold text-ink">PIX copia e cola</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <code className="min-w-0 flex-1 break-all rounded-[10px] border border-dashed border-line-2 bg-sunken px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-fg">
              {pixCopyPaste}
            </code>
            <Button type="button" variant={copied ? "outline" : "primary"} size="lg" onClick={copy} disabled={expired}>
              {copied ? <Check className="size-4 text-mint" /> : <Copy className="size-4" />}
              {copied ? "Copiado!" : "Copiar código"}
            </Button>
          </div>
        </div>

        {isMock && (
          <p className="rounded-xl border border-amber/40 bg-amber-soft px-4 py-3 text-[12.5px] leading-relaxed text-amber-deep">
            Modo demonstração: nenhum valor é cobrado de verdade. O QR Code é ilustrativo e o botão “Já paguei” confirma o
            pagamento na hora.
          </p>
        )}

        {isManual && !claimed && (
          <p className="rounded-xl border border-line bg-sunken px-4 py-3 text-[12.5px] leading-relaxed text-fg-2">
            O PIX vai direto para a conta do Vitraa. Depois de pagar, toque em “Já paguei”: conferimos o extrato e
            liberamos — normalmente em poucas horas.{reference ? <> Identificador: <b className="font-mono text-fg">{reference}</b>.</> : null}
          </p>
        )}

        {claimed ? (
          <div role="status" className="flex gap-3 rounded-xl border border-mint/30 bg-mint-soft px-4 py-3.5 text-[13px] leading-relaxed text-mint-deep">
            <Hourglass className="mt-0.5 size-4 shrink-0" />
            <p>
              <b className="block text-[13.5px]">Aguardando confirmação do PIX</b>
              Recebemos seu aviso. Assim que o pagamento cair na conta do Vitraa, liberamos automaticamente e esta
              página muda sozinha. Se ainda não pagou, use o código acima.
            </p>
          </div>
        ) : (
          <FormMessage state={state} />
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <ActionButton
            action={cancelAction}
            confirm={
              claimed
                ? "Você avisou que já pagou. Se o PIX já saiu da sua conta, NÃO cancele — fale com o suporte. Cancelar mesmo assim?"
                : "Desistir deste pagamento? O pedido será cancelado."
            }
            variant="ghost"
            size="lg"
          >
            Cancelar pedido
          </ActionButton>
          {claimed ? (
            <Button type="button" variant="outline" size="lg" onClick={checkNow} disabled={checking}>
              <RefreshCw className={cn("size-4", checking && "animate-spin")} /> Atualizar situação
            </Button>
          ) : expired && !isMock ? (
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
          <button type="button" onClick={() => void runAction(renewAction)} className="text-center text-xs font-semibold text-coral hover:underline">
            Gerar um novo código
          </button>
        )}
      </section>

      <aside className="grid gap-3 rounded-[20px] bg-card shadow-float p-5 text-[13px] text-fg">
        <p className="flex gap-2.5">
          <ShieldCheck className="size-4 shrink-0 text-mint" /> Pagamento processado com segurança. O Vitraa nunca pede
          sua senha do banco.
        </p>
        <p className="flex gap-2.5">
          <Smartphone className="size-4 shrink-0 text-sky" /> O PIX cai na hora, inclusive fins de semana e feriados.
          {isManual ? " A liberação é conferida pela equipe do Vitraa." : ""}
        </p>
        <p className="text-xs text-fg-3">Dúvidas? Fale com o suporte do Vitraa pelo WhatsApp.</p>
      </aside>
    </div>
  );
}
