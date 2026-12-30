"use client";

import { answerLabel } from "@/lib/service-questions";
import { useId, useState } from "react";
import { deliveryFeeLabel, type StoreKind } from "@/lib/verticals";
import { BadgePercent, Gift, Pencil, Trash2 } from "lucide-react";
import { saleText } from "@/lib/sale-hours";
import { type CartLine, type CartTotals, type FulfillmentMode } from "@/lib/cart";
import { MONTHLY_ONCE } from "@/lib/monthly";
import { deliveryTimeText } from "@/lib/delivery-text";
import { money } from "@/lib/format";
import { amountText, isMeasurePart, maxAmount } from "@/lib/measure";
import { aboutText, estimateText, showsSubtotal } from "@/lib/price-type";
import { cn } from "@/lib/utils";
import { choicesText, roomFor } from "@/lib/variant-bag";
import { choiceNote, missingChoice, noteRoom, splitChoiceNote, type ChoiceAsk } from "@/lib/choice-ask";
import { ChoiceField } from "@/components/site/store/choice-field";
import { ItemArt } from "@/components/site/item-art";
import { usesNewSheet } from "@/components/site/store/by-amount";
import { chosenRows, unitSteps } from "@/components/site/store/unit-path";
import { glue } from "@/components/site/store/deal-view";
import { monthSaid } from "@/components/site/store/month-text";
import { QtyStepper } from "@/components/site/store/product-bits";
import type { MenuProduct, StoreBasics } from "@/components/site/store/types";

/* Blocos compartilhados entre a sacola (sheet) e o painel lateral */

export const deliveryTime = (s: Pick<StoreBasics, "deliveryTimeMin" | "deliveryTimeMax">) => deliveryTimeText(s.deliveryTimeMin, s.deliveryTimeMax);

export function deliveryFeeText(fee: number | null, kind?: StoreKind) {
  if (fee == null) return "Taxa a combinar";
  if (fee === 0) return kind === "service" ? "Sem taxa de deslocamento" : "Entrega grátis";
  return money(fee);
}

export { feeRangeText } from "@/lib/delivery-text";

export function TotalsList({
  totals,
  mode,
  kind,
  feeHint = null,
  weigh = null,
  className,
  compact = false,
}: {
  totals: CartTotals;
  mode: FulfillmentMode | null;
  /** falta o bairro: a faixa da taxa no lugar de "a combinar" */
  feeHint?: string | null;
  /** tem item que a loja ainda pesa ou mede: o que falta ("pesar") */
  weigh?: string | null;
  /** serviço: "Taxa de deslocamento" no lugar de "Taxa de entrega" */
  kind?: StoreKind;
  className?: string;
  compact?: boolean;
}) {
  const row = "flex items-center justify-between gap-3";
  const c = totals.coupon;
  return (
    <div className={className}>
      <dl className={cn("grid gap-1.5", compact ? "text-[13px]" : "text-[13px] sm:text-[13.5px]")}>
        {showsSubtotal(totals.subtotal, totals.estimate) && (
          <div className={row}>
            <dt className="text-fg-2">Subtotal</dt>
            <dd className="tabular-nums text-ink">{totals.estimate === "ABOUT" ? aboutText(totals.subtotal) : money(totals.subtotal)}</dd>
          </div>
        )}
        {c?.valid && totals.discount > 0 && (
          <div className={row}>
            <dt className="text-fg-2">
              Desconto <span className="text-[12px] font-medium text-mint">{c.code}</span>
            </dt>
            <dd className="tabular-nums text-mint">−{money(totals.discount)}</dd>
          </div>
        )}
        {totals.deal && !totals.deal.delivery && (
          <div className={row}>
            <dt className="line-clamp-2 min-w-0 text-fg-2 [overflow-wrap:anywhere]">Promoção: {totals.deal.title}</dt>
            <dd className="shrink-0 tabular-nums text-mint">−{money(totals.deal.discount)}</dd>
          </div>
        )}
        {totals.loyaltyDiscount > 0 && (
          <div className={row}>
            <dt className="inline-flex items-center gap-1.5 text-fg-2">
              <Gift className="size-3.5 text-mint" /> Prêmio fidelidade
            </dt>
            <dd className="tabular-nums text-mint">−{money(totals.loyaltyDiscount)}</dd>
          </div>
        )}
        {mode === "DELIVERY" && (
          <div className={row}>
            <dt className="min-w-0 text-fg-2">
              {deliveryFeeLabel(kind ?? "retail")}
              {totals.deal?.delivery && <span className="line-clamp-2 text-[12px] font-medium text-mint [overflow-wrap:anywhere]">Promoção: {totals.deal.title}</span>}
            </dt>
            <dd className="tabular-nums text-ink">
              {totals.deliveryFee == null ? (
                <span className="text-fg-3">{feeHint ?? "a combinar"}</span>
              ) : totals.deliveryCharged === 0 ? (
                <span className="inline-flex items-baseline gap-1.5">
                  {totals.deliveryDiscount > 0 && <s className="text-[12px] text-fg-3">{money(totals.deliveryFee)}</s>}
                  <span className="font-semibold text-mint">Grátis</span>
                </span>
              ) : (
                money(totals.deliveryCharged)
              )}
            </dd>
          </div>
        )}
        {c?.valid && c.gift && (
          <div className={row}>
            <dt className="inline-flex items-center gap-1.5 text-fg-2">
              <Gift className="size-3.5 text-mint" /> Brinde
            </dt>
            <dd className="truncate text-right font-medium text-mint">{c.gift}</dd>
          </div>
        )}
        <div className={cn(row, "mt-1.5 border-t border-line pt-2.5 first:mt-0 first:border-t-0 first:pt-0")}>
          <dt className="font-semibold text-ink">Total</dt>
          <dd className={cn("font-bold tabular-nums text-ink", compact ? "text-[17px]" : "text-[16px] sm:text-[19px]")}>
            {estimateText(totals.total, totals.estimate)}
            {mode === "DELIVERY" && totals.deliveryFee == null && (
              <span className="ml-1 text-[11.5px] font-medium text-fg-2">{kind === "service" ? "+ deslocamento" : "+ entrega"}</span>
            )}
          </dd>
        </div>
      </dl>
      {totals.estimate && (
        <p className="mt-2.5 text-right text-[12px] sm:text-[12.5px] leading-snug text-fg-2">
          {weigh && totals.estimate === "ABOUT" ? `O total certo sai quando a loja ${weigh}. Ela confirma com você antes de cobrar.` : "O valor final a loja confirma com você."}
        </p>
      )}
    </div>
  );
}

