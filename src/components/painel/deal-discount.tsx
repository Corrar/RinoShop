"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { PAYMENT_NAME, type PaymentMethod } from "@/lib/cart";
import { DEAL_QTY_MAX, GET_QTY_MAX, TIERS_MAX, TIERS_MIN, type DealReceive, type GetKind } from "@/lib/deal";
import { cn } from "@/lib/utils";
import { pickupLabel, type StoreKind } from "@/lib/verticals";
import { moreOn, shapeOf, togglePay } from "./deal-shapes";
import type { TierText } from "./deal-utils";
import { canCap, leaveMore, pickKind, type DealValues } from "./deal-values";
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
const LABEL = "text-[13px] font-medium text-fg-2";

type Part = { v: DealValues; set: (next: Partial<DealValues>) => void; err: (k: string) => string[] | undefined };

const many = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;

/** Quantos itens o cliente compra. O campo vai junto: o erro leva a esta parte da tela */
export function BuyQty({ v, set, err, label, name = "itens na sacola", ask }: Part & { label: string; name?: string; /** a pergunta da leitura */ ask: ReactNode }) {
  const { minQty } = v;
  return (
    <>
      <input type="hidden" name="minQty" value={minQty} />
      {ask}
      <Row label={label}>
        <Stepper label={name} text={minQty ? many(minQty) : "Quantos?"} less={minQty > 1 ? () => set({ minQty: minQty - 1 }) : null} more={minQty < DEAL_QTY_MAX ? () => set({ minQty: minQty + 1 }) : null} />
      </Row>
      <Wrong text={err("minQty")} />
    </>
  );
}

function Percent({ v, set, err, label }: Part & { label: string }) {
  return (
    <span className={cn("relative", BIG)}>
      <Input id="discountValue" name="discountValue" inputMode="numeric" autoComplete="off" aria-label={label} aria-invalid={Boolean(err("discountValue"))} placeholder={v.type === "BUY" ? "50" : "10"} value={v.value} onChange={(e) => set({ value: e.target.value.replace(/\D/g, "").slice(0, 3) })} className="pr-9" />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-3">%</span>
    </span>
  );
}
const Money = ({ v, set, err, label, placeholder }: Part & { label: string; placeholder: string }) => (
  <MoneyInput id="discountValue" name="discountValue" aria-label={label} aria-invalid={Boolean(err("discountValue"))} placeholder={placeholder} value={v.value} onChange={(e) => set({ value: e.target.value })} className={BIG} />
);

