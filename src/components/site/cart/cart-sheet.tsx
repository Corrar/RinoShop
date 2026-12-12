"use client";

import { closedByHours } from "@/lib/hours";
import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { placeOrder } from "@/app/(site)/loja/[slug]/actions";
import {
  Banknote,
  Bike,
  Check,
  CreditCard,
  Loader2,
  Moon,
  PauseCircle,
  Plus,
  QrCode,
  ShoppingBag,
  Store as StoreIcon,
  TicketPercent,
  X,
} from "lucide-react";
import {
  buildOrderMessage,
  couponHeadline,
  deliveryQuote,
  hoodKey,
  validateCheckout,
  type CheckoutErrors,
  type FulfillmentMode,
  type PaymentMethod,
} from "@/lib/cart";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { cn, whatsappLink } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { useStorePage } from "./cart-context";
import { CartLineRow, TotalsList, deliveryFeeText, deliveryTime, feeRangeText } from "./cart-ui";
import { rememberOrder, trackingHref } from "./my-orders";
import { orderNumber } from "@/lib/constants";
import { useLocalStore } from "./local-store";
import { addressStore, EMPTY_ADDRESS, saveAddress, type AddressParts } from "../address-store";

/* ==========================================================================
   Sacola: itens, entrega/retirada, cupom, dados, pagamento, totais e
   "Fazer pedido" (vai para o painel da loja; o WhatsApp vira um aviso opcional).
   ========================================================================== */

export function CartSheet() {
  const { cartOpen, closeCart, store } = useStorePage();
  const titleId = useId();
  return (
    <Sheet open={cartOpen} onClose={closeCart} labelledBy={titleId} size="md">
      <CartBody titleId={titleId} key={store.id} />
    </Sheet>
  );
}

const PAYMENTS: { id: PaymentMethod; label: string; icon: typeof QrCode }[] = [
  { id: "PIX", label: "Pix", icon: QrCode },
  { id: "CARD", label: "Cartão", icon: CreditCard },
  { id: "CASH", label: "Dinheiro", icon: Banknote },
];

