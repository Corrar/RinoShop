"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { WhatsAppIcon } from "@/components/site/icons";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { orderNumber } from "@/lib/constants";
import { discountLabel } from "@/lib/cart";
import { money } from "@/lib/format";
import { UNIT, amountInput, amountText, parseAmount } from "@/lib/measure";
import { FIELD_UNIT, byWeight, choicesOf, farFromAsked, totalLabel, weighItems, weighLines, weighPrice, weighTotals, weighTypo, type WeighLine, type Weights } from "@/lib/weigh-view";
import type { BoardOrder } from "@/lib/orders";
import { orderSlotText } from "@/lib/preferred-slot";
import { estimateText, priceEstimate } from "@/lib/price-type";
import { slotLead } from "@/lib/scheduled-order";
import { cn, whatsappLink } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";
import { reveal } from "./order-dialog";

/** ok: gravado (a janela fecha). ask: passou muito do pedido, pedir o segundo toque. message: o que mostrar aqui mesmo */
export type WeighResult = { ok: true } | { ok: false; ask?: true; message?: string };

/** dois toques seguidos no mesmo lugar não valem como "já combinei" */
const DOUBLE_TAP_MS = 700;

/**
 * "Quanto pesou?": a loja confirma o peso ao marcar o pedido como pronto (ou corrige depois). O campo já vem com
 * o que o cliente pediu, e a conta de cada parte refaz ao digitar. Quem grava, cobra e avisa é o servidor.
 */
