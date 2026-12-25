"use client";

import { CART_OPEN_PARAM } from "@/lib/cart-reminder-rules";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast as toastAll } from "@/components/ui/toast";
import { cartLanded } from "./fly-to-cart";
import {
  addLine,
  computeTotals,
  deliveryFeeRange,
  deliveryQuote,
  findCoupon,
  isUsedCoupon,
  removeSent,
  resolveLines,
  resolveOptions,
  setLineNote,
  setLineQty,
  subtotalOf,
  type CartLine,
  type CartTotals,
  type FulfillmentMode,
  type StoredLine,
} from "@/lib/cart";
import type { MenuProduct, StoreBasics, StoreCoupon } from "@/components/site/store/types";
import { rewardFor, type RewardStatus } from "@/lib/loyalty";
import {
  activeCartStore,
  cartStore,
  customerStore,
  type CustomerPrefs,
  type StoredCart,
} from "./cart-storage";
import { useLocalStore } from "./local-store";
import { openState } from "@/lib/hours";
import { onSaleAt } from "@/lib/sale-hours";
import { addressStore } from "../address-store";
import { track } from "@/components/site/track";
import { QUOTE_OPEN_PARAM } from "@/components/site/quote/quote-form";

/* ==========================================================================
   Estado da página da loja: sacola (localStorage por loja), dados do cliente,
   e quais sheets estão abertos (produto, sacola, informações).
   ========================================================================== */

type ItemInput = { productId: string; qty: number; note: string; options?: string[]; answers?: Record<string, string> };
type Conflict = {
  items: ItemInput[];
  /** "Pedir de novo": a sacola desta loja é trocada pelos itens do pedido */
  reorder: boolean;
  otherStoreId: string;
  otherName: string;
};
/** Pedido antigo a repetir (vem de /pedidos → "Pedir de novo") */
export type ReorderInput = { orderId: string; lines: ItemInput[] };
/** quiet: só para leitor de tela (o item voando até a sacola já mostra) */
export type Toast = { id: number; text: string; tone: "ok" | "info"; quiet?: boolean };

type Ctx = {
  store: StoreBasics;
  /** sacola ativa (toda loja visível recebe pedidos pelo app) */
  enabled: boolean;
  products: MenuProduct[];
  productsById: Map<string, MenuProduct>;
  coupons: StoreCoupon[];
  cart: StoredCart | null;
  lines: CartLine[];
  qtyByProduct: Map<string, number>;
  modes: FulfillmentMode[];
  mode: FulfillmentMode | null;
  coupon: StoreCoupon | null;
  /**
   * prêmio do cartão fidelidade: tem para usar? está ligado? `status` diz se ele vale nesta sacola
   * (NEEDS_PRODUCT = falta o produto do prêmio; UNAVAILABLE = produto sumiu). `applied` = ligado e valendo
   * (só então vai no pedido e tira o cupom). `saves` = quanto desconta nesta sacola.
   */
  reward: { available: boolean; on: boolean; setOn: (on: boolean) => void; status: RewardStatus | null; applied: boolean; saves: number };
  totals: CartTotals;
  /** bairro do endereço salvo no aparelho */
  neighborhood: string;
  /** false = a loja não entrega no bairro escolhido */
  deliveryServed: boolean;
  /** taxa para o bairro salvo (ou a taxa única da loja) */
  quoteFee: number | null;
  /** menor/maior taxa (loja que cobra por bairro) */
  feeRange: { min: number | null; max: number | null };
  customer: CustomerPrefs;
  setCustomer: (patch: Partial<CustomerPrefs>) => void;
  /** quiet: o item vai voar até a sacola (sem aviso visível; a sacola avisa quando ele chega) */
  add: (
    productId: string,
    qty: number,
    note?: string,
    options?: string[],
    answers?: Record<string, string>,
    quiet?: boolean,
  ) => boolean;
  setQty: (key: string, qty: number) => void;
  setNote: (key: string, note: string) => void;
  /** o pedido chegou: tira da sacola o que foi nele (itens e cupom de quando foi enviado) */
  clearSent: (sent: StoredCart | null) => void;
  setMode: (mode: FulfillmentMode) => void;
  applyCoupon: (code: string) => { ok: boolean; message: string };
  removeCoupon: () => void;
  conflict: Conflict | null;
  resolveConflict: (replace: boolean) => void;
  productId: string | null;
  openProduct: (id: string) => void;
  closeProduct: () => void;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  infoOpen: boolean;
  openInfo: () => void;
  closeInfo: () => void;
  /** folha "Pedir orçamento" */
  quoteOpen: boolean;
  openQuote: () => void;
  closeQuote: () => void;
  toasts: Toast[];
  toast: (text: string, tone?: Toast["tone"], quiet?: boolean) => void;
  /** muda a cada item adicionado (anima a barra da sacola) */
  bump: number;
};