function CartBody({ titleId }: { titleId: string }) {
  const ctx = useStorePage();
  const { store, lines, totals, mode, modes, customer, setCustomer, productsById, closeCart } = ctx;
  const saved = useLocalStore(addressStore);
  // endereço antigo (só texto) vira a "rua" até o cliente separar as partes
  const parts: AddressParts =
    saved.street || saved.neighborhood ? saved : { ...EMPTY_ADDRESS, street: customer.address, reference: customer.reference };
  const setPart = (k: keyof AddressParts, v: string) => saveAddress({ ...parts, [k]: v });
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [changeText, setChangeText] = useState(() => centsToInput(customer.changeFor));
  const bodyRef = useRef<HTMLDivElement>(null);
  // mesma chave enquanto o pedido não for aceito pelo servidor: dois toques = um pedido
  const idemKey = useRef<string>("");

  const checkout = () =>
    validateCheckout({
      lines,
      modes,
      mode,
      name: customer.name,
      phone: customer.phone,
      address: parts.street.trim() ? customer.address : "",
      // bairro fora da lista da cidade conta como "não escolhido"
      neighborhood:
        !store.cityNeighborhoods.length || store.cityNeighborhoods.some((n) => hoodKey(n) === hoodKey(parts.neighborhood))
          ? parts.neighborhood
          : "",
      neighborhoods: store.cityNeighborhoods,
      served: ctx.deliveryServed,
      payment: customer.payment,
      changeFor: customer.payment === "CASH" ? customer.changeFor : null,
      total: totals.total,
    });
  const errors: CheckoutErrors = tried ? checkout() : {};
  const paused = !store.acceptingOrders;
  const closed = closedByHours(store);

  async function send() {
    if (sending) return;
    setTried(true);
    const errs = checkout();
    const first = (["items", "mode", "name", "phone", "address", "neighborhood", "payment", "changeFor"] as const).find((k) => errs[k]);
    if (first) {
      const el = bodyRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector<HTMLElement>("input,button")?.focus({ preventScroll: true });
      return;
    }
    if (paused) {
      toast.error("A loja pausou os pedidos pelo app agora. Tente daqui a pouco.");
      return;
    }
    if (closed) {
      toast.error(`A loja está fechada agora. ${store.openLabel}. Seu carrinho fica guardado.`);
      return;
    }
    if (!idemKey.current) idemKey.current = newKey();
    // a mensagem usa os itens como estão agora (antes de limpar a sacola)
    const draft = { lines, totals, mode, payment: customer.payment, changeFor: customer.payment === "CASH" ? customer.changeFor : null };
    setSending(true);
    try {
      const res = await placeOrder({
        idemKey: idemKey.current,
        storeId: store.id,
        lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note, options: l.options ?? [] })),
        mode,
        coupon: ctx.cart?.coupon ?? null,
        neighborhood: mode === "DELIVERY" ? parts.neighborhood : "",
        customer: { name: customer.name, phone: customer.phone, address: customer.address, reference: customer.reference },
        payment: customer.payment,
        changeFor: draft.changeFor,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      idemKey.current = "";
      rememberOrder({
        id: res.orderId,
        token: res.token,
        number: res.number,
        storeName: store.name,
        storeSlug: store.slug,
        total: res.total,
        createdAt: Date.now(),
      });
      const href = trackingHref({ id: res.orderId, token: res.token });
      const message = buildOrderMessage({
        storeName: store.name,
        lines: draft.lines,
        totals: draft.totals,
        mode: draft.mode,
        customer: { name: customer.name, address: customer.address, reference: customer.reference },
        payment: draft.payment,
        changeFor: draft.changeFor,
        storeClosed: closed,
        placed: { number: orderNumber(res.number), url: `${window.location.origin}${href}` },
      });
      setPlaced({ number: res.number, href, whatsapp: whatsappLink(store.whatsapp, message) });
      ctx.clear();
    } catch {
      toast.error("Sem conexão. Confira a internet e toque em “Fazer pedido” de novo.");
    } finally {
      setSending(false);
    }
  }

  if (placed) return <PlacedView titleId={titleId} placed={placed} />;

  if (!lines.length) {
    return (
      <>
        <SheetHeader title="Sua sacola" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
        <div className="grid justify-items-center gap-2 px-6 pb-10 pt-10 text-center">
          <span className="relative mb-2 grid size-20 place-items-center rounded-full bg-sunken">
            <ShoppingBag className="size-9 text-fg-3" strokeWidth={2} />
            <i className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full bg-coral text-[13px] font-bold text-white">0</i>
          </span>
          <p className="text-[18px] font-semibold text-ink">Sua sacola está vazia</p>
          <p className="max-w-[280px] text-[14px] text-fg-2">Escolha algo gostoso no cardápio e toque em “Adicionar”.</p>
          <button
            type="button"
            onClick={closeCart}
            className="mt-4 h-11 rounded-[8px] px-6 text-[14px] font-semibold bg-coral text-white transition-colors hover:brightness-95"
          >
            Ver cardápio
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <SheetHeader title="Sua sacola" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      <div ref={bodyRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
        {closed && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-[#F1EAFD] p-3.5 text-[13.5px] leading-snug text-fg">
            <Moon className="mt-px size-4 shrink-0 text-lavender" />
            <span>
              <b className="font-semibold text-ink">Loja fechada agora.</b> {store.openLabel}. Monte a sacola e envie quando ela
              abrir: o carrinho fica guardado.
            </span>
          </p>
        )}

        {paused && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-[#FFF4DB] p-3.5 text-[13.5px] leading-snug text-fg">
            <PauseCircle className="mt-px size-4 shrink-0 text-[#b7791f]" />
            <span>
              <b className="font-semibold text-ink">Pedidos pausados</b> — a {store.name} pausou os pedidos pelo app por agora.
              Você pode montar a sacola e enviar quando voltar.
            </span>
          </p>
        )}

        {/* ITENS */}
        <Block field="items" error={errors.items}>
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <CartLineRow
                key={l.key}
                line={l}
                product={productsById.get(l.productId)}
                color={store.brandColor}
                onQty={(q) => ctx.setQty(l.key, q)}
                onNote={(n) => ctx.setNote(l.key, n)}
              />
            ))}
          </ul>
          <button
            type="button"
            onClick={closeCart}
            className="mt-1 inline-flex h-10 items-center gap-1.5 px-0.5 text-[14px] font-semibold text-coral hover:underline"
          >
            <Plus className="size-4" /> Adicionar mais itens
          </button>
        </Block>

        {/* ENTREGA / RETIRADA */}
        <Block title="Como você quer receber?" field="mode" error={errors.mode}>
          {modes.length ? (
            <div className={cn("grid gap-2", modes.length > 1 && "grid-cols-2")} role="radiogroup" aria-label="Entrega ou retirada">
              {modes.map((m) => (
                <ModeCard key={m} m={m} active={mode === m} onSelect={() => ctx.setMode(m)} />
              ))}
            </div>
          ) : (
            <p className="rounded-[14px] bg-sunken p-3.5 text-[13.5px] text-fg-2">Combine a entrega ou retirada direto com a loja.</p>
          )}
        </Block>

        {/* CUPOM */}
        <CouponBlock />

        {/* DADOS */}
        <Block title={mode === "DELIVERY" ? "Seus dados e endereço" : "Seus dados"}>
          <div className="grid gap-3">
            <TextField
              field="name"
              label="Seu nome"
              value={customer.name}
              onChange={(v) => setCustomer({ name: v })}
              placeholder="Como devemos te chamar?"
              autoComplete="name"
              error={errors.name}
              maxLength={80}
            />
            <TextField
              field="phone"
              label="Seu WhatsApp"
              value={customer.phone}
              onChange={(v) => setCustomer({ phone: v.replace(/[^\d()\s+-]/g, "").slice(0, 20) })}
              placeholder="(18) 99876-5432"
              autoComplete="tel-national"
              inputMode="tel"
              error={errors.phone}
              maxLength={20}
            />
            {mode === "DELIVERY" && (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_96px] items-start gap-2.5">
                  <TextField
                    field="address"
                    label="Rua"
                    value={parts.street}
                    onChange={(v) => setPart("street", v)}
                    placeholder="Ex.: Rua Tiradentes"
                    autoComplete="address-line1"
                    error={errors.address}
                    maxLength={120}
                  />
                  <TextField
                    field="number"
                    label="Número"
                    value={parts.number}
                    onChange={(v) => setPart("number", v)}
                    placeholder="s/n"
                    inputMode="numeric"
                    maxLength={12}
                  />
                </div>
                <NeighborhoodField value={parts.neighborhood} onChange={(v) => setPart("neighborhood", v)} error={errors.neighborhood} />
                <TextField
                  field="reference"
                  label="Complemento / referência (opcional)"
                  value={parts.reference}
                  onChange={(v) => setPart("reference", v)}
                  placeholder="Ex.: casa azul, próximo à praça"
                  maxLength={140}
                />
              </>
            )}
            <p className="text-[12.5px] text-fg-2">Guardamos esses dados só neste aparelho para o próximo pedido.</p>
          </div>
        </Block>

        {/* PAGAMENTO */}
        <Block title="Pagamento" field="payment" error={errors.payment} hint="Pago direto para a loja, na entrega ou retirada.">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Forma de pagamento">
            {PAYMENTS.map((p) => {
              const active = customer.payment === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCustomer({ payment: p.id })}
                  className={cn(
                    "flex h-[68px] flex-col items-center justify-center gap-1 rounded-[8px] border text-[13.5px] font-medium transition-[background-color,border-color,transform] duration-200 active:scale-[.97]",
                    active ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-card text-fg hover:border-fg-3/60",
                  )}
                >
                  <p.icon className="size-[18px]" />
                  {p.label}
                  {p.id === "CARD" && (
                    <span className={cn("-mt-1 text-[10.5px] font-medium", active ? "text-coral/75" : "text-fg-2")}>
                      {mode === "PICKUP" ? "na retirada" : "na entrega"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {customer.payment === "CASH" && (
            <div data-field="changeFor" className="mt-3 rounded-[14px] bg-sunken p-3.5">
              <label className="text-[13px] font-medium text-fg-2" htmlFor="rs-change">
                Troco para quanto?
              </label>
              <div className="mt-2 flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-fg-3">R$</span>
                  <input
                    id="rs-change"
                    inputMode="decimal"
                    value={changeText}
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^\d,.]/g, "").slice(0, 10);
                      setChangeText(v);
                      setCustomer({ changeFor: parseMoney(v) || null });
                    }}
                    placeholder="100,00"
                    aria-invalid={Boolean(errors.changeFor)}
                    className="h-11 w-full rounded-[18px] bg-card shadow-float pl-10 pr-3 text-[15px] tabular-nums text-ink outline-none focus:ring-[1.5px] focus:ring-ink aria-[invalid=true]:border-danger"
                  />
                </div>
                <button
                  type="button"
                  aria-pressed={!customer.changeFor}
                  onClick={() => {
                    setChangeText("");
                    setCustomer({ changeFor: null });
                  }}
                  className={cn(
                    "h-11 shrink-0 rounded-[8px] border px-3.5 text-[13px] font-semibold transition-colors",
                    !customer.changeFor ? "border-mint bg-mint-soft text-mint" : "border-line-2 bg-card text-fg-2 hover:bg-hover",
                  )}
                >
                  Sem troco
                </button>
              </div>
              {errors.changeFor && <p className="mt-1.5 text-xs text-danger">{errors.changeFor}</p>}
            </div>
          )}
        </Block>

        {/* TOTAIS */}
        <div className="mt-6 rounded-[14px] bg-sunken p-4">
          <TotalsList totals={totals} mode={mode} />
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-fg-2">
          O pedido chega na hora no painel da {store.name} e você acompanha cada etapa por aqui. Ao enviar, você concorda
          com os <Link href="/termos" className="underline">termos de uso</Link> e a{" "}
          <Link href="/privacidade" className="underline">política de privacidade</Link>.
        </p>
      </div>

      {/* ENVIAR */}
      <div className="shrink-0 border-t border-line bg-card px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={send}
          disabled={sending}
          aria-busy={sending}
          className={cn(
            "flex h-[52px] w-full items-center justify-between gap-3 rounded-full px-5 text-[15px] font-semibold transition-colors active:scale-[.99] disabled:cursor-wait",
            paused ? "bg-raised text-fg-2" : "bg-coral text-white hover:brightness-95",
          )}
        >
          <span className="inline-flex items-center gap-2">
            {sending ? <Loader2 className="size-5 animate-spin" /> : <ShoppingBag className="size-5" />}
            {sending ? "Enviando pedido…" : paused ? "Pedidos pausados" : "Fazer pedido"}
          </span>
          <span className="tabular-nums">{money(totals.total)}</span>
        </button>
      </div>
    </>
  );
}