export function OrderWeighDialog({
  o,
  onClose,
  onConfirm,
}: {
  o: BoardOrder;
  onClose: () => void;
  onConfirm: (weights: { index: number; amount: number }[], confirmed: boolean) => Promise<WeighResult>;
}) {
  const list = weighItems(o.items);
  const [typed, setTyped] = useState<Record<number, string>>(() => Object.fromEntries(list.map((x) => [x.index, amountInput(x.measure.unit, x.measure.amount)])));
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** pesos em que o aviso de "passou muito" já apareceu (mudou o número, pergunta de novo) */
  const [warned, setWarned] = useState<{ key: string; at: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose, busy);
  useBackToClose(true, onClose, { busy });

  const weights: Weights = Object.fromEntries(list.map((x) => [x.index, parseAmount(x.measure.unit, typed[x.index] ?? "")]));
  const totals = weighTotals(o, weights);
  const key = JSON.stringify(weights);
  const asking = warned?.key === key;
  const far = farFromAsked(o.items, weights);
  const fee = o.deliveryCharged ?? 0;
  const cut = totals.items !== null && totals.total !== null ? totals.items + fee - totals.total : 0;
  const finalLabel = totalLabel(o);
  // só este item, sem entrega nem desconto: o valor dele já é o total
  const alone = o.items.length === 1 && fee === 0 && o.discount === 0;
  const estimate = priceEstimate(o.items.map((i) => (i.priceType === "ABOUT" ? null : i.priceType)));
  const slot = orderSlotText(o);

  async function confirm() {
    const bad = list.find((x) => weights[x.index] == null);
    if (bad) {
      setChecked(true);
      box.current?.querySelector<HTMLInputElement>(`#peso-${bad.index}`)?.focus();
      return;
    }
    setError(null);
    if (far && !asking) return setWarned({ key, at: Date.now() });
    if (asking && Date.now() - warned.at < DOUBLE_TAP_MS) return;
    setBusy(true);
    try {
      const res = await onConfirm(list.map((x) => ({ index: x.index, amount: weights[x.index]! })), asking);
      if (res.ok) return onClose();
      if (res.ask) setWarned({ key, at: Date.now() });
      else if (res.message) setError(res.message);
    } finally {
      setBusy(false);
    }
  }

  const wa = whatsappLink(
    o.customerPhone,
    `Olá, ${o.customerName.split(" ")[0]}! Sobre o seu pedido ${orderNumber(o.number)}: ${far?.lines.join("; ") ?? "confira a quantidade"}.${totals.total !== null ? ` O total fica ${money(totals.total)}.` : ""} Posso fechar assim?`,
  );

  // portal: como o diálogo do pedido, para ficar por cima da barra de abas (e do próprio diálogo)
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={() => !busy && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pesar-titulo"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl outline-none sm:h-auto sm:max-h-[92dvh] sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-4 pb-3 pt-5">
          <button type="button" onClick={onClose} disabled={busy} aria-label="Voltar" className="hit relative grid size-9 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float">
            <ArrowLeft className="size-[18px]" />
          </button>
          <div className="min-w-0 pt-0.5">
            <h2 id="pesar-titulo" className="text-[21px] font-bold leading-tight tracking-[-0.02em] text-ink">
              Pedido {orderNumber(o.number)}
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-fg-2">{slot ? `${slotLead(o)} ${slot}` : o.customerName}</p>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto px-4 pb-5">
          {list.map(({ index, item }) => (
            <WeighCard
              key={index}
              index={index}
              item={item}
              typed={typed[index] ?? ""}
              amount={weights[index]}
              bad={checked && weights[index] == null}
              disabled={busy}
              total={alone ? finalLabel : "Valor do item"}
              seen={alone ? totals.seen : null}
              onType={(v) => {
                setTyped((t) => ({ ...t, [index]: v }));
                setError(null);
              }}
            />
          ))}

          {!alone && (
            <section className="rounded-[24px] bg-card p-4 shadow-float">
              <dl className="grid gap-2 text-[14px] text-fg-2">
                {totals.others > 0 && <Row label="Outros itens" value={money(totals.others)} />}
                {cut > 0 && <Row label={discountLabel(o)} value={`-${money(cut)}`} />}
                {fee > 0 && <Row label="Entrega" value={money(fee)} />}
                <Total label={totals.items !== null && totals.total === null ? "Total antes do desconto" : finalLabel} value={totals.items === null ? null : estimateText(totals.total ?? totals.items + fee, estimate)} line={totals.others > 0 || cut > 0 || fee > 0} />
              </dl>
              {totals.items !== null && totals.total === null && <p className="mt-2 text-[12.5px] leading-snug text-fg-2">O desconto{o.couponCode ? ` do cupom ${o.couponCode}` : ""} é refeito com o peso novo ao confirmar.</p>}
              {totals.seen !== null && <Seen cents={totals.seen} className="mt-2" />}
            </section>
          )}

          {o.payment === "CASH" && o.changeFor != null && totals.total !== null && totals.total > o.changeFor && (
            <p className="rounded-[16px] bg-amber-soft p-3 text-[13px] leading-snug text-fg">
              O cliente pediu troco para {money(o.changeFor)}, menos que o total novo. Combine o troco de novo com ele.
            </p>
          )}

          {asking ? (
            <div ref={reveal} tabIndex={-1} role="alert" className="rounded-[20px] bg-amber-soft p-4 text-[13.5px] leading-snug text-fg outline-none">
              <p className="text-[15px] font-semibold text-ink">{far?.title ?? "Confira a quantidade"}</p>
              {far?.lines.map((t) => (
                <p key={t} className="mt-1 break-words">{t}.</p>
              ))}
              <p className="mt-1">Combine com o cliente antes de confirmar. Se digitou errado, é só corrigir o número.</p>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-card px-4 text-[14px] font-semibold text-ink">
                  <WhatsAppIcon className="size-4 text-[#25D366]" /> Chamar o cliente
                </a>
              )}
            </div>
          ) : (
            <p className="px-1 text-[12.5px] leading-snug text-fg-2">
              Se {byWeight(o.items) ? "o peso" : "a medida"} ficar longe do que o cliente pediu, o app avisa você para combinar com ele antes.
            </p>
          )}
        </div>

        <footer className="grid gap-2 bg-card px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-pop">
          {error && (
            <p role="alert" className="text-center text-[13px] font-medium leading-snug text-coral">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="inline-flex h-12 w-full items-center justify-center rounded-full bg-coral px-5 text-[15px] font-semibold text-white transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
          >
            {busy ? "Confirmando…" : asking ? "Já combinei, confirmar" : o.reach ? "Confirmar e avisar o cliente" : "Confirmar"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/** Um item: o que foi pedido, o campo e a conta de cada parte */
export function WeighCard({
  index,
  item,
  typed,
  amount,
  bad,
  disabled,
  total,
  seen,
  onType,
}: {
  index: number;
  item: WeighLine;
  typed: string;
  amount: number | null;
  /** tentou confirmar com um número que não dá para ler */
  bad?: boolean;
  disabled?: boolean;
  /** "Total final" ou, com mais coisas no pedido, "Valor do item" */
  total: string;
  seen: number | null;
  onType: (v: string) => void;
}) {
  const m = item.measure!;
  const u = UNIT[m.unit];
  const choices = choicesOf(item.options);
  const asked = amountText(m.unit, m.asked);
  const lines = weighLines(item, amount ?? m.asked);
  return (
    <>
      <section className="flex items-center gap-3 rounded-[24px] bg-card p-4 shadow-float">
        <ItemArt name={item.name} emoji={productEmoji({ name: item.name })} rounded="rounded-[16px]" className="size-16" />
        <div className="min-w-0">
          <h3 className="break-words text-[15px] font-semibold text-ink">{choices.length ? `${item.name} · ${asked}` : item.name}</h3>
          <p className="break-words text-[13px] leading-snug text-fg-2">{choices.length ? choices.map((c) => c.name).join(", ") : `O cliente pediu ${asked} · ${money(m.rate)} ${u.price}`}</p>
        </div>
      </section>
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float">
        <label htmlFor={`peso-${index}`} className="text-[14px] font-semibold text-ink">
          {u.real}
        </label>
        {/* tocar em qualquer lugar da caixa abre o campo */}
        <label
          className={cn(
            "flex h-16 cursor-text items-baseline justify-center gap-2 rounded-[18px] border-[1.5px] pt-[13px] text-[28px] font-bold leading-[36px] tabular-nums text-ink focus-within:ring-4 focus-within:ring-ink/[.06]",
            bad ? "border-danger" : "border-ink",
          )}
        >
          <input
            id={`peso-${index}`}
            value={typed}
            disabled={disabled}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `peso-${index}-erro` : undefined}
            onFocus={(e) => e.currentTarget.select()}
            // o "ok" do teclado só fecha o teclado: quem avisa o cliente é o botão
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            onChange={(e) => onType(e.target.value.replace(/[^\d.,]/g, "").slice(0, 9))}
            style={{ width: `${Math.max(2, typed.length + 0.5)}ch` }}
            className="min-w-0 bg-transparent text-right outline-none"
          />
          <span className="text-[17px] font-semibold text-fg-2">{FIELD_UNIT[m.unit]}</span>
        </label>
        {bad && (
          <p id={`peso-${index}-erro`} role="alert" className="text-center text-[13px] font-medium text-danger">
            {weighTypo(m.unit)}
          </p>
        )}
        <dl className="grid gap-2 border-t border-line pt-3 text-[14px] text-fg-2">
          {choices.length ? (
            <>
              {lines.map((l, i) => (
                <Row key={i} label={l.label} value={amount == null ? "—" : money(l.value)} />
              ))}
              <Total label={total} value={amount == null ? null : money(weighPrice(item, amount))} line />
            </>
          ) : (
            <>
              <Row label={`Valor aproximado (${asked})`} value={money(weighPrice(item, m.asked))} />
              <Total label={total} value={amount == null ? null : money(weighPrice(item, amount))} />
            </>
          )}
        </dl>
        {choices.length > 0 && seen !== null && <Seen cents={seen} className="-mt-1" />}
      </section>
    </>
  );
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="min-w-0 break-words">{label}</dt>
    <dd className="shrink-0 tabular-nums">{value}</dd>
  </div>
);
const Total = ({ label, value, line = false }: { label: string; value: string | null; line?: boolean }) => (
  <div className={cn("flex justify-between gap-3 text-[17px] font-semibold text-ink", line && "border-t border-line pt-2")}>
    <dt>{label}</dt>
    <dd className="text-right tabular-nums" aria-live="polite">
      {value ?? "—"}
    </dd>
  </div>
);
const Seen = ({ cents, className }: { cents: number; className?: string }) => <p className={cn("text-[12.5px] text-fg-2", className)}>O cliente viu cerca de {money(cents)} ao pedir.</p>;