/** Quanto sai: só os campos do tipo escolhido (Compre e leve está em DealGet) */
export function DealDiscount({ v, set, err, askQty }: Part & { askQty: ReactNode }) {
  const { type, minQty, payQty } = v;
  const p = { v, set, err };
  if (type === "TIERS") return <DealTiers {...p} />;
  return (
    <>
      {type === "FIXED" && <Money {...p} label="Desconto em reais" placeholder="5,00" />}
      {type === "PERCENT" && <Percent {...p} label="Desconto em porcentagem" />}
      {type === "PRICE" && (
        <>
          <BuyQty {...p} label="O cliente leva" name="itens pelo preço especial" ask={askQty} />
          <div className="grid gap-1.5">
            <label htmlFor="discountValue" className={LABEL}>
              {minQty > 1 ? `Preço dos ${minQty} itens juntos` : "Preço de cada item"}
            </label>
            <Money {...p} label={minQty > 1 ? `Preço dos ${minQty} itens juntos` : "Preço de cada item"} placeholder={minQty > 1 ? "70,00" : "20,00"} />
          </div>
        </>
      )}
      <Wrong text={err("discountValue")} />
      {type === "PAY" && (
        <>
          <input type="hidden" name="minQty" value={minQty} />
          <input type="hidden" name="payQty" value={payQty} />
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
      {(type === "FIXED" || type === "PERCENT" || type === "DELIVERY") && <BuyQty {...p} label="A partir de" ask={askQty} />}
      {type === "FIXED" && (
        <>
          <input type="hidden" name="each" value={v.each ? "1" : ""} />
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
        </>
      )}
    </>
  );
}

const KINDS: { key: GetKind; label: string }[] = [
  { key: "PRICE", label: "Por R$" },
  { key: "FREE", label: "Grátis" },
  { key: "PERCENT", label: "% OFF" },
  { key: "FIXED", label: "R$ OFF" },
];

/** Compre e leve: quantos leva, por quanto e quantas vezes. O que ele leva é escolhido antes, em `children` */
export function DealGet({ v, set, err, children }: Part & { children?: ReactNode }) {
  const p = { v, set, err };
  /** o que cada jeito tinha escrito, para voltar sem digitar de novo */
  const kept = useRef(new Map<GetKind, string>());
  const second = shapeOf(v) === "SECOND";
  const { getKind, getQty, minQty } = v;
  const one = getQty === 1;
  return (
    <>
      <input type="hidden" name="getScope" value={v.getScope} />
      <input type="hidden" name="getSections" value={JSON.stringify(v.getSections)} />
      <input type="hidden" name="getProductIds" value={JSON.stringify(v.getProductIds)} />
      <input type="hidden" name="getQty" value={getQty} />
      <input type="hidden" name="getKind" value={getKind} />
      <input type="hidden" name="each" value={v.each ? "1" : ""} />
      {children}
      <Wrong text={err("getScope") ?? err("getSections") ?? err("getProductIds")} />
      <Row label={second ? "Quantos com desconto" : "Quantos"}>
        <Stepper label="itens que o cliente leva" text={many(getQty)} less={getQty > 1 ? () => set({ getQty: getQty - 1 }) : null} more={getQty < GET_QTY_MAX ? () => set({ getQty: getQty + 1 }) : null} />
      </Row>
      <Wrong text={err("getQty")} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 border-t border-line pt-4">
        <span className="text-[15px] font-medium leading-tight text-ink">Por quanto</span>
        <GlassTabs
          kind="radio"
          fill
          label="Por quanto o item sai"
          value={getKind}
          onSelect={(k) => {
            const next = k as GetKind;
            kept.current.set(getKind, v.value);
            set({ ...pickKind(v, next), ...(kept.current.get(next) ? { value: kept.current.get(next) } : {}) });
          }}
          // o mesmo item de graça é Leve e pague
          items={second ? KINDS.filter((k) => k.key !== "FREE") : KINDS}
        />
        <Wrong text={err("getKind")} />
        {getKind !== "FREE" && (
          <div className="grid gap-1.5">
            <label htmlFor="discountValue" className={LABEL}>
              {getKind === "PRICE" ? (one ? "Ele sai por" : "Cada um sai por") : one ? "Desconto nele" : "Desconto em cada um"}
            </label>
            {getKind === "PERCENT" ? <Percent {...p} label="Desconto em porcentagem" /> : <Money {...p} label={getKind === "PRICE" ? "Preço de cada item levado" : "Desconto em reais"} placeholder={getKind === "PRICE" ? "2,99" : "5,00"} />}
            <Wrong text={err("discountValue")} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <GlassTabs
          kind="radio"
          fill
          label="Quantas vezes vale"
          value={v.each ? "EACH" : "ONCE"}
          onSelect={(k) => set({ each: k === "EACH" })}
          items={[
            { key: "EACH", label: minQty > 1 ? `A cada ${minQty} itens` : "A cada compra" },
            { key: "ONCE", label: "Uma vez por pedido" },
          ]}
        />
        {/* o que a escolha quer dizer, em números */}
        <p aria-live="polite" className="px-1 text-[13px] leading-snug text-fg-2">
          {second ? `Em ${2 * (minQty + getQty)} itens, ${v.each ? 2 * getQty : `só ${getQty}`} com desconto.` : `Comprando ${2 * minQty}, ${getKind === "FREE" ? "ganha" : "leva"} ${v.each ? 2 * getQty : `só ${getQty}`}${getKind === "FREE" ? "" : " na promoção"}.`}
        </p>
      </div>
    </>
  );
}

/** As faixas: "leve 2 e ganhe 10%", "gaste R$ 50 e ganhe R$ 5" */
function DealTiers({ v, set, err }: Part) {
  /** as faixas da outra medida: 2 itens não viram R$ 2 */
  const kept = useRef(new Map<string, TierText[]>());
  const { tierBy, tiers } = v;
  const qty = tierBy === "QTY";
  const edit = (i: number, next: Partial<TierText>) => set({ tiers: tiers.map((t, j) => (j === i ? { ...t, ...next } : t)) });
  const last = tiers[tiers.length - 1];
  const wrong = err("tiers");
  const bad = Number(/^Faixa (\d)/.exec(wrong?.[0] ?? "")?.[1]) - 1;
  return (
    <>
      <input type="hidden" name="tierBy" value={tierBy} />
      <input type="hidden" name="tiers" value={JSON.stringify(tiers)} />
      <GlassTabs
        kind="radio"
        fill
        label="A faixa conta"
        value={tierBy}
        onSelect={(k) => {
          if (k === tierBy) return;
          kept.current.set(tierBy, tiers);
          set({ tierBy: k as DealValues["tierBy"], tiers: kept.current.get(k) ?? tiers.map((t, i) => ({ ...t, from: k === "QTY" ? String(i + 2) : "" })) });
        }}
        items={[
          { key: "QTY", label: "Por quantidade" },
          { key: "MONEY", label: "Por valor" },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <div aria-hidden className={cn(TIER, LABEL)}>
          <span>{qty ? "Levando" : "Gastando"}</span>
          <span>Ganha</span>
          {tiers.length > TIERS_MIN && <i className="-mr-2 w-11 shrink-0" />}
        </div>
        {tiers.map((t, i) => (
          <div key={i} role="group" aria-label={`Faixa ${i + 1}`} className={TIER}>
            {qty ? (
              <span className={cn("relative", BIG)}>
                <Input inputMode="numeric" autoComplete="off" aria-label="Itens" aria-invalid={bad === i} placeholder={String(i + 2)} value={t.from} onChange={(e) => edit(i, { from: e.target.value.replace(/\D/g, "").slice(0, 2) })} className="pr-14" />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[14px] text-fg-3">itens</span>
              </span>
            ) : (
              <MoneyInput aria-label="Valor da compra" aria-invalid={bad === i} placeholder={`${(i + 1) * 50},00`} value={t.from} onChange={(e) => edit(i, { from: e.target.value })} className={BIG} />
            )}
            <span className={cn("relative", BIG)}>
              <Input
                inputMode={t.kind === "PERCENT" ? "numeric" : "decimal"}
                autoComplete="off"
                aria-label="Desconto"
                aria-invalid={bad === i}
                placeholder={t.kind === "PERCENT" ? `${10 + i * 5}` : `${5 + i * 5},00`}
                value={t.value}
                onChange={(e) => edit(i, { value: t.kind === "PERCENT" ? e.target.value.replace(/\D/g, "").slice(0, 3) : e.target.value.replace(/[^\d.,]/g, "") })}
                className="pr-[70px]"
              />
              <span className="absolute inset-y-0 right-0 flex items-center">
                <select
                  aria-label="Desconto em"
                  value={t.kind}
                  onChange={(e) => {
                    const kind = e.target.value as TierText["kind"];
                    // 10% não vira R$ 10; as outras faixas em branco acompanham
                    set({ tiers: tiers.map((x, j) => (j === i ? { ...x, kind, value: "" } : x.value ? x : { ...x, kind })) });
                  }}
                  className="h-full w-[68px] rounded-r-[14px] bg-transparent pl-1 pr-[31px] text-right text-[16px] font-semibold text-ink outline-none focus-visible:ring-4 focus-visible:ring-ink/15"
                >
                  <option value="PERCENT">%</option>
                  <option value="FIXED">R$</option>
                </select>
              </span>
            </span>
            {tiers.length > TIERS_MIN && (
              <button type="button" aria-label={`Tirar a faixa ${i + 1}`} onClick={() => set({ tiers: tiers.filter((_, j) => j !== i) })} className={DROP}>
                <X className="size-[18px]" aria-hidden />
              </button>
            )}
          </div>
        ))}
      </div>
      <Wrong text={wrong} />
      {tiers.length < TIERS_MAX && (
        <button type="button" onClick={() => set({ tiers: [...tiers, { from: qty && Number(last?.from) ? String(Number(last.from) + 1) : "", kind: last?.kind ?? "PERCENT", value: "" }] })} className={ADD}>
          <Plus className="size-4" aria-hidden /> Outra faixa
        </button>
      )}
    </>
  );
}

/** Pedido mínimo, teto e condições: fechado até a loja querer, aberto quando já há alguma valendo */
export function DealMore({ v, set, err, kind, payments, delivery, pickup }: Part & { kind: StoreKind; /** as formas que a loja aceita */ payments: PaymentMethod[]; delivery: boolean; pickup: boolean }) {
  const [open, setOpen] = useState(false);
  const cap = canCap(v);
  const service = kind === "service";
  // a forma que a loja deixou de aceitar continua na tela: é o que ela precisa desmarcar
  const pays = (Object.keys(PAYMENT_NAME) as PaymentMethod[]).filter((p) => payments.includes(p) || v.payWith.includes(p));
  const receives = v.type !== "DELIVERY" && ((delivery && pickup) || v.receive !== "");
  const wrong = ["minTotal", "maxOff", "payWith", "receive"].some((k) => err(k));
  if (!open && !moreOn(v) && !wrong)
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="flex min-h-11 w-full items-center gap-3 text-left">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[16px] font-semibold leading-tight text-ink">Mais opções</b>
          <span className="text-[13px] leading-snug text-fg-2">{["Pedido mínimo", cap && "desconto máximo", pays.length > 1 && "só no Pix", receives && (service ? "só no local" : "só na retirada")].filter(Boolean).join(", ")}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-fg-3" aria-hidden />
      </button>
    );
  return (
    <>
      <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">Mais opções</h2>
      <div className={cn("grid items-start gap-3", cap ? "grid-cols-2" : "grid-cols-[minmax(0,1fr)]")}>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="minTotal" className={LABEL}>
            Pedido mínimo
          </label>
          <MoneyInput id="minTotal" name="minTotal" aria-invalid={Boolean(err("minTotal"))} placeholder="Nenhum" value={v.minTotal} onChange={(e) => (setOpen(true), set({ minTotal: e.target.value }))} className={BIG} />
          <Wrong text={err("minTotal")} />
        </div>
        {cap && (
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="maxOff" className={LABEL}>
              Desconto máximo
            </label>
            <MoneyInput id="maxOff" name="maxOff" aria-invalid={Boolean(err("maxOff"))} placeholder="Sem limite" value={v.maxOff} onChange={(e) => (setOpen(true), set({ maxOff: e.target.value }))} className={BIG} />
            <Wrong text={err("maxOff")} />
          </div>
        )}
      </div>
      <input type="hidden" name="payWith" value={JSON.stringify(v.payWith)} />
      {(pays.length > 1 || v.payWith.length > 0) && (
        <div className="grid gap-2">
          <span className={LABEL}>Só para quem paga com</span>
          <div role="group" aria-label="Só para quem paga com" className="flex flex-wrap gap-1.5">
            {pays.map((p) => {
              const on = v.payWith.includes(p);
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => (setOpen(true), set({ payWith: togglePay(v.payWith, p, payments) }))} className={cn(chip(on), "px-4")}>
                  {PAYMENT_NAME[p]}
                </button>
              );
            })}
          </div>
          <Wrong text={err("payWith")} />
        </div>
      )}
      {receives && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <input type="hidden" name="receive" value={v.receive} />
          <span className={LABEL}>{service ? "Onde é o atendimento" : "Como o cliente recebe"}</span>
          <GlassTabs
            kind="radio"
            fill
            label={service ? "Onde é o atendimento" : "Como o cliente recebe"}
            value={v.receive || "ANY"}
            onSelect={(k) => (setOpen(true), set({ receive: k === "ANY" ? "" : (k as DealReceive) }))}
            items={[
              { key: "ANY", label: "Tanto faz" },
              { key: "PICKUP", label: service ? "No local" : pickupLabel(kind) },
              { key: "DELIVERY", label: service ? "No cliente" : "Entrega" },
            ]}
          />
          <Wrong text={err("receive")} />
        </div>
      )}
    </>
  );
}

/** 16px no toque: abaixo disso o iPhone aproxima a tela sozinho */
const BIG = "min-w-0 flex-1 [&_input]:h-12! [&_input]:text-[16px]!";
const TIER = "flex items-center gap-2 [&>span]:min-w-0 [&>span]:flex-1";
const DROP = "-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-hover hover:text-ink";
export const ADD = "-my-1.5 inline-flex h-11 w-fit items-center gap-1.5 text-[14px] font-semibold text-fg-2 hover:text-ink";