function Block({
  title,
  field,
  error,
  hint,
  children,
}: {
  title?: string;
  field?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section data-field={field} className="mt-6 first:mt-4">
      {title && (
        <div className="mb-3">
          <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
          {hint && <p className="text-[13px] text-fg-2">{hint}</p>}
        </div>
      )}
      {children}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </section>
  );
}

function ModeCard({ m, active, onSelect }: { m: FulfillmentMode; active: boolean; onSelect: () => void }) {
  const { store, neighborhood, deliveryServed, quoteFee, feeRange } = useStorePage();
  const delivery = m === "DELIVERY";
  const Icon = delivery ? Bike : StoreIcon;
  const zoned = store.deliveryZones.length > 0;
  const fee = !zoned ? store.deliveryFee : neighborhood && deliveryServed ? quoteFee : undefined;
  const feeText =
    fee !== undefined ? deliveryFeeText(fee) : neighborhood ? `Não entrega em ${neighborhood}` : feeRangeText(feeRange);
  const sub = delivery
    ? [deliveryTime(store), feeText].filter(Boolean).join(" · ")
    : store.address
      ? store.address
      : "Sem taxa, no balcão";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        "relative flex min-w-0 items-start gap-2.5 rounded-[8px] border p-3.5 text-left transition-[background-color,border-color,transform] duration-200 active:scale-[.98]",
        active ? "border-coral bg-coral-soft" : "border-line-2 bg-card hover:border-fg-3/60",
      )}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", active ? "bg-coral text-white" : "bg-sunken text-fg-2")}>
        <Icon className="size-[18px]" />
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="text-[14px] font-semibold text-ink">{delivery ? "Entrega" : "Retirada"}</b>
        <span className={cn("mt-0.5 line-clamp-2 pr-4 text-[12px] leading-snug", delivery && fee === 0 ? "text-mint" : "text-fg-2")}>
          {sub}
        </span>
      </span>
      <i
        className={cn(
          "absolute right-3 top-3 grid size-4 place-items-center rounded-full border-[1.5px]",
          active ? "border-coral bg-coral" : "border-line-2",
        )}
      >
        {active && <Check className="size-2.5 text-white" strokeWidth={4} />}
      </i>
    </button>
  );
}

