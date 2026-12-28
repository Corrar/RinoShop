"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { GlassTabs } from "@/components/ui/glass";
import { Input } from "@/components/ui/field";
import { DEAL_QTY_MAX, type DealType } from "@/lib/deal";
import { cn } from "@/lib/utils";
import { freeDeliveryName, type StoreKind } from "@/lib/verticals";
import { leaveMore, pickType, type DealValues } from "./deal-values";
import { MoneyInput } from "./fields";
import { Stepper } from "./lessons/stepper";

export const chip = (on: boolean) =>
  cn("h-11 rounded-full border-[1.5px] text-[14px] font-semibold transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink");

export const Wrong = ({ text }: { text?: string[] }) => (text?.length ? <p className="text-[13px] leading-snug text-danger">{text[0]}</p> : null);
export const Alert = ({ children }: { children: string }) => (
  <p role="status" className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">
    {children}
  </p>
);

/** Rótulo à esquerda, controle à direita */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-3">
    <span className="text-[15px] font-medium leading-tight text-ink">{label}</span>
    {children}
  </div>
);

const TYPES: [DealType, string][] = [
  ["FIXED", "R$ OFF"],
  ["PERCENT", "% OFF"],
  ["PAY", "Leve e pague"],
  ["PRICE", "Preço especial"],
  ["DELIVERY", "Entrega grátis"],
];
const many = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;

/** O tipo, com o nome do dia a dia, e só os campos dele */
export function DealDiscount({ v, set, err, kind, question, askQty }: { v: DealValues; set: (next: Partial<DealValues>) => void; err: (k: string) => string[] | undefined; kind: StoreKind; /** a pergunta da leitura sobre o desconto e sobre a quantidade */ question: ReactNode; askQty: ReactNode }) {
  const kept = useRef(new Map());
  const [least, setLeast] = useState(false);
  const { type, minQty, payQty } = v;
  const step = (n: number) => set({ minQty: n });
  const less = minQty > 1 ? () => step(minQty - 1) : null;
  const more = minQty < DEAL_QTY_MAX ? () => step(minQty + 1) : null;
  const qty = (label: string, name = "itens na sacola") => <Row label={label}><Stepper label={name} text={minQty ? many(minQty) : "Quantos?"} less={less} more={more} /></Row>;
  return (
    <>
      <input type="hidden" name="minQty" value={minQty} />
      <input type="hidden" name="payQty" value={type === "PAY" ? payQty : ""} />
      <input type="hidden" name="each" value={type === "FIXED" && v.each ? "1" : ""} />
      {question}
      <div role="radiogroup" aria-label="Tipo de promoção" className="flex flex-wrap gap-1.5">
        {TYPES.map(([key, label]) => (
          <label key={key} className={cn(chip(type === key), "inline-flex cursor-pointer items-center px-3.5 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/15")}>
            <input type="radio" name="discountType" value={key} checked={type === key} onChange={() => set(pickType(v, key, kept.current))} className="sr-only" />
            {key === "DELIVERY" ? freeDeliveryName(kind) : label}
          </label>
        ))}
      </div>
      <Wrong text={err("discountType")} />

      {type && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 border-t border-line pt-4">
          {type === "FIXED" && (
            <MoneyInput id="discountValue" name="discountValue" aria-label="Desconto em reais" aria-invalid={Boolean(err("discountValue"))} placeholder="5,00" value={v.value} onChange={(e) => set({ value: e.target.value })} className={BIG} />
          )}
          {type === "PERCENT" && (
            <span className={cn("relative", BIG)}>
              <Input id="discountValue" name="discountValue" inputMode="numeric" autoComplete="off" aria-label="Desconto em porcentagem" aria-invalid={Boolean(err("discountValue"))} placeholder="10" value={v.value} onChange={(e) => set({ value: e.target.value.replace(/\D/g, "").slice(0, 3) })} className="pr-9" />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-3">%</span>
            </span>
          )}
          {type === "PRICE" && (
            <>
              {askQty}
              {qty("O cliente leva", "itens pelo preço especial")}
              <Wrong text={err("minQty")} />
              <label className="grid gap-1.5">
                <span className="text-[13px] font-medium text-fg-2">{minQty > 1 ? `Preço dos ${minQty} itens juntos` : "Preço de cada item"}</span>
                <MoneyInput id="discountValue" name="discountValue" aria-invalid={Boolean(err("discountValue"))} placeholder={minQty > 1 ? "70,00" : "20,00"} value={v.value} onChange={(e) => set({ value: e.target.value })} className={BIG} />
              </label>
            </>
          )}
          <Wrong text={err("discountValue")} />
          {type === "PAY" && (
            <>
              {askQty}
              <Row label="Leve">
                <Stepper label="itens que o cliente leva" text={many(minQty)} less={minQty > 2 ? () => set(leaveMore(v, minQty - 1)) : null} more={minQty < DEAL_QTY_MAX ? () => set(leaveMore(v, minQty + 1)) : null} />
              </Row>
              <Row label="Pague">
                <Stepper label="itens que o cliente paga" text={many(payQty)} less={payQty > 1 ? () => set({ payQty: payQty - 1 }) : null} more={payQty < minQty - 1 ? () => set({ payQty: payQty + 1 }) : null} />
              </Row>
              <Wrong text={err("minQty") ?? err("payQty")} />
            </>
          )}
          {(type === "FIXED" || type === "PERCENT" || type === "DELIVERY") && (
            <>
              {askQty}
              {qty("A partir de")}
              <Wrong text={err("minQty")} />
            </>
          )}
          {type === "FIXED" && (
            <GlassTabs
              kind="radio"
              fill
              label="Quantas vezes o desconto entra"
              value={v.each ? "EACH" : "ONCE"}
              onSelect={(k) => set({ each: k === "EACH" })}
              items={[
                { key: "ONCE", label: "Uma vez por pedido" },
                { key: "EACH", label: minQty > 1 ? `A cada ${minQty} itens` : "Em cada item" },
              ]}
            />
          )}
        </div>
      )}

      {least || v.minTotal || err("minTotal") ? (
        <div className="grid gap-1.5 border-t border-line pt-4">
          <label htmlFor="minTotal" className="text-[13px] font-medium text-fg-2">
            Pedido mínimo
          </label>
          <div className="flex items-center gap-1.5">
            <MoneyInput
              id="minTotal"
              name="minTotal"
              aria-invalid={Boolean(err("minTotal"))}
              placeholder="50,00"
              autoFocus={least && !v.minTotal}
              value={v.minTotal}
              onChange={(e) => {
                setLeast(true);
                set({ minTotal: e.target.value });
              }}
              className={BIG}
            />
            <button
              type="button"
              aria-label="Tirar o pedido mínimo"
              onClick={() => {
                setLeast(false);
                set({ minTotal: "" });
              }}
              className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-hover hover:text-ink"
            >
              <X className="size-[18px]" aria-hidden />
            </button>
          </div>
          <Wrong text={err("minTotal")} />
        </div>
      ) : (
        <button type="button" onClick={() => setLeast(true)} className={ADD}>
          <Plus className="size-4" aria-hidden /> Pedido mínimo
        </button>
      )}
    </>
  );
}

/** 16px no toque: abaixo disso o iPhone aproxima a tela sozinho */
const BIG = "min-w-0 flex-1 [&_input]:h-12! [&_input]:text-[16px]!";
export const ADD = "-my-1.5 inline-flex h-11 w-fit items-center gap-1.5 text-[14px] font-semibold text-fg-2 hover:text-ink";