/** Linha da sacola: miniatura, nome, observação editável, quantidade e total */
/** quanto essa linha pode ter: o estoque menos o que outras linhas do mesmo produto já usam */
export function lineMaxQty(lines: CartLine[], line: CartLine, product?: MenuProduct) {
  const stock = product?.stock;
  if (stock == null) return 99;
  const room = roomFor(product!, line.options ?? [], lines, line.key);
  if (room != null) return Math.max(1, Math.min(99, room));
  const others = lines.reduce((s, l) => (l.productId === line.productId && l.key !== line.key ? s + l.qty : s), 0);
  return Math.max(1, Math.min(99, stock - others));
}

export function CartLineRow({
  line,
  product,
  maxQty = 99,
  onQty,
  onAmount,
  onEdit,
  onNote,
  onAnswer,
  compact = false,
  notePlaceholder = "Ex.: sem cebola",
  single = false,
  mark,
}: {
  line: CartLine;
  product?: MenuProduct;
  /** limite do seletor (estoque da loja) */
  maxQty?: number;
  /** mantido por compatibilidade (a miniatura agora é neutra) */
  color?: string;
  onQty: (qty: number) => void;
  /** item por medida: − e + mudam o peso (abaixo do mínimo, sai) */
  onAmount?: (amount: number) => void;
  /** por quantidade, por medida ou com sabor: abre a ficha com as escolhas atuais (a observação muda lá) */
  onEdit?: () => void;
  onNote?: (note: string) => void;
  /** serviço: falta responder as perguntas da loja (tira o item e abre a ficha de novo) */
  onAnswer?: () => void;
  compact?: boolean;
  /** exemplo do campo de observação (muda com o tipo de loja) */
  notePlaceholder?: string;
  /** serviço: um por pedido, então só "Remover" no lugar da quantidade */
  single?: boolean;
  /** promoção "compre e leve" neste item: "Sai por R$ 2,99" (giftMarks) */
  mark?: string;
}) {
  const [editing, setEditing] = useState(false);
  // o que o cliente escolheu (sabor, cor…) fica à parte: editar a observação não apaga a escolha
  const said = splitChoiceNote(line.note);
  const [draft, setDraft] = useState(said.rest);
  const room = noteRoom(said.choices);
  const measure = line.measure ? (product?.measure ?? null) : null;
  // roupa também: é por ali que se troca o tamanho
  const editsAll = Boolean(onEdit && product && (usesNewSheet(product) || unitSteps(product.options).length || product.options.some((g) => g.axis)));
  // o peso já está entre o − e o +
  const chosen = measure ? line.chosen.filter((c) => !isMeasurePart(c.id)) : monthSaid(line.monthly, line.chosen);
  // escolhendo de novo, a unidade vazia não é decisão do cliente
  const rows = chosenRows(chosen, line.needsOptions ? [] : product?.options);
  const undecided = missingChoice(product?.asks, line.note);
  return (
    <li className={cn("flex gap-3", compact ? "py-2.5" : "py-3 sm:py-3.5")}>
      {!compact && product && (
        <ItemArt name={line.name} imageUrl={product.imageUrl} emoji={product.emoji} className="size-12 sm:size-14" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className={cn("font-medium leading-snug text-ink", compact ? "text-[14px]" : "text-[14px] sm:text-[15px]")}>{line.name}</p>
          <span className={cn("shrink-0 font-semibold tabular-nums text-ink", compact ? "text-[13.5px]" : "text-[13px] sm:text-[14px]")}>
            {line.priceType === "QUOTE"
              ? line.lineTotal > 0
                ? `${money(line.lineTotal)} + orçamento`
                : "Sob orçamento"
              : line.priceType === "FROM"
                ? `a partir de ${money(line.lineTotal)}`
                : line.priceType === "ABOUT"
                  ? aboutText(line.lineTotal)
                : money(line.lineTotal)}
          </span>
        </div>
        {rows ? (
          // uma linha por unidade, cada uma com o seu corte: a última nunca some
          <div className="mt-0.5 grid gap-0.5 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">
            {rows.before && <p className="line-clamp-3">{rows.before}</p>}
            {rows.units.map((u) => (
              <p key={u.name} className="line-clamp-3 [overflow-wrap:anywhere]">
                <b className="font-semibold text-ink">{u.name}:</b> {u.text}
              </p>
            ))}
            {rows.after && <p className="line-clamp-3">{rows.after}</p>}
          </div>
        ) : (
          chosen.length > 0 && <p className="mt-0.5 line-clamp-3 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">{choicesText(product?.options, chosen)}</p>
        )}
        {line.monthly && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{MONTHLY_ONCE}</p>}
        {line.windows && (
          <p className={cn("mt-1 text-[12px] sm:text-[12.5px] leading-snug", product?.offHours ? "font-medium text-coral" : "text-fg-2")}>
            Só {saleText(line.windows)}
          </p>
        )}
        {(line.answered?.length ?? 0) > 0 && (
          <ul className="mt-0.5 grid gap-0.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
            {line.answered!.map((a) => (
              <li key={a.q} className="line-clamp-2">
                {answerLabel(a.q)} <span className="text-ink">{a.a}</span>
              </li>
            ))}
          </ul>
        )}
        {line.needsOptions && (
          <p data-choice className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[12px] bg-coral-soft px-3 py-2 text-[12.5px] sm:text-[13px] leading-snug text-coral">
            <span>{line.needsOptions}. Falta escolher.</span>
            {onEdit && (
              <button type="button" onClick={onEdit} aria-label={`Escolher de novo em ${line.name}`} className="hit relative font-semibold underline underline-offset-2">
                Escolher de novo
              </button>
            )}
          </p>
        )}
        {line.needsAnswers && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[12px] bg-coral-soft px-3 py-2 text-[12.5px] sm:text-[13px] leading-snug text-coral">
            <span>A loja precisa de uma informação para este serviço.</span>
            {onAnswer && (
              <button type="button" onClick={onAnswer} className="hit relative font-semibold underline underline-offset-2">
                Responder
              </button>
            )}
          </p>
        )}
        {line.needsAmount && (
          <div data-amount className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[12px] bg-coral-soft px-3 py-2 text-[12.5px] sm:text-[13px] leading-snug text-coral">
            <span className="min-w-0">Este item mudou, confira a quantidade.</span>
            <button
              type="button"
              // o que está no − e + passa a ser a escolha do cliente
              onClick={() => (line.measure ? onAmount?.(line.measure.amount) : onQty(line.qty))}
              aria-label={`A quantidade de ${line.name} está certa`}
              className="hit relative shrink-0 font-semibold underline underline-offset-2"
            >
              Está certa
            </button>
          </div>
        )}
        {said.choices.map((c) => (
          <p key={c.key} className="mt-0.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
            {c.key}: <b className="font-semibold text-ink">{c.value}</b>
          </p>
        ))}
        {undecided &&
          (onNote ? (
            <MissingChoice
              key={undecided.key}
              ask={undecided}
              asks={product?.asks.length ?? 1}
              onSave={(value) => onNote(choiceNote([...said.choices, { key: undecided.key, value }], said.rest))}
            />
          ) : (
            <p className="mt-1.5 rounded-[12px] bg-coral-soft px-3 py-2 text-[12.5px] sm:text-[13px] leading-snug text-coral">Falta escolher: {undecided.label}</p>
          ))}
        {line.unitPrice < line.listPrice && !line.measure && !compact && (
          <p className="text-[12px] sm:text-[12.5px] text-fg-2 tabular-nums">
            {line.qty} × <span className="text-mint">{money(line.unitPrice)}</span>
          </p>
        )}
        {mark && (
          <p className="mt-1 flex w-fit items-center gap-1 rounded-[6px] bg-mint-soft px-1.5 py-[3px] text-[12px] font-semibold leading-[1.2] text-mint-deep sm:text-[12.5px]">
            <BadgePercent className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
            {glue(mark)}
          </p>
        )}
        {editing && onNote ? (
          <form
            data-note
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onNote(choiceNote(said.choices, draft));
              setEditing(false);
            }}
          >
            <input
              autoFocus
              value={draft}
              maxLength={room}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={notePlaceholder}
              aria-label={`Observação de ${line.name}`}
              className="h-9 min-w-0 flex-1 rounded-[18px] bg-card shadow-float px-3 text-[13.5px] outline-none focus:ring-[1.5px] focus:ring-ink"
            />
            <button type="submit" className="h-9 shrink-0 rounded-full bg-coral px-3.5 text-[12.5px] sm:text-[13px] font-semibold text-white">
              Salvar
            </button>
          </form>
        ) : said.rest ? (
          <p className="mt-0.5 line-clamp-2 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">“{said.rest}”</p>
        ) : null}
        <div className={cn("flex items-center justify-between gap-2", compact ? "mt-1.5" : "mt-2")}>
          {measure && line.measure && onAmount ? (
            <QtyStepper
              value={line.measure.amount}
              min={measure.min}
              max={maxAmount(measure)}
              step={measure.step}
              text={amountText(measure.unit, line.measure.amount)}
              onChange={onAmount}
              size="sm"
              removable
              label={`Quantidade de ${line.name}`}
            />
          ) : (single || line.monthly) && line.qty === 1 ? (
            <button
              type="button"
              onClick={() => onQty(0)}
              aria-label={`Remover ${line.name}`}
              className="hit relative -ml-2 inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] sm:text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink"
            >
              <Trash2 className="size-3.5" />
              Remover
            </button>
          ) : (
            <QtyStepper
              value={line.qty}
              max={Math.max(maxQty, Math.min(line.qty, 99))}
              onChange={(q) => onQty(q > line.qty ? Math.min(q, maxQty) : q)}
              size="sm"
              removable
              label={`Quantidade de ${line.name}`}
            />
          )}
          {editsAll ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Editar ${line.name}`}
              className="hit relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] sm:text-[13px] font-medium text-coral transition-colors hover:bg-coral-soft"
            >
              <Pencil className="size-3.5" />
              Editar
            </button>
          ) : onNote && !editing ? (
            <button
              type="button"
              onClick={() => {
                setDraft(said.rest);
                setEditing(true);
              }}
              className="hit relative inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] sm:text-[13px] font-medium text-coral transition-colors hover:bg-coral-soft"
            >
              <Pencil className="size-3.5" />
              {said.rest ? "Editar obs." : "Observação"}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** Item que entrou sem o sabor (sacola antiga, "pedir de novo"): escolhe aqui mesmo, sem perder a quantidade */
function MissingChoice({ ask, asks, onSave }: { ask: ChoiceAsk; asks: number; onSave: (value: string) => void }) {
  const [value, setValue] = useState("");
  const id = useId();
  return (
    <div data-choice className="mt-2 rounded-[16px] bg-coral-soft p-3">
      <p id={id} className="mb-2 text-[12.5px] sm:text-[13.5px] font-semibold text-ink">
        {ask.label} <span className="font-medium text-coral">Falta escolher</span>
      </p>
      <ChoiceField ask={ask} asks={asks} labelledBy={id} onChange={setValue} />
      <button
        type="button"
        disabled={!value}
        onClick={() => onSave(value)}
        className="hit relative mt-2.5 h-9 sm:h-10 rounded-full bg-ink px-5 text-[13px] sm:text-[13.5px] font-semibold text-on-ink transition-opacity disabled:opacity-40"
      >
        Confirmar
      </button>
    </div>
  );
}
