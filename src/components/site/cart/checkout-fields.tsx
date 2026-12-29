"use client";

import { daysText } from "@/lib/made-to-order";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Bike, Check, Gift, Plus, Store as StoreIcon, TicketPercent, X } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { StampRow } from "@/components/site/loyalty/stamp-card";
import { couponHeadline, deliveryQuote, hoodKey, type FulfillmentMode } from "@/lib/cart";
import { bestDeal } from "@/lib/deal";
import { continueCartHref } from "@/lib/cart-reminder-rules";
import { money } from "@/lib/format";
import { needsWeighing } from "@/lib/measure";
import { cn } from "@/lib/utils";
import { track } from "@/components/site/track";
import { useStorePage } from "./cart-context";
import { deliveryHint, deliveryLabel, freeDeliveryName, pickupHint, pickupLabel } from "@/lib/verticals";
import { deliveryFeeText, deliveryTime, feeRangeText } from "./cart-ui";

/* Blocos do checkout na sacola: seção, entrega/retirada, cupom, campos e bairro */

export function Block({
  title,
  tag,
  field,
  error,
  hint,
  children,
}: {
  title?: string;
  /** etiqueta ao lado do título (ex.: "Falta preencher") */
  tag?: string | null;
  field?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section data-field={field} className="mt-5 sm:mt-6 first:mt-4">
      {title && (
        <div className="mb-2.5 sm:mb-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[15px] sm:text-[16px] font-semibold text-ink">{title}</h3>
            {tag && <span className="inline-flex h-6 items-center rounded-full bg-coral-soft px-2.5 text-[12px] font-semibold text-coral">{tag}</span>}
          </div>
          {hint && <p className="text-[12.5px] sm:text-[13px] text-fg-2">{hint}</p>}
        </div>
      )}
      {children}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </section>
  );
}

export function ModeCard({
  m,
  active,
  onSelect,
  leadDays = null,
}: {
  m: FulfillmentMode;
  active: boolean;
  onSelect: () => void;
  /** sacola com item sob encomenda: o prazo é em dias, não o tempo de entrega da loja */
  leadDays?: number | null;
}) {
  const { store, neighborhood, deliveryServed, quoteFee, feeRange, totals } = useStorePage();
  const delivery = m === "DELIVERY";
  // a promoção do dia pagou a taxa deste pedido: igual ao resumo, riscada
  const paid = delivery && active && totals.deal?.delivery ? totals.deliveryFee : null;
  const Icon = delivery ? Bike : StoreIcon;
  const zoned = store.deliveryZones.length > 0;
  const fee = !zoned ? store.deliveryFee : neighborhood && deliveryServed ? quoteFee : undefined;
  const feeText =
    fee !== undefined ? deliveryFeeText(fee, store.kind) : neighborhood ? `Não entrega em ${neighborhood}` : feeRangeText(feeRange);
  // tempo e taxa em linhas separadas: no celular estreito o "a R$ 8,00" sumia no corte
  const sub = delivery
    ? [leadDays ? `Até ${daysText(leadDays)}` : store.kind === "service" ? deliveryHint(store.kind) : deliveryTime(store), feeText].filter(Boolean)
    : [store.address || pickupHint(store.kind), store.city];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        "relative flex min-w-0 flex-col items-start gap-2 rounded-[8px] border p-3 sm:p-3.5 text-left transition-[background-color,border-color,transform] duration-200 active:scale-[.98] min-[440px]:flex-row min-[440px]:gap-2.5",
        active ? "border-ink bg-card shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-line-2 bg-card hover:border-fg-3/60",
      )}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", active ? "bg-ink text-on-ink" : "bg-sunken text-fg-2")}>
        <Icon className="size-4 sm:size-[18px]" />
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="text-[13px] sm:text-[14px] font-semibold text-ink min-[440px]:pr-5">{delivery ? deliveryLabel(store.kind, store.serviceKind) : pickupLabel(store.kind, store.serviceKind)}</b>
        {sub.map((line, i) => (
          <span
            key={i}
            className={cn(
              "mt-0.5 line-clamp-2 text-[12px] leading-snug",
              delivery && i === sub.length - 1 && (fee === 0 || paid) ? "text-mint" : "text-fg-2",
            )}
          >
            {paid && i === sub.length - 1 ? (
              <>
                <s className="text-fg-3">{money(paid)}</s> Grátis
              </>
            ) : (
              line
            )}
          </span>
        ))}
      </span>
      <i
        className={cn(
          "absolute right-3 top-3 grid size-4 place-items-center rounded-full border-[1.5px]",
          active ? "border-ink bg-ink" : "border-line-2",
        )}
      >
        {active && <Check className="size-2.5 text-on-ink" strokeWidth={4} />}
      </i>
    </button>
  );
}

