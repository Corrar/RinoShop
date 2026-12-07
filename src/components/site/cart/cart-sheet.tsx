"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { saveOrder, type SaveOrderResult } from "@/app/(site)/loja/[slug]/actions";
import {
  Banknote,
  Bike,
  Check,
  CreditCard,
  ExternalLink,
  Moon,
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
import { CartLineRow, TotalsList, deliveryFeeText, deliveryTime } from "./cart-ui";

/* ==========================================================================
   Sacola: itens, entrega/retirada, cupom, dados, pagamento, totais e
   "Enviar pedido pelo WhatsApp".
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
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [saved, setSaved] = useState<SaveOrderResult | "saving" | null>(null);
  const [changeText, setChangeText] = useState(() => centsToInput(customer.changeFor));
  const bodyRef = useRef<HTMLDivElement>(null);

  const errors: CheckoutErrors = tried
    ? validateCheckout({
        lines,
        modes,
        mode,
        name: customer.name,
        address: customer.address,
        payment: customer.payment,
        changeFor: customer.payment === "CASH" ? customer.changeFor : null,
        total: totals.total,
      })
    : {};

  function send() {
    setTried(true);
    const errs = validateCheckout({
      lines,
      modes,
      mode,
      name: customer.name,
      address: customer.address,
      payment: customer.payment,
      changeFor: customer.payment === "CASH" ? customer.changeFor : null,
      total: totals.total,
    });
    const first = (["items", "mode", "name", "address", "payment", "changeFor"] as const).find((k) => errs[k]);
    if (first) {
      const el = bodyRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector<HTMLElement>("input,button")?.focus({ preventScroll: true });
      return;
    }
    const message = buildOrderMessage({
      storeName: store.name,
      lines,
      totals,
      mode,
      customer: { name: customer.name, address: customer.address, reference: customer.reference },
      payment: customer.payment,
      changeFor: customer.payment === "CASH" ? customer.changeFor : null,
      storeClosed: !store.open,
    });
    const url = whatsappLink(store.whatsapp, message);
    if (!url) {
      toast.error("Esta loja ainda não informou o WhatsApp. Ligue ou visite a loja para fazer o pedido.");
      return;
    }
    track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "cart" });
    // cada produto do pedido conta para o "Top 10 mais pedidos"
    for (const productId of [...new Set(lines.map((l) => l.productId))].slice(0, 20)) {
      track({ storeId: store.id, type: "PRODUCT_ORDER", source: store.source, refId: productId });
    }
    // histórico "Meus pedidos" (quem está logado); falha aqui nunca impede o pedido
    setSaved("saving");
    saveOrder({
      storeId: store.id,
      lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note })),
      mode,
      coupon: ctx.cart?.coupon ?? null,
    })
      .then(setSaved)
      .catch(() => setSaved({ ok: false, message: "Sem conexão: este pedido não foi salvo no histórico." }));
    const w = window.open(url, "_blank");
    if (w) w.opener = null;
    else window.location.href = url;
    setSent(url);
  }

  if (sent) return <SentView titleId={titleId} url={sent} saved={saved} onBack={() => setSent(null)} />;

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
            className="mt-4 h-11 rounded-[8px] px-6 text-[14px] font-semibold bg-coral text-white transition-colors hover:bg-[#d01a27]"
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
        {!store.open && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[8px] bg-[#F1EAFD] p-3.5 text-[13.5px] leading-snug text-fg">
            <Moon className="mt-px size-4 shrink-0 text-lavender" />
            <span>
              <b className="font-semibold text-ink">Loja fechada agora</b> — o pedido será respondido quando abrir.{" "}
              <span className="text-fg-2">{store.openLabel}.</span>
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
            <p className="rounded-[8px] bg-sunken p-3.5 text-[13.5px] text-fg-2">Combine a entrega ou retirada direto com a loja.</p>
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
            {mode === "DELIVERY" && (
              <>
                <TextField
                  field="address"
                  label="Endereço de entrega"
                  value={customer.address}
                  onChange={(v) => setCustomer({ address: v })}
                  placeholder="Rua, número e bairro"
                  autoComplete="street-address"
                  error={errors.address}
                  maxLength={200}
                />
                <TextField
                  field="reference"
                  label="Complemento / referência (opcional)"
                  value={customer.reference}
                  onChange={(v) => setCustomer({ reference: v })}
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
            <div data-field="changeFor" className="mt-3 rounded-[8px] bg-sunken p-3.5">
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
                    className="h-11 w-full rounded-[8px] border border-line-2 bg-card pl-10 pr-3 text-[15px] tabular-nums text-ink outline-none focus:border-fg-3 aria-[invalid=true]:border-danger"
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
        <div className="mt-6 rounded-[8px] bg-sunken p-4">
          <TotalsList totals={totals} mode={mode} />
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-fg-2">
          Seu pedido vai pronto para o WhatsApp da {store.name}. A loja confirma valores, tempo e pagamento por lá.
        </p>
      </div>

      {/* ENVIAR */}
      <div className="shrink-0 border-t border-line bg-card px-4 py-3 sm:px-5">
        <button
          type="button"
          onClick={send}
          className="flex h-[52px] w-full items-center justify-between gap-3 rounded-[8px] px-4 text-[15px] font-semibold active:scale-[.99] bg-coral text-white transition-colors hover:bg-[#d01a27]"
        >
          <span className="inline-flex items-center gap-2">
            <WhatsAppIcon className="size-5" /> Enviar pedido pelo WhatsApp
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
  const { store } = useStorePage();
  const delivery = m === "DELIVERY";
  const Icon = delivery ? Bike : StoreIcon;
  const sub = delivery
    ? [deliveryTime(store), deliveryFeeText(store.deliveryFee)].filter(Boolean).join(" · ")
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
        <span className={cn("mt-0.5 line-clamp-2 pr-4 text-[12px] leading-snug", delivery && store.deliveryFee === 0 ? "text-mint" : "text-fg-2")}>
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
              className="h-11 min-w-0 flex-1 rounded-[8px] border border-line-2 bg-card px-3.5 text-[14px] uppercase tracking-[.03em] text-ink outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-fg-3 focus:border-fg-3"
            />
            <button
              type="submit"
              disabled={!code.trim()}
              className="h-11 shrink-0 rounded-[8px] px-5 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft disabled:text-fg-3 disabled:hover:bg-transparent"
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
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[6px] bg-mint-soft pl-2.5 pr-3 text-[13px] text-mint transition-colors hover:bg-[#d9efe1]"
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
        className="h-12 w-full min-w-0 rounded-[8px] border border-line-2 bg-card px-3.5 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-fg-3 aria-[invalid=true]:border-danger"
        {...props}
      />
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function SavedNote({ saved, slug }: { saved: SaveOrderResult | "saving" | null; slug: string }) {
  if (!saved) return null;
  if (saved === "saving") return <p className="mt-3 text-[13px] text-fg-3">Salvando em Meus pedidos…</p>;
  if (saved.ok)
    return (
      <Link href="/pedidos" className="pop-in mt-3 inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1.5 text-[13px] font-medium text-mint">
        <Check className="size-4" strokeWidth={2.6} /> Salvo em Meus pedidos
      </Link>
    );
  if (saved.guest)
    return (
      <p className="mt-3 max-w-[320px] text-[13px] text-fg-2">
        <Link href={`/entrar?next=${encodeURIComponent(`/loja/${slug}`)}`} className="font-semibold text-coral hover:underline">
          Entre na sua conta
        </Link>{" "}
        para guardar seus pedidos e pedir de novo com um toque.
      </p>
    );
  return <p className="mt-3 max-w-[320px] text-[13px] text-danger">{saved.message ?? "Este pedido não foi salvo no histórico."}</p>;
}

function SentView({
  titleId,
  url,
  saved,
  onBack,
}: {
  titleId: string;
  url: string;
  saved: SaveOrderResult | "saving" | null;
  onBack: () => void;
}) {
  const { store, clear, closeCart, toast } = useStorePage();
  return (
    <>
      <SheetHeader title="Pedido pronto!" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      <div className="grid justify-items-center gap-2 px-6 pb-8 pt-8 text-center">
        <span className="mb-2 grid size-20 place-items-center rounded-full bg-[#25D366] text-white">
          <WhatsAppIcon className="size-10" />
        </span>
        <p className="text-[20px] font-semibold text-ink">Agora é só enviar no WhatsApp</p>
        <p className="max-w-[340px] text-[13.5px] leading-relaxed text-fg-2">
          Abrimos a conversa com a {store.name} com o pedido já escrito. Confira e toque em enviar — a loja confirma por lá.
        </p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center gap-1.5 text-[14px] font-semibold text-coral hover:underline"
        >
          Não abriu? Abrir o WhatsApp de novo <ExternalLink className="size-3.5" />
        </a>
        <SavedNote saved={saved} slug={store.slug} />
        <div className="mt-6 grid w-full max-w-[360px] gap-2">
          <button
            type="button"
            onClick={() => {
              clear();
              closeCart();
              toast("Sacola limpa", "info");
            }}
            className="h-12 rounded-[8px] text-[15px] font-semibold bg-coral text-white transition-colors hover:bg-[#d01a27]"
          >
            Limpar sacola
          </button>
          <button
            type="button"
            onClick={onBack}
            className="h-12 rounded-[8px] text-[15px] font-semibold text-coral hover:bg-coral-soft"
          >
            Manter itens na sacola
          </button>
        </div>
      </div>
    </>
  );
}
