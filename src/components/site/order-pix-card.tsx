"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, Copy, QrCode, Undo2 } from "lucide-react";
import { claimMyPix } from "@/app/(site)/pedido/[id]/actions";
import type { OrderPixView } from "@/lib/order-pix";
import { money } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";

/**
 * Pix da loja dentro do pedido: o cliente paga direto para a chave da loja.
 * O QR é gerado aqui no aparelho; do servidor vem só o copia-e-cola.
 */
export function OrderPixCard({ pix, orderId, token, onClaimed, onRefused }: { pix: OrderPixView; orderId: string; token: string | null; onClaimed: () => void; /** o aviso não valeu (o valor mudou, a loja já confirmou…): a tela busca o pedido de novo */ onRefused: () => void }) {
  const [pending, start] = useTransition();
  const [qr, setQr] = useState<{ payload: string; url: string } | null>(null);
  const payload = pix.state === "PAY" || pix.state === "CLAIMED" ? pix.payload : null;

  useEffect(() => {
    if (!payload) return;
    let alive = true;
    import("qrcode")
      .then((m) => m.toDataURL(payload, { margin: 1, width: 360, errorCorrectionLevel: "M", color: { dark: "#0B0B0B", light: "#FFFFFF" } }))
      .then((url) => alive && setQr({ payload, url }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [payload]);

  if (pix.state === "WAITING")
    return (
      <section className="flex items-start gap-3 rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float">
        <span className="grid size-9 sm:size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
          <QrCode className="size-[18px] sm:size-5" />
        </span>
        <div>
          <p className="text-[14px] sm:text-[15px] font-semibold text-ink">Pix pelo app</p>
          <p className="mt-0.5 text-[12.5px] sm:text-[13.5px] text-fg-2">{pix.weighing ? "O código Pix aparece aqui quando o pedido ficar pronto e a loja fechar o valor certo." : "O código Pix aparece aqui quando a loja aceitar o pedido."}</p>
        </div>
      </section>
    );

  if (pix.state === "PAID")
    return (
      <section className="flex items-center gap-3 rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float" aria-live="polite">
        <span className="grid size-9 sm:size-10 shrink-0 place-items-center rounded-full bg-mint text-white">
          <Check className="size-[18px] sm:size-5" strokeWidth={2.6} />
        </span>
        <p className="text-[14px] sm:text-[15px] font-semibold text-ink">Pagamento confirmado pela loja</p>
      </section>
    );

  if (pix.state === "CANCELLED")
    return (
      <section className="flex items-start gap-3 rounded-[20px] sm:rounded-[22px] bg-amber-soft p-3.5 sm:p-5" role="status">
        <Undo2 className="mt-0.5 size-[18px] sm:size-5 shrink-0 text-amber-deep" />
        <p className="text-[12.5px] sm:text-[13.5px] leading-snug text-fg">Se você já pagou o Pix, a loja devolve o valor.</p>
      </section>
    );

  const copy = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      toast.success("Código Pix copiado. Cole no app do seu banco.");
    } catch {
      toast.error("Não deu para copiar. Toque e segure o código para copiar.");
    }
  };

  return (
    <section className="rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] sm:text-[17px] font-semibold tracking-[-0.01em] text-ink">Pague com Pix</p>
          <p className="mt-0.5 text-[12.5px] sm:text-[13.5px] text-fg-2">Direto para {pix.storeName}, sem taxa.</p>
        </div>
        <p className="text-right text-[16px] sm:text-[19px] font-semibold tabular-nums text-ink">{pix.amount !== null ? money(pix.amount) : ""}</p>
      </div>
      {pix.amount === null && (
        <p className="mt-3 rounded-[14px] bg-sunken p-3 text-[12.5px] sm:text-[13px] text-fg-2">Digite o valor combinado com a loja.</p>
      )}
      <div className="mt-4 grid items-center gap-4 sm:grid-cols-[160px_1fr]">
        <div className="mx-auto grid size-[160px] place-items-center rounded-[14px] border border-line bg-white p-2">
          {qr?.payload === payload ? (
            // eslint-disable-next-line @next/next/no-img-element -- QR gerado no aparelho (data URL)
            <img src={qr.url} alt="QR Code do Pix" className="size-full" />
          ) : (
            <QrCode className="size-9 sm:size-10 text-fg-3" aria-hidden />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-[12px] sm:text-[12.5px] font-medium text-fg-2">Pix copia e cola</p>
          {/* o respiro fica na caixa: dentro do texto cortado, ele mostraria parte da linha seguinte */}
          <div className="mt-1 rounded-[12px] bg-sunken p-2.5">
            <p className="line-clamp-2 break-all font-mono text-[11.5px] leading-snug text-fg select-all">{payload}</p>
          </div>
          <button
            type="button"
            onClick={copy}
            className="press mt-2.5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink hover:bg-ink/90"
          >
            <Copy className="size-4" /> Copiar código
          </button>
        </div>
      </div>
      {pix.state === "CLAIMED" ? (
        <p className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-[12.5px] sm:text-[13.5px] text-fg-2">
          <Check className="mt-0.5 size-4 shrink-0 text-mint" /> Você avisou que pagou. A loja confere e confirma.
        </p>
      ) : (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[12px] sm:text-[12.5px] leading-snug text-fg-2">Pagou? Avise a loja para ela conferir.</p>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await runAction(() => claimMyPix(orderId, token, pix.amount));
                if (r?.ok) onClaimed();
                else if (r) onRefused();
              })
            }
            className="hit relative press inline-flex h-9 sm:h-10 shrink-0 items-center gap-2 rounded-full bg-sunken px-4 text-[13px] sm:text-[13.5px] font-semibold text-ink hover:bg-raised disabled:opacity-60"
          >
            Já paguei
          </button>
        </div>
      )}
    </section>
  );
}
