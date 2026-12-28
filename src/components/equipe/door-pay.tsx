"use client";

import { useId, useState, useTransition } from "react";
import { Banknote, CreditCard, QrCode } from "lucide-react";
import { changeDoorPaymentAction } from "@/app/motoboy/pay-actions";
import { PAY_HINT, changeBack, changeForProblem, type PayWay } from "@/lib/door-payment-text";
import { money, parseMoney } from "@/lib/format";
import { reportActionFailure } from "@/lib/safe-action";
import type { Delivery } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { Window, dark } from "@/components/painel/addons/window";
import { toast } from "@/components/ui/toast";

/* O cliente mudou a forma de pagamento na porta. Só troca a forma: o total não muda e nada é dado como pago */

const NAME: Record<PayWay, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const ICON = { PIX: QrCode, CARD: CreditCard, CASH: Banknote };

/** As formas para onde dá para mudar. Dinheiro fica mesmo quando já é a de agora: o troco pode ser outro (menos com o total em aberto) */
export const waysFor = (d: Pick<Delivery, "pays" | "payment" | "openPrice">): PayWay[] => (d.pays ?? []).filter((w) => w !== d.payment || (w === "CASH" && !d.openPrice));
export const canChangePay = (d: Pick<Delivery, "pays" | "payment" | "openPrice" | "status">) => d.status === "READY" && waysFor(d).length > 0;

/** Enquanto digita o troco. `text` null = o valor não serve, e o botão explica */
export function changePreview(typed: string, total: number): { cents: number | null; text: string | null } {
  const value = parseMoney(typed);
  const cents = value === 0 ? null : value;
  if (changeForProblem(cents, total)) return { cents, text: null };
  const back = changeBack(cents, total);
  return { cents, text: back ? `Devolva ${money(back)} ao cliente.` : "Sem troco." };
}

export function PayWindow({ d, start, onClose, onChanged }: { d: Delivery; /** já escolhida ao abrir */ start?: PayWay; onClose: () => void; onChanged: () => Promise<void> }) {
  const id = useId();
  const ways = waysFor(d);
  const [to, setTo] = useState<PayWay | null>(start ?? (ways.length === 1 ? ways[0] : null));
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, go] = useTransition();
  const cash = to === "CASH" && !d.openPrice;
  const change = changePreview(typed, d.total);

  const send = () => {
    if (busy || !to) return;
    const wrong = cash ? changeForProblem(change.cents, d.total) : null;
    if (wrong) return setError(wrong);
    setError(null);
    go(async () => {
      try {
        const r = await changeDoorPaymentAction({ orderId: d.id, to, changeFor: cash ? change.cents : null });
        if (!r.ok) return setError(r.message);
        toast.success(r.message);
      } catch (e) {
        return reportActionFailure(e);
      }
      await onChanged();
      onClose();
    });
  };

  const problem = error && (
    <p id={`${id}-erro`} role="alert" className="mt-2 text-[14px] font-medium leading-snug text-danger-deep">
      {error}
    </p>
  );
  return (
    <Window title="Como o cliente vai pagar?" note={d.openPrice ? "Combine o valor e o troco com a loja." : `O valor não muda: ${money(d.total)}.`} onClose={onClose} busy={busy}>
      <form
        noValidate
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="sr-only">Nova forma de pagamento</legend>
          {ways.map((w) => {
            const Icon = ICON[w];
            const on = to === w;
            return (
              <label key={w} className={cn("block cursor-pointer rounded-[18px] border-[1.5px] bg-card px-4 py-3 transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ink/20", on ? "border-ink" : "border-line-2")}>
                <span className="flex min-h-8 items-center gap-3">
                  <input
                    type="radio"
                    name={`${id}-forma`}
                    checked={on}
                    onChange={() => {
                      setTo(w);
                      setError(null);
                    }}
                    className="size-5 shrink-0 accent-ink"
                  />
                  <span className="min-w-0 flex-1 text-[16px] font-semibold text-ink">{w === d.payment ? "Dinheiro, com outro troco" : NAME[w]}</span>
                  <Icon className="size-5 shrink-0 text-fg-2" aria-hidden />
                </span>
                {on && w !== "CASH" && <span className="mt-1 block text-[14px] leading-snug text-fg-2">{PAY_HINT[w]}</span>}
              </label>
            );
          })}
        </fieldset>
        {cash && (
          <div className="rounded-[18px] bg-card p-4 shadow-float">
            <label htmlFor={`${id}-troco`} className="block text-[15px] font-semibold text-ink">
              Troco para quanto?
            </label>
            <p id={`${id}-dica`} className="text-[13.5px] leading-snug text-fg-2">
              Deixe em branco se o cliente não precisa de troco.
            </p>
            <div className="relative mt-2">
              <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] text-fg-2">
                R$
              </span>
              <input
                id={`${id}-troco`}
                inputMode="decimal"
                autoComplete="off"
                placeholder="100,00"
                value={typed}
                readOnly={busy}
                onChange={(e) => {
                  setTyped(e.target.value.replace(/[^\d,.]/g, "").slice(0, 10));
                  setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={`${id}-dica ${id}-volta ${id}-erro`}
                className={cn("h-12 w-full rounded-[16px] border-[1.5px] bg-card pl-12 pr-4 text-[17px] font-semibold tabular-nums text-ink outline-none placeholder:font-normal placeholder:text-fg-3", error ? "border-danger" : "border-line-2 focus:border-ink")}
              />
            </div>
            {problem}
            <p id={`${id}-volta`} aria-live="polite" className="mt-2 text-[15.5px] font-semibold text-ink empty:hidden">
              {!error && change.text}
            </p>
          </div>
        )}
        {!cash && problem}
        <button type="submit" disabled={busy || !to} className={cn(dark, "w-full")}>
          {busy ? "Salvando…" : to === null ? "Escolha a forma" : to === d.payment ? "Mudar o troco" : `Mudar para ${NAME[to]}`}
        </button>
      </form>
    </Window>
  );
}