/** Desconto em % com item para pesar: muda junto com o total */
const savedText = (lines: Parameters<typeof needsWeighing>[0], cents: number, percent: boolean) => `${percent && needsWeighing(lines) ? "cerca de " : ""}${money(cents)}`;

export function CouponBlock() {
  const { coupons, coupon, totals, applyCoupon, removeCoupon, store, reward, lines } = useStorePage();
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const r = totals.coupon;
  // a promoção do dia desconta mais: o cupom não entra neste pedido nem é gasto
  const held = coupon !== null && totals.heldCoupon === coupon.code;
  // de fora porque falta entrar na conta: pode até descontar mais que a promoção
  const heldLogin = held && Boolean(totals.heldReason) && store.loggedIn === false && Boolean(coupon.oncePerCustomer || coupon.firstOrderOnly);

  function apply(c: string, couponId?: string) {
    const res = applyCoupon(c);
    setMsg(res.ok ? null : res.message);
    if (res.ok) {
      setCode("");
      if (couponId) track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: couponId });
    }
  }

  return (
    <Block title="Cupom de desconto" field="coupon">
      {coupon ? (
        <div
          className={cn(
            "flex items-center gap-3 rounded-[8px] border p-3",
            held ? "border-line-2 bg-card" : r?.valid ? "border-mint bg-mint-soft" : "border-amber bg-amber-soft",
          )}
        >
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", held ? "bg-sunken text-fg-2" : r?.valid ? "bg-mint text-white" : "theme-light bg-amber text-ink")}>
            <TicketPercent className="size-4 sm:size-[18px]" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[13px] sm:text-[14px] font-semibold text-ink">
              <span className="tracking-[.03em]">{coupon.code}</span>
              <span className="text-fg-2"> · {couponHeadline(coupon, store.kind)}</span>
            </p>
            <p className={cn("mt-0.5 text-[12px]", held ? "leading-snug text-fg-2" : r?.valid ? "text-mint" : "text-amber-deep")}>
              {held
                ? (totals.heldReason ?? "Não soma com a promoção de hoje. Fica guardado para outro pedido.")
                : r?.valid
                ? r.discount > 0
                  ? `Você economiza ${savedText(lines, r.discount, coupon.discountType === "PERCENT")} no pedido`
                  : r.deliveryDiscount > 0
                    ? `${freeDeliveryName(store.kind)} aplicad${store.kind === "service" ? "o" : "a"}`
                    : r.gift
                      ? `Brinde: ${r.gift}`
                      : "Cupom aplicado"
                : reward.applied
                  ? "Não soma com o prêmio do cartão fidelidade. Fica guardado para outro pedido."
                  : r?.reason}
            </p>
            {(r?.needsLogin || heldLogin) && !reward.applied && (
              <Link
                href={`/entrar?next=${encodeURIComponent(continueCartHref(store.slug))}`}
                className="mt-1.5 inline-flex text-[12.5px] sm:text-[13px] font-semibold text-ink underline underline-offset-2"
              >
                Entrar e usar o cupom
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={removeCoupon}
            aria-label="Remover cupom"
            className="hit relative grid size-8 shrink-0 place-items-center rounded-full text-coral hover:bg-coral-soft"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      {coupon && r?.valid && (
        <p className="mt-2 text-[12px] leading-snug text-fg-2">
          Você aplicou este cupom nesta loja. Ele fica salvo com a sacola até você remover.
        </p>
      )}
      {coupon ? null : (
        <>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) apply(code);
            }}
          >
            <input
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().slice(0, 30));
                setMsg(null);
              }}
              placeholder="Código do cupom"
              aria-label="Código do cupom"
              autoCapitalize="characters"
              className="h-11 min-w-0 flex-1 rounded-[18px] bg-card shadow-float px-3.5 text-[14px] uppercase tracking-[.03em] text-ink outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
            />
            <button
              type="submit"
              disabled={!code.trim()}
              className="h-11 shrink-0 rounded-full bg-ink px-5 text-[13px] sm:text-[14px] font-semibold text-on-ink transition-[background-color,color,transform] hover:bg-ink/90 active:scale-[.97] disabled:bg-sunken disabled:text-fg-3 disabled:active:scale-100"
            >
              Aplicar
            </button>
          </form>
          {msg && <p className="mt-2 text-xs text-danger">{msg}</p>}
          {coupons.length > 0 && (
            <>
              {/* sugestões, não aplicados: tracejado + "Usar" para não parecer cupom já valendo */}
              <p className="mt-3 text-[12px] text-fg-2">Cupons desta loja · toque para usar</p>
              <div className="no-scrollbar -mx-4 -mb-1 mt-0.5 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-5 sm:px-5">
                {coupons.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => apply(c.code, c.id)}
                    aria-label={`Usar o cupom ${c.code}: ${couponHeadline(c, store.kind)}`}
                    className="hit relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-dashed border-line-2 bg-card pl-2.5 pr-3 text-[12.5px] sm:text-[13px] text-ink transition-colors hover:border-mint hover:bg-mint-soft"
                  >
                    <Plus className="size-4 text-mint" strokeWidth={2.4} />
                    <span className="font-semibold">Usar</span>
                    <b className="font-semibold tracking-[.03em] text-mint">{c.code}</b>
                    <span className="text-fg-2">· {couponHeadline(c, store.kind)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </Block>
  );
}

export function TextField({
  field,
  label,
  value,
  onChange,
  error,
  ...props
}: {
  field: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  maxLength?: number;
  inputMode?: "text" | "tel" | "email" | "numeric" | "decimal";
}) {
  const id = useId();
  return (
    <div data-field={field} className="grid gap-1.5">
      <label htmlFor={id} className="text-[12.5px] sm:text-[13.5px] font-medium text-fg">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-erro` : undefined}
        className="h-11 sm:h-12 w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger"
        {...props}
      />
      {error && (
        <p id={`${id}-erro`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const OTHER = "__outro__";

/**
 * Bairro da entrega: lista da cidade (com a taxa de cada um quando a loja cobra por bairro).
 * A lista nunca é completa (loteamento novo, sítio, cidade vizinha): "Outro bairro" abre o campo livre.
 */
export function NeighborhoodField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const { store } = useStorePage();
  const id = useId();
  const list = store.cityNeighborhoods;
  const zoned = store.deliveryZones.length > 0;
  const rules = { deliveryFee: store.deliveryFee, deliveryZones: store.deliveryZones, deliveryZonesOnly: store.deliveryZonesOnly };
  // o bairro salvo pode ter vindo do GPS com outra grafia ("vila nova")
  const match = list.find((n) => hoodKey(n) === hoodKey(value));
  // bairro fora da lista (digitado antes ou vindo do endereço salvo): já abre no campo livre
  const [other, setOther] = useState(() => Boolean(value) && !match);
  // no meio da digitação o campo não some, mesmo batendo com a lista ("Centro" antes de "Centro Novo")
  const [typing, setTyping] = useState(false);
  // escolheu "Outro bairro": o cursor vai para o campo. A lista devolve o foco ao select quando fecha,
  // então foca de novo no quadro seguinte (senão o que a pessoa digita escolhe outro bairro na lista)
  const toInput = useRef(false);
  const focusOther = useCallback((el: HTMLInputElement | null) => {
    if (!el || !toInput.current) return;
    toInput.current = false;
    el.focus();
    requestAnimationFrame(() => el.focus());
  }, []);
  const label = (n: string) => {
    if (!zoned) return n;
    const q = deliveryQuote(rules, n);
    return !q.served ? `${n} · não entrega` : q.fee == null ? n : `${n} · ${q.fee === 0 ? "grátis" : money(q.fee)}`;
  };
  if (!list.length)
    return (
      <TextField field="neighborhood" label="Bairro" value={value} onChange={onChange} placeholder="Ex.: Centro" error={error} maxLength={60} />
    );
  const allowOther = !(zoned && store.deliveryZonesOnly);
  const freeText = allowOther && other && (!match || typing);
  return (
    <div data-field="neighborhood" className="grid gap-1.5">
      <label htmlFor={id} className="text-[12.5px] sm:text-[13.5px] font-medium text-fg">
        Bairro
      </label>
      <select
        id={id}
        value={freeText ? OTHER : (match ?? "")}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            toInput.current = true;
            setOther(true);
            onChange("");
          } else {
            setOther(false);
            onChange(e.target.value);
          }
        }}
        aria-invalid={Boolean(error) && !freeText}
        aria-describedby={error && !freeText ? `${id}-erro` : undefined}
        className="h-11 sm:h-12 w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 pr-10 text-[15px] text-ink outline-none transition-colors focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger"
      >
        <option value="" disabled>
          {value && !match && !allowOther ? `${value} (escolha da lista)` : "Escolha o bairro"}
        </option>
        {list.map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
        {/* loja que só entrega nos bairros dela: fora da lista não teria entrega mesmo */}
        {allowOther && <option value={OTHER}>Outro bairro (digitar)</option>}
      </select>
      {freeText && (
        <input
          ref={focusOther}
          value={value}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Nome do bairro"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-erro` : undefined}
          placeholder="Digite o nome do bairro"
          autoComplete="address-level3"
          maxLength={60}
          className="h-11 sm:h-12 w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger"
        />
      )}
      {error && (
        <p id={`${id}-erro`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Cartão fidelidade na sacola: com prêmio, a chave para usar (no lugar do cupom);
 * sem prêmio, quanto falta e se este pedido vale selo.
 */
export function LoyaltyBlock() {
  const { store, reward, totals, payment, mode, coupon, add, openProduct, productsById, lines, deals = [] } = useStorePage();
  const loyalty = store.loyalty;
  if (!loyalty || loyalty.isOwner) return null;
  const { rules, card, rewardProduct: prize, label } = loyalty;
  const alone = coupon ? " · não soma com cupom" : bestDeal(deals, lines, totals.dealFee, { payment, mode }) ? " · não soma com a promoção" : "";

  if (reward.available && reward.status === "UNAVAILABLE")
    return (
      <p className="mt-5 sm:mt-6 flex items-center gap-2.5 rounded-[18px] bg-card p-3 sm:p-3.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2 shadow-float">
        <Gift className="size-4 sm:size-[18px] shrink-0 text-coral" />
        <span>O prêmio desta loja está indisponível no momento. Ele continua guardado no seu cartão.</span>
      </p>
    );

  if (reward.available && reward.status === "NEEDS_PRODUCT" && prize) {
    const useIt = () => {
      reward.setOn(true);
      // sem escolha obrigatória: 1 unidade direto; com tamanho/sabor: abre a ficha como na vitrine
      if (prize.quickAdd) add(prize.id, 1);
      else openProduct(prize.id);
    };
    return (
      <section className="mt-5 sm:mt-6 flex items-center gap-3 rounded-[18px] bg-card p-3 sm:p-3.5 shadow-float">
        <ItemArt
          name={prize.name}
          imageUrl={prize.imageUrl}
          emoji={productsById.get(prize.id)?.emoji ?? "🎁"}
          className="size-12 shrink-0"
          rounded="rounded-[12px]"
        />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[14px] sm:text-[14.5px] font-semibold text-ink">Seu prêmio: 1 {prize.name}</span>
          <span className="mt-0.5 block text-[12px] sm:text-[12.5px] text-fg-2">
            Grátis neste pedido{alone}
          </span>
        </span>
        <button
          type="button"
          onClick={useIt}
          className="hit relative h-9 sm:h-10 shrink-0 rounded-full bg-ink px-4 text-[13px] sm:text-[13.5px] font-semibold text-on-ink transition-transform active:scale-95"
        >
          Adicionar e usar
        </button>
      </section>
    );
  }

  if (reward.available) {
    const saved = savedText(lines, reward.saves, rules.rewardType === "PERCENT");
    const better = reward.rival && (reward.rival === "DEAL" ? "a promoção desconta mais" : "o cupom desconta mais");
    return (
      <section className="mt-5 sm:mt-6">
        <button
          type="button"
          role="switch"
          aria-checked={reward.on}
          onClick={() => reward.setOn(!reward.on)}
          className={cn(
            "flex w-full items-center gap-3 rounded-[18px] p-3 sm:p-3.5 text-left transition-colors",
            reward.on ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float",
          )}
        >
          <span className={cn("grid size-9 sm:size-10 shrink-0 place-items-center rounded-full", reward.on ? "bg-brand text-white" : "bg-coral-soft text-coral")}>
            <Gift className="size-[18px] sm:size-5" />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[14px] sm:text-[14.5px] font-semibold">Usar prêmio do cartão: {label}</span>
            <span className={cn("mt-0.5 block text-[12px] sm:text-[12.5px]", reward.on ? "text-on-ink/70" : "text-fg-2")}>
              {better
                ? reward.on
                  ? `Você economiza ${saved} nos itens, mas ${better}`
                  : `Fica guardado para outro pedido: neste, ${better}`
                : `${reward.on ? `Você economiza ${saved} nos itens` : `Economize ${saved} neste pedido`}${alone}`}
            </span>
          </span>
          <span
            aria-hidden
            className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", reward.on ? "bg-brand" : "bg-raised")}
          >
            <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]", reward.on ? "left-[18px]" : "left-0.5")} />
          </span>
        </button>
      </section>
    );
  }

  // equipe não junta selo na própria loja: sem prêmio, não há o que mostrar
  if (!rules.enabled || loyalty.isStaff) return null;
  if (!loyalty.loggedIn)
    return (
      <p className="mt-5 sm:mt-6 flex items-center gap-2.5 rounded-[18px] bg-card p-3 sm:p-3.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2 shadow-float">
        <Gift className="size-4 sm:size-[18px] shrink-0 text-coral" />
        <span>
          {rules.rewardType === "PRODUCT" && !prize
            ? `Esta loja dá um prêmio a cada ${rules.goal} compras.`
            : `Esta loja dá ${label} a cada ${rules.goal} compras.`}{" "}
          <Link href={`/entrar?next=${encodeURIComponent(continueCartHref(store.slug))}`} className="font-semibold text-coral underline-offset-2 hover:underline">
            Entre para juntar selos
          </Link>
        </span>
      </p>
    );

  const stamps = card?.stamps ?? 0;
  const short = rules.minOrder && totals.subtotal > 0 && totals.subtotal < rules.minOrder ? rules.minOrder - totals.subtotal : 0;
  return (
    <section className="mt-5 sm:mt-6 rounded-[18px] bg-card p-3 sm:p-3.5 shadow-float">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12.5px] sm:text-[13.5px] font-semibold text-ink">Cartão fidelidade</p>
        <p className="text-[12px] sm:text-[12.5px] tabular-nums text-fg-2">
          {stamps} de {rules.goal} selos
        </p>
      </div>
      <StampRow goal={rules.goal} stamps={stamps} look={loyalty.look} logoUrl={loyalty.logoUrl} className="mt-2.5 max-w-[360px]" />
      <p className="mt-2.5 text-[12px] sm:text-[12.5px] leading-snug text-fg-2">
        {card?.stampedToday
          ? "Você já ganhou o selo de hoje nesta loja. O próximo vale a partir de amanhã."
          : short > 0
            ? `Faltam ${money(short)} em itens para este pedido valer selo.`
            : "Este pedido vale 1 selo quando a loja concluir o pedido."}
      </p>
    </section>
  );
}