function CouponBlock() {
  const { coupons, coupon, totals, applyCoupon, removeCoupon, store } = useStorePage();
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const r = totals.coupon;

  function apply(c: string, couponId?: string) {
    const res = applyCoupon(c);
    setMsg(res.ok ? null : res.message);
    if (res.ok) {
      setCode("");
      if (couponId) track({ storeId: store.id, type: "COUPON_COPY", source: store.source, refId: couponId });
    }
  }

  return (
    <Block title="Cupom de desconto">
      {coupon ? (
        <div
          className={cn(
            "flex items-center gap-3 rounded-[8px] border p-3",
            r?.valid ? "border-mint bg-mint-soft" : "border-amber bg-[#FFF5D6]",
          )}
        >
          <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", r?.valid ? "bg-mint text-white" : "bg-amber text-ink")}>
            <TicketPercent className="size-[18px]" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[14px] font-semibold text-ink">
              <span className="tracking-[.03em]">{coupon.code}</span>
              <span className="text-fg-2"> · {couponHeadline(coupon)}</span>
            </p>
            <p className={cn("mt-0.5 text-[12px]", r?.valid ? "text-mint" : "text-[#8A6200]")}>
              {r?.valid
                ? r.discount > 0
                  ? `Você economiza ${money(r.discount)}`
                  : r.deliveryDiscount > 0
                    ? "Entrega grátis aplicada"
                    : r.gift
                      ? `Brinde: ${r.gift}`
                      : "Cupom aplicado"
                : r?.reason}
            </p>
          </div>
          <button
            type="button"
            onClick={removeCoupon}
            aria-label="Remover cupom"
            className="grid size-8 shrink-0 place-items-center rounded-full text-coral hover:bg-coral-soft"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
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
              className="h-11 shrink-0 rounded-full bg-ink px-5 text-[14px] font-semibold text-white transition-[background-color,color,transform] hover:bg-ink/90 active:scale-[.97] disabled:bg-sunken disabled:text-fg-3 disabled:active:scale-100"
            >
              Aplicar
            </button>
          </form>
          {msg && <p className="mt-2 text-xs text-danger">{msg}</p>}
          {coupons.length > 0 && (
            <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
              {coupons.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => apply(c.code, c.id)}
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-mint-soft pl-2.5 pr-3 text-[13px] text-mint transition-colors hover:bg-[#d9efe1]"
                >
                  <TicketPercent className="size-4" />
                  <b className="font-semibold">{c.code}</b>
                  <span className="text-fg-2">{couponHeadline(c)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Block>
  );
}

function TextField({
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
      <label htmlFor={id} className="text-[13.5px] font-medium text-fg">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className="h-12 w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger"
        {...props}
      />
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Bairro da entrega: lista da cidade (com a taxa de cada um quando a loja cobra por bairro) */
function NeighborhoodField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const { store } = useStorePage();
  const id = useId();
  const list = store.cityNeighborhoods;
  const zoned = store.deliveryZones.length > 0;
  const rules = { deliveryFee: store.deliveryFee, deliveryZones: store.deliveryZones, deliveryZonesOnly: store.deliveryZonesOnly };
  // o bairro salvo pode ter vindo do GPS com outra grafia ("vila nova")
  const match = list.find((n) => hoodKey(n) === hoodKey(value));
  const label = (n: string) => {
    if (!zoned) return n;
    const q = deliveryQuote(rules, n);
    return !q.served ? `${n} · não entrega` : q.fee == null ? n : `${n} · ${q.fee === 0 ? "grátis" : money(q.fee)}`;
  };
  if (!list.length)
    return (
      <TextField field="neighborhood" label="Bairro" value={value} onChange={onChange} placeholder="Ex.: Centro" error={error} maxLength={60} />
    );
  return (
    <div data-field="neighborhood" className="grid gap-1.5">
      <label htmlFor={id} className="text-[13.5px] font-medium text-fg">
        Bairro
      </label>
      <select
        id={id}
        value={match ?? ""}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        className="h-12 w-full min-w-0 appearance-none rounded-[14px] border border-line-2 bg-card bg-[right_14px_center] bg-no-repeat px-3.5 pr-10 text-[15px] text-ink outline-none transition-colors focus:border-ink focus:ring-4 focus:ring-ink/[.06] aria-[invalid=true]:border-danger"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%236f6d69' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        }}
      >
        <option value="" disabled>
          {value && !match ? `${value} (escolha da lista)` : "Escolha o bairro"}
        </option>
        {list.map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

type Placed = { number: number; href: string; whatsapp: string | null };

function newKey() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
}

function PlacedView({ titleId, placed }: { titleId: string; placed: Placed }) {
  const { store, closeCart } = useStorePage();
  return (
    <>
      <SheetHeader title="Pedido enviado!" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      <div className="grid justify-items-center gap-2 px-6 pb-8 pt-8 text-center">
        <span className="pop-in mb-2 grid size-20 place-items-center rounded-full bg-mint text-white">
          <Check className="size-10" strokeWidth={2.6} />
        </span>
        <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {orderNumber(placed.number)}</p>
        <p className="text-[21px] font-semibold tracking-[-0.02em] text-ink">A {store.name} já recebeu</p>
        <p className="max-w-[340px] text-[13.5px] leading-relaxed text-fg-2">
          Assim que a loja aceitar, você vê aqui o tempo de preparo e quando sair para entrega ou ficar pronto.
        </p>
        <div className="mt-5 grid w-full max-w-[360px] gap-2">
          <Link
            href={placed.href}
            onClick={closeCart}
            className="grid h-12 place-items-center rounded-full bg-ink text-[15px] font-semibold text-white transition-[filter] hover:brightness-110"
          >
            Acompanhar pedido
          </Link>
          {placed.whatsapp && (
            <a
              href={placed.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "order" })}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-card text-[14.5px] font-semibold text-ink shadow-float transition-colors hover:bg-hover"
            >
              <WhatsAppIcon className="size-5 text-[#25D366]" /> Avisar a loja no WhatsApp
            </a>
          )}
          <p className="mt-1 text-[12.5px] text-fg-3">O link do pedido também fica salvo em Meus pedidos.</p>
        </div>
      </div>
    </>
  );
}