/** O endereço veio com este parâmetro? Tira dele: recarregar ou voltar não abre a folha de novo */
function takeParam(name: string): boolean {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(name)) return false;
  url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  return true;
}

const StoreContext = createContext<Ctx | null>(null);

export function useStorePage() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStorePage fora do StorePageProvider");
  return ctx;
}

export function StorePageProvider({
  store: initialStore,
  products: initialProducts,
  coupons,
  reorder,
  children,
}: {
  store: StoreBasics;
  products: MenuProduct[];
  coupons: StoreCoupon[];
  reorder?: ReorderInput | null;
  children: ReactNode;
}) {
  // aberta/fechada vem do servidor na hora do render; com a página parada no celular,
  // recalcula a cada minuto (senão a sacola segue "aberta" depois de fechar e vice-versa)
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (initialStore.openingHours === undefined && !initialProducts.some((p) => p.windows.length)) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [initialStore.openingHours, initialProducts]);
  const store = useMemo(() => {
    if (now == null || initialStore.openingHours === undefined) return initialStore;
    const s = openState(initialStore.openingHours, new Date(now), initialStore.tz);
    return s.open === initialStore.open && s.label === initialStore.openLabel
      ? initialStore
      : { ...initialStore, open: s.open, openLabel: s.label };
  }, [initialStore, now]);
  // o mesmo para o produto com dia ou horário de venda (só troca a lista quando algum vira)
  const flip = useMemo(
    () => (now == null ? "" : initialProducts.filter((p) => p.windows.length && !onSaleAt(p.windows, new Date(now), initialStore.tz) !== p.offHours).map((p) => p.id).join(" ")),
    [initialProducts, now, initialStore.tz],
  );
  const products = useMemo(() => {
    const ids = new Set(flip.split(" "));
    return flip ? initialProducts.map((p) => (ids.has(p.id) ? { ...p, offHours: !p.offHours } : p)) : initialProducts;
  }, [initialProducts, flip]);
  const enabled = true;
  const cs = cartStore(store.id);
  const cart = useLocalStore(cs);
  const customer = useLocalStore(customerStore);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const lines = useMemo(() => resolveLines(cart?.lines ?? [], productsById), [cart, productsById]);
  const qtyByProduct = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
    return m;
  }, [lines]);

  const modes = useMemo(() => {
    const m: FulfillmentMode[] = [];
    if (store.deliveryAvailable) m.push("DELIVERY");
    if (store.pickupAvailable) m.push("PICKUP");
    return m;
  }, [store.deliveryAvailable, store.pickupAvailable]);
  const mode = cart?.mode && modes.includes(cart.mode) ? cart.mode : (modes[0] ?? null);
  const coupon = findCoupon(coupons, cart?.coupon);
  const address = useLocalStore(addressStore);
  const neighborhood = address.neighborhood;
  const rules = useMemo(
    () => ({ deliveryFee: store.deliveryFee, deliveryZones: store.deliveryZones, deliveryZonesOnly: store.deliveryZonesOnly }),
    [store.deliveryFee, store.deliveryZones, store.deliveryZonesOnly],
  );
  const quote = useMemo(() => deliveryQuote(rules, neighborhood), [rules, neighborhood]);
  const feeRange = useMemo(() => deliveryFeeRange(rules), [rules]);
  // prêmio guardado no cartão: vem ligado (é o melhor desconto na maioria dos pedidos)
  const loyalty = store.loyalty;
  const rewardAvailable = Boolean(loyalty && !loyalty.isOwner && (loyalty.card?.rewards ?? 0) > 0);
  const [rewardOn, setRewardOn] = useState(true);
  const useReward = rewardAvailable && rewardOn;
  const prize = useMemo(
    () =>
      rewardAvailable && loyalty
        ? rewardFor(loyalty.rules, { subtotal: subtotalOf(lines), productIds: lines.map((l) => l.productId) }, loyalty.rewardProduct)
        : null,
    [rewardAvailable, loyalty, lines],
  );
  const rewardApplied = useReward && prize?.status === "OK";
  const reward = useMemo(
    () => ({
      available: rewardAvailable,
      on: useReward,
      setOn: setRewardOn,
      status: prize?.status ?? null,
      applied: rewardApplied,
      saves: prize?.discount ?? 0,
    }),
    [rewardAvailable, useReward, prize, rewardApplied],
  );
  const totals = useMemo(
    () =>
      computeTotals({
        lines,
        mode,
        deliveryFee: quote.fee,
        coupon,
        reward: rewardApplied && loyalty ? { rules: loyalty.rules, product: loyalty.rewardProduct } : null,
        guest: store.loggedIn === false,
        returning: store.returning === true,
        usedCoupons: store.usedCoupons,
      }),
    [lines, mode, quote.fee, coupon, rewardApplied, loyalty, store.loggedIn, store.returning, store.usedCoupons],
  );

  const write = useCallback(
    (fn: (c: StoredCart) => StoredCart) => {
      cs.set((prev) => {
        const base: StoredCart = prev ?? {
          v: 1,
          storeId: store.id,
          storeName: store.name,
          storeSlug: store.slug,
          lines: [],
          coupon: null,
          mode: null,
          updatedAt: 0,
        };
        const next = fn(base);
        return { ...next, storeName: store.name, storeSlug: store.slug, updatedAt: Date.now() };
      });
      const now = cs.get();
      if (now?.lines.length) {
        if (activeCartStore.get() !== store.id) activeCartStore.set(store.id);
      } else if (activeCartStore.get() === store.id) {
        activeCartStore.remove();
      }
    },
    [cs, store.id, store.name, store.slug],
  );

  /* ------------------------------- toasts ------------------------------- */
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const toast = useCallback((text: string, tone: Toast["tone"] = "ok", quiet = false) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone, quiet }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  /* ---------- itens/cupom que saíram do cardápio: limpa e avisa ---------- */
  useEffect(() => {
    if (!cart) return;
    const valid = (l: StoredLine) => {
      const p = productsById.get(l.productId);
      return Boolean(p?.available) && resolveOptions(p!.options, l.options).ok;
    };
    const stale = cart.lines.filter((l) => !valid(l));
    const couponGone = Boolean(cart.coupon) && !findCoupon(coupons, cart.coupon);
    if (!stale.length && !couponGone) return;
    write((c) => ({
      ...c,
      lines: c.lines.filter(valid),
      coupon: couponGone ? null : c.coupon,
    }));
    const msgs: string[] = [];
    if (stale.length)
      msgs.push(
        stale.length === 1
          ? "1 item saiu da sacola porque não está mais disponível como antes."
          : `${stale.length} itens saíram da sacola porque não estão mais disponíveis como antes.`,
      );
    if (couponGone) msgs.push(`O cupom ${cart.coupon} não vale mais e foi removido.`);
    toastAll(msgs.join(" "));
  }, [cart, coupons, productsById, write]);

  /* -------------------------------- sacola ------------------------------- */
  const [bump, setBump] = useState(0);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [productId, setProductId] = useState<string | null>(null);

  const doAdd = useCallback(
    (productId: string, qty: number, note = "", options: string[] = [], answers?: Record<string, string>, quiet = false) => {
      write((c) => ({ ...c, lines: addLine(c.lines, productId, qty, note, options, answers) }));
      setBump((b) => b + 1);
      const p = productsById.get(productId);
      toast(p ? `${qty}× ${p.name} na sacola` : "Item adicionado à sacola", "ok", quiet);
      // sem item voando: a sacola atualiza na hora
      if (!quiet) cartLanded();
      // funil do primeiro pedido (admin): a rota conta 1 por pessoa e loja a cada 30 min
      track({ storeId: store.id, type: "CART_ADD", source: store.source });
    },
    [write, productsById, toast, store.id, store.source],
  );

  const [cartOpen, setCartOpen] = useState(false);

  /** Troca a sacola desta loja pelos itens de um pedido antigo e abre a sacola */
  const doReorder = useCallback(
    (items: ItemInput[]) => {
      write((c) => ({
        ...c,
        lines: items.reduce<StoredLine[]>((acc, it) => addLine(acc, it.productId, it.qty, it.note, it.options, it.answers), []),
        coupon: null,
      }));
      setBump((b) => b + 1);
      cartLanded();
      const n = items.reduce((s, it) => s + it.qty, 0);
      toast(n === 1 ? "1 item na sacola" : `${n} itens na sacola`);
      setCartOpen(true);
      track({ storeId: store.id, type: "CART_ADD", source: store.source });
    },
    [write, toast, store.id, store.source],
  );

  /** Outra loja tem sacola com itens? Pede confirmação antes de limpar. */
  const otherCart = useCallback(() => {
    const active = activeCartStore.get();
    if (!active || active === store.id) return null;
    const other = cartStore(active).get();
    return other?.lines.length ? { otherStoreId: active, otherName: other.storeName || "outra loja" } : null;
  }, [store.id]);

  const add = useCallback(
    (productId: string, qty: number, note = "", options: string[] = [], answers?: Record<string, string>, quiet = false) => {
      if (!enabled) return false;
      const other = otherCart();
      if (other) {
        setConflict({ items: [{ productId, qty, note, options, answers }], reorder: false, ...other });
        return false;
      }
      doAdd(productId, qty, note, options, answers, quiet);
      return true;
    },
    [enabled, otherCart, doAdd],
  );

  const resolveConflict = useCallback(
    (replace: boolean) => {
      const c = conflict;
      setConflict(null);
      // a escolha veio da folha do produto: ela fecha, com ou sem o item na sacola
      if (c && !c.reorder) setProductId(null);
      if (!c || !replace) return;
      cartStore(c.otherStoreId).remove();
      activeCartStore.remove();
      if (c.reorder) doReorder(c.items);
      else for (const it of c.items) doAdd(it.productId, it.qty, it.note, it.options, it.answers);
    },
    [conflict, doAdd, doReorder],
  );

  /* ------------- "Continuar pedido" do início: chega com ?sacola=1 e a sacola já abre ------------- */
  // decidido uma vez (o efeito pode rodar de novo e a URL já não tem o parâmetro)
  const openFromLink = useRef<boolean | null>(null);
  useEffect(() => {
    if (openFromLink.current === null) openFromLink.current = takeParam(CART_OPEN_PARAM) && (cartStore(store.id).get()?.lines.length ?? 0) > 0;
    if (!openFromLink.current) return;
    // um respiro para a página pintar antes de a sacola abrir
    const t = window.setTimeout(() => {
      openFromLink.current = false;
      setCartOpen(true);
    }, 250);
    return () => window.clearTimeout(t);
  }, [store.id]);

  /* ------------- link com ?orcamento=1: abre "Pedir orçamento" ------------- */
  const [quoteOpen, setQuoteOpen] = useState(false);
  const quoteFromLink = useRef<boolean | null>(null);
  useEffect(() => {
    quoteFromLink.current ??= takeParam(QUOTE_OPEN_PARAM);
    if (!quoteFromLink.current) return;
    const t = window.setTimeout(() => {
      quoteFromLink.current = false;
      if (store.quoteRequest) setQuoteOpen(true);
      else toastAll("Esta loja não está recebendo pedido de orçamento agora.");
    }, 250);
    return () => window.clearTimeout(t);
  }, [store.quoteRequest]);

  /* ------------- "Pedir de novo": aplica o pedido uma única vez ------------- */
  const reorderDone = useRef(false);
  useEffect(() => {
    if (!reorder || reorderDone.current) return;
    // um respiro para a página pintar antes de a sacola abrir
    const t = window.setTimeout(() => {
      if (reorderDone.current) return;
      reorderDone.current = true;
      // tira ?pedido= da URL (recarregar a página não repete a ação)
      const url = new URL(window.location.href);
      if (url.searchParams.has("pedido")) {
        url.searchParams.delete("pedido");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
      if (!enabled) {
        toastAll("Esta loja não está recebendo pedidos pelo app agora.", "error");
        return;
      }
      // remédio com receita não volta para a sacola: é só por consulta na farmácia
      const rx = reorder.lines.filter((l) => productsById.get(l.productId)?.requiresPrescription).length;
      const items = reorder.lines.filter((l) => {
        const p = productsById.get(l.productId);
        return p?.available && !p.requiresPrescription;
      });
      const skipped = reorder.lines.length - items.length - rx;
      if (rx) toastAll(rx === 1 ? "O remédio com receita ficou de fora: fale com a farmácia pelo WhatsApp." : "Os remédios com receita ficaram de fora: fale com a farmácia pelo WhatsApp.", items.length ? undefined : "error");
      if (!items.length) {
        if (rx) return;
        toastAll("Os itens desse pedido não estão disponíveis hoje.", "error");
        return;
      }
      if (skipped) {
        toastAll(
          skipped === 1
            ? "1 item do pedido não está disponível hoje e ficou de fora."
            : `${skipped} itens do pedido não estão disponíveis hoje e ficaram de fora.`,
        );
      }
      const other = otherCart();
      if (other) setConflict({ items, reorder: true, ...other });
      else doReorder(items);
    }, 350);
    return () => window.clearTimeout(t);
  }, [reorder, enabled, productsById, otherCart, doReorder]);

  const setQty = useCallback(
    (key: string, qty: number) => write((c) => ({ ...c, lines: setLineQty(c.lines, key, qty) })),
    [write],
  );
  const setNote = useCallback(
    (key: string, note: string) => write((c) => ({ ...c, lines: setLineNote(c.lines, key, note) })),
    [write],
  );
  const clearSent = useCallback(
    (sent: StoredCart | null) =>
      write((c) => ({ ...c, lines: removeSent(c.lines, sent?.lines ?? []), coupon: c.coupon === (sent?.coupon ?? null) ? null : c.coupon })),
    [write],
  );
  const setMode = useCallback((m: FulfillmentMode) => write((c) => ({ ...c, mode: m })), [write]);

  const applyCoupon = useCallback(
    (code: string) => {
      const found = findCoupon(coupons, code);
      if (!found) return { ok: false, message: "Cupom não encontrado nesta loja." };
      if (found.oncePerCustomer && isUsedCoupon(store.usedCoupons, found.code))
        return { ok: false, message: "Você já usou este cupom nesta loja. Ele vale uma vez por cliente." };
      write((c) => ({ ...c, coupon: found.code }));
      return { ok: true, message: `Cupom ${found.code} aplicado` };
    },
    [coupons, write, store.usedCoupons],
  );
  const removeCoupon = useCallback(() => write((c) => ({ ...c, coupon: null })), [write]);

  const setCustomer = useCallback((patch: Partial<CustomerPrefs>) => customerStore.set((p) => ({ ...p, ...patch })), []);

  // quem já comprou na loja não vê o cupom de boas-vindas (não usaria); digitando o código,
  // a sacola ainda acha o cupom e explica por que não vale
  // nem os de uso único que a pessoa já usou aqui
  const shownCoupons = useMemo(
    () =>
      coupons.filter(
        (c) =>
          !(store.returning && c.firstOrderOnly) && !(c.oncePerCustomer && isUsedCoupon(store.usedCoupons, c.code)),
      ),
    [coupons, store.returning, store.usedCoupons],
  );

  /* -------------------------------- sheets ------------------------------- */
  const [infoOpen, setInfoOpen] = useState(false);

  const value: Ctx = {
    store,
    enabled,
    products,
    productsById,
    coupons: shownCoupons,
    cart,
    lines,
    qtyByProduct,
    modes,
    mode,
    coupon,
    reward,
    totals,
    neighborhood,
    deliveryServed: quote.served,
    quoteFee: quote.fee,
    feeRange,
    customer,
    setCustomer,
    add,
    setQty,
    setNote,
    clearSent,
    setMode,
    applyCoupon,
    removeCoupon,
    conflict,
    resolveConflict,
    productId,
    openProduct: setProductId,
    closeProduct: () => setProductId(null),
    cartOpen,
    openCart: () => setCartOpen(true),
    closeCart: () => setCartOpen(false),
    infoOpen,
    openInfo: () => setInfoOpen(true),
    closeInfo: () => setInfoOpen(false),
    quoteOpen,
    openQuote: () => setQuoteOpen(true),
    closeQuote: () => setQuoteOpen(false),
    toasts,
    toast,
    bump,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
