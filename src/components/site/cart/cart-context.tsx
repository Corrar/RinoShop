"use client";

import { CART_OPEN_PARAM } from "@/lib/cart-reminder-rules";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { dismissErrors, toast as toastAll } from "@/components/ui/toast";
import { cartLanded } from "./fly-to-cart";
import {
  addLine,
  computeTotals,
  couponAfterSend,
  deliveryFeePending,
  deliveryFeeRange,
  deliveryQuote,
  findCoupon,
  isUsedCoupon,
  removeSent,
  resolveLines,
  rewardRival,
  settleBag,
  unitNames,
  setLineAmount,
  setLineNote,
  setLineQty,
  subtotalOf,
  type CartLine,
  type CartTotals,
  type FulfillmentMode,
  type PaymentMethod,
  type StoredLine,
} from "@/lib/cart";
import type { MenuProduct, StoreBasics, StoreCoupon } from "@/components/site/store/types";
import { storeAt } from "@/components/site/store/store-now";
import { rewardFor, type RewardStatus } from "@/lib/loyalty";
import {
  activeCartStore,
  cartStore,
  customerStore,
  type CustomerPrefs,
  type StoredCart,
} from "./cart-storage";
import { COUPON_NOT_FOUND, pendingFeeText } from "./checkout-texts";
import { useLocalStore } from "./local-store";
import { useNow } from "./use-now";
import { atServer, syncServerClock } from "./server-clock";
import { savedCopy, useSavedCopy } from "@/components/pwa/saved-copy-store";
import { onSaleAt } from "@/lib/sale-hours";
import { dealLiveFor, type Deal } from "@/lib/deal";
import { dealsOfToday, dealsOfTomorrow } from "@/lib/deal-today";
import { takeUrlParam } from "@/lib/url-param";
import { addressStore, checkoutAddressParts } from "../address-store";
import { amountText, snapAmount } from "@/lib/measure";
import { dropDraft } from "@/components/site/store/sheet-draft";
import { replaceLine, type LineInput } from "./edit-line";
import { track } from "@/components/site/track";
import { QUOTE_OPEN_PARAM } from "@/components/site/quote/quote-form";

/* ==========================================================================
   Estado da página da loja: sacola (localStorage por loja), dados do cliente,
   e quais sheets estão abertos (produto, sacola, informações).
   ========================================================================== */

type ItemInput = LineInput;
type Conflict = {
  items: ItemInput[];
  /** o que ia junto e pede escolha: a ficha dele abre depois da troca */
  next?: string;
  /** "Pedir de novo": a sacola desta loja é trocada pelos itens do pedido */
  reorder: boolean;
  otherStoreId: string;
  otherName: string;
};
/** Pedido antigo a repetir (vem de /pedidos → "Pedir de novo") */
export type ReorderInput = { orderId: string; lines: ItemInput[] };
/** O que foi marcado para ir junto (compre e leve): `ids` entram num toque, `next` pede escolha */
export type Along = { ids: readonly string[]; next?: string };
/** quiet: só para leitor de tela (o item voando até a sacola já mostra) */
export type Toast = { id: number; text: string; tone: "ok" | "info"; quiet?: boolean };

type Ctx = {
  store: StoreBasics;
  /** sacola ativa (toda loja visível recebe pedidos pelo app) */
  enabled: boolean;
  products: MenuProduct[];
  productsById: Map<string, MenuProduct>;
  coupons: StoreCoupon[];
  /** promoções do dia que valem agora (ou na hora marcada, com o agendamento escolhido na sacola) */
  deals: Deal[];
  /** as que valem agora, sem olhar a hora marcada na sacola: cartão e etiquetas da página da loja */
  todayDeals: Deal[];
  /** as que ainda começam hoje: o cartão avisa a hora, sem etiqueta nos itens */
  laterDeals: Deal[];
  /** as de amanhã: só o cartão, para o cliente se programar */
  tomorrowDeals: Deal[];
  /** sacola: a hora marcada ou o dia preferido, para a promoção valer pelo dia do pedido (null = agora) */
  setDealSlot: (slot: string | null) => void;
  cart: StoredCart | null;
  lines: CartLine[];
  qtyByProduct: Map<string, number>;
  modes: FulfillmentMode[];
  mode: FulfillmentMode | null;
  /** forma de pagamento escolhida (a única da loja, ou a que ficou no aparelho); null = falta escolher */
  payment: PaymentMethod | null;
  coupon: StoreCoupon | null;
  /**
   * prêmio do cartão fidelidade: tem para usar? está ligado? `status` diz se ele vale nesta sacola
   * (NEEDS_PRODUCT = falta o produto do prêmio; UNAVAILABLE = produto sumiu). `applied` = ligado e valendo
   * (só então vai no pedido e tira o cupom). `saves` = quanto desconta nesta sacola. `rival` = o que descontaria mais que ele.
   */
  reward: { available: boolean; on: boolean; setOn: (on: boolean) => void; status: RewardStatus | null; applied: boolean; saves: number; rival: "DEAL" | "COUPON" | null };
  totals: CartTotals;
  /** bairro do endereço salvo no aparelho */
  neighborhood: string;
  /** false = a loja não entrega no bairro escolhido */
  deliveryServed: boolean;
  /** taxa para o bairro salvo (ou a taxa única da loja) */
  quoteFee: number | null;
  /** menor/maior taxa (loja que cobra por bairro) */
  feeRange: { min: number | null; max: number | null };
  /** entrega sem o bairro escolhido: o que a linha da taxa diz no lugar de um valor ("Grátis a R$ 7,00"); null = taxa certa */
  feeHint: string | null;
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
    /** item por medida: em milésimos (2 kg = 2000) */
    amount?: number,
    /** só para o aviso de troca de sacola guardar junto; sem ela, quem chama põe cada um */
    along?: Along,
  ) => boolean;
  setQty: (key: string, qty: number) => void;
  /** item por medida: muda a quantidade; abaixo do mínimo, sai da sacola */
  setAmount: (key: string, amount: number) => void;
  /** linha da sacola aberta na ficha para mudar as escolhas (null = item novo) */
  editKey: string | null;
  openEdit: (key: string) => void;
  /** "Salvar" da ficha: a linha dá lugar às escolhas novas */
  saveEdit: (key: string, item: LineInput) => void;
  setNote: (key: string, note: string) => void;
  /** o pedido chegou: tira da sacola o que foi nele (itens e cupom de quando foi enviado) */
  clearSent: (sent: StoredCart | null) => void;
  setMode: (mode: FulfillmentMode) => void;
  applyCoupon: (code: string) => { ok: boolean; message: string };
  removeCoupon: () => void;
  conflict: Conflict | null;
  resolveConflict: (replace: boolean) => void;
  /** fechou a pergunta sem responder (Voltar, Esc, fundo): o produto continua aberto, com o que foi escolhido */
  closeConflict: () => void;
  productId: string | null;
  /** `picked`: escolhas já marcadas (o tamanho do filtro na loja de roupa) */
  openProduct: (id: string, picked?: readonly string[]) => void;
  openWith?: readonly string[];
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

const StoreContext = createContext<Ctx | null>(null);

export function useStorePage() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStorePage fora do StorePageProvider");
  return ctx;
}

/** As promoções que valem na hora do pedido; a lista só muda quando alguma começa ou acaba */
function useLiveDeals(all: Deal[], slot: string | null, now: number | null, store: StoreBasics): Deal[] {
  const ids = useMemo(() => {
    const at = new Date(atServer(now, store.renderedAt));
    return all.filter((d) => dealLiveFor(d, slot, at, store.tz, store.openingHours)).map((d) => d.id).join(" ");
  }, [all, slot, now, store]);
  return useMemo(() => {
    const live = new Set(ids.split(" "));
    return all.filter((d) => live.has(d.id));
  }, [all, ids]);
}

/** As de hoje para mostrar na página (as que já valem e as que ainda começam) e as de amanhã. Loja que não abre não promete nada */
function useDealsOfToday(all: Deal[], now: number | null, store: StoreBasics): { todayDeals: Deal[]; laterDeals: Deal[]; tomorrowDeals: Deal[] } {
  const ids = useMemo(
    () => {
      const clock = { openingHours: store.openingHours ?? "", tz: store.tz };
      const at = new Date(atServer(now, store.renderedAt));
      return [...dealsOfToday(all, clock, at).map((x) => `${x.live ? "" : "+"}${x.deal.id}`), ...dealsOfTomorrow(all, clock, at).map((d) => `>${d.id}`)].join(" ");
    },
    [all, now, store],
  );
  return useMemo(() => {
    const seen = new Set(ids.split(" "));
    return { todayDeals: all.filter((d) => seen.has(d.id)), laterDeals: all.filter((d) => seen.has(`+${d.id}`)), tomorrowDeals: all.filter((d) => seen.has(`>${d.id}`)) };
  }, [all, ids]);
}

export function StorePageProvider({
  store: initialStore,
  products: initialProducts,
  coupons,
  deals: allDeals,
  reorder,
  children,
}: {
  store: StoreBasics;
  products: MenuProduct[];
  coupons: StoreCoupon[];
  deals: Deal[];
  reorder?: ReorderInput | null;
  children: ReactNode;
}) {
  // aberta/fechada e a pausa vêm do servidor na hora do render; com a página parada no celular, recalcula
  const now = useNow();
  const store = useMemo(() => (now == null ? initialStore : storeAt(initialStore, new Date(now))), [initialStore, now]);
  // a pausa acabou com a página aberta: o que o servidor desligou por causa dela ("Pedir orçamento") volta também
  // (numa cópia guardada quem atualiza é a faixa "Sem internet": sem rede, o refresh vira recarregar a página)
  const copyAt = useSavedCopy();
  const router = useRouter();
  const resumed = store.acceptingOrders && !initialStore.acceptingOrders;
  useEffect(() => {
    if (resumed && savedCopy() === null) router.refresh();
  }, [resumed, router, copyAt]);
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
  const payment = store.payments.length === 1 ? store.payments[0] : customer.payment && store.payments.includes(customer.payment) ? customer.payment : null;
  const coupon = findCoupon(coupons, cart?.coupon);
  const address = useLocalStore(addressStore);
  // as mesmas partes que a sacola mostra nos campos
  const neighborhood = checkoutAddressParts(address, customer).neighborhood;
  const rules = useMemo(
    () => ({ deliveryFee: store.deliveryFee, deliveryZones: store.deliveryZones, deliveryZonesOnly: store.deliveryZonesOnly }),
    [store.deliveryFee, store.deliveryZones, store.deliveryZonesOnly],
  );
  const quote = useMemo(() => deliveryQuote(rules, neighborhood), [rules, neighborhood]);
  const feePending = deliveryFeePending(rules, neighborhood, store.cityNeighborhoods.length > 0);
  const feeRange = useMemo(() => deliveryFeeRange(rules), [rules]);
  // prêmio guardado no cartão: vem ligado quando é o melhor desconto desta sacola
  const loyalty = store.loyalty;
  const rewardAvailable = Boolean(loyalty && !loyalty.isOwner && (loyalty.card?.rewards ?? 0) > 0);
  /** null = a pessoa não mexeu na chave: vale o que sai mais barato */
  const [rewardOn, setRewardOn] = useState<boolean | null>(null);
  const prize = useMemo(
    () =>
      rewardAvailable && loyalty
        ? rewardFor(loyalty.rules, { subtotal: subtotalOf(lines), productIds: lines.map((l) => l.productId) }, loyalty.rewardProduct)
        : null,
    [rewardAvailable, loyalty, lines],
  );
  // a promoção começa e acaba com a página aberta; `now` anda de minuto em minuto (null = primeira pintura), no relógio do servidor
  useEffect(() => syncServerClock(initialStore.renderedAt), [initialStore.renderedAt]);
  const [dealSlot, setDealSlot] = useState<string | null>(null);
  const { todayDeals, laterDeals, tomorrowDeals } = useDealsOfToday(allDeals, now, initialStore);
  const deals = useLiveDeals(allDeals, dealSlot, now, initialStore);
  const bag = useMemo(
    () => ({
      deals,
      lines,
      mode,
      deliveryFee: feePending ? null : quote.fee,
      feePending,
      coupon,
      guest: store.loggedIn === false,
      returning: store.returning === true,
      usedCoupons: store.usedCoupons,
      payment,
    }),
    [deals, lines, mode, payment, quote.fee, feePending, coupon, store.loggedIn, store.returning, store.usedCoupons],
  );
  const prizeOk = prize?.status === "OK";
  const withReward = useMemo(() => (prizeOk && loyalty ? { rules: loyalty.rules, product: loyalty.rewardProduct } : null), [prizeOk, loyalty]);
  const rival = useMemo(() => rewardRival({ ...bag, reward: withReward }), [bag, withReward]);
  const useReward = rewardAvailable && (rewardOn ?? rival === null);
  const rewardApplied = useReward && prizeOk;
  const reward = useMemo(
    () => ({
      available: rewardAvailable,
      on: useReward,
      setOn: setRewardOn,
      status: prize?.status ?? null,
      applied: rewardApplied,
      saves: prize?.discount ?? 0,
      rival,
    }),
    [rewardAvailable, useReward, prize, rewardApplied, rival],
  );
  const totals = useMemo(() => computeTotals({ ...bag, reward: rewardApplied ? withReward : null }), [bag, rewardApplied, withReward]);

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
  // "escolha de novo" fica na linha até a pessoa escolher: o aviso solto aparece uma vez
  const waited = useRef("");
  useEffect(() => {
    // o cardápio de uma cópia guardada pode ser mais velho que a sacola: quem limpa é o de agora
    if (!cart || savedCopy() !== null) return;
    const fixed = settleBag(cart.lines, productsById);
    const couponGone = Boolean(cart.coupon) && !findCoupon(coupons, cart.coupon);
    if (!fixed && !couponGone) return;
    if (!fixed?.waiting || couponGone)
      write((c) => ({
        ...c,
        lines: settleBag(c.lines, productsById)?.lines ?? c.lines,
        coupon: couponGone ? null : c.coupon,
      }));
    const msgs = fixed && fixed.text !== waited.current ? [fixed.text] : [];
    waited.current = fixed ? (settleBag(fixed.lines, productsById)?.text ?? "") : "";
    if (couponGone) msgs.push(`O cupom ${cart.coupon} não vale mais e foi removido.`);
    if (msgs.length) toastAll(msgs.join(" "));
  }, [cart, coupons, productsById, write, copyAt]);

  /* -------------------------------- sacola ------------------------------- */
  const [bump, setBump] = useState(0);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [openWith, setOpenWith] = useState<readonly string[]>([]);

  const doAdd = useCallback(
    (productId: string, qty: number, note = "", options: string[] = [], answers?: Record<string, string>, quiet = false, amount?: number) => {
      const p = productsById.get(productId);
      // atalho sem a ficha: entra o mínimo
      const milli = p?.measure ? snapAmount(p.measure, amount) : undefined;
      write((c) => ({ ...c, lines: addLine(c.lines, productId, qty, note, options, answers, milli, p?.measure?.unit, unitNames(p?.options ?? []).length) }));
      dropDraft(store.id, productId);
      setBump((b) => b + 1);
      const much = p?.measure ? `${amountText(p.measure.unit, milli!)} de` : `${qty}×`;
      toast(p ? `${much} ${p.name} na sacola` : "Item adicionado à sacola", "ok", quiet);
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
        lines: items.reduce<StoredLine[]>((acc, it) => addLine(acc, it.productId, it.qty, it.note, it.options, it.answers, it.amount, it.unit, it.steps), []),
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
    (productId: string, qty: number, note = "", options: string[] = [], answers?: Record<string, string>, quiet = false, amount?: number, along?: Along) => {
      if (!enabled) return false;
      const other = otherCart();
      if (other) {
        setConflict({ items: [{ productId, qty, note, options, answers, amount }, ...(along?.ids ?? []).map((id) => ({ productId: id, qty: 1, note: "", options: [] }))], next: along?.next, reorder: false, ...other });
        return false;
      }
      doAdd(productId, qty, note, options, answers, quiet, amount);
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
      else for (const it of c.items) doAdd(it.productId, it.qty, it.note, it.options, it.answers, false, it.amount);
      if (c.next) {
        setOpenWith([]);
        setEditKey(null);
        setProductId(c.next);
      }
    },
    [conflict, doAdd, doReorder],
  );

  const closeConflict = useCallback(() => setConflict(null), []);

  /* ------------- "Continuar pedido" do início: chega com ?sacola=1 e a sacola já abre ------------- */
  useEffect(() => {
    // um respiro para a página pintar antes de a sacola abrir
    const t = window.setTimeout(() => {
      if (takeUrlParam(CART_OPEN_PARAM) !== null && cartStore(store.id).get()?.lines.length) setCartOpen(true);
    }, 250);
    return () => window.clearTimeout(t);
  }, [store.id]);

  /* ------------- link com ?orcamento=1: abre "Pedir orçamento" ------------- */
  const [quoteOpen, setQuoteOpen] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (takeUrlParam(QUOTE_OPEN_PARAM) === null) return;
      if (store.quoteRequest) setQuoteOpen(true);
      else toastAll("Esta loja não está recebendo pedido de orçamento agora.");
    }, 250);
    return () => window.clearTimeout(t);
  }, [store.quoteRequest]);

  /* ------------- "Pedir de novo": aplica o pedido uma vez por toque ------------- */
  useEffect(() => {
    // um respiro para a página pintar antes de a sacola abrir
    const t = window.setTimeout(() => {
      // quem manda é o endereço: no Voltar a página guardada ainda traz `reorder`, mas o ?pedido= já saiu.
      // Sai também quando o pedido não é de quem abriu (link de outra pessoa): entrar na conta não troca a sacola
      const asked = takeUrlParam("pedido");
      if (!reorder || asked !== reorder.orderId) return;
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
  const setAmount = useCallback(
    (key: string, amount: number) =>
      write((c) => {
        const m = productsById.get(c.lines.find((l) => l.key === key)?.productId ?? "")?.measure;
        return m ? { ...c, lines: setLineAmount(c.lines, key, m, amount) } : c;
      }),
    [write, productsById],
  );
  const openProduct = useCallback((id: string, picked: readonly string[] = []) => {
    setOpenWith(picked);
    setEditKey(null);
    setProductId(id);
  }, []);
  const openEdit = useCallback(
    (key: string) => {
      const line = lines.find((l) => l.key === key);
      if (!line) return;
      setEditKey(key);
      setProductId(line.productId);
    },
    [lines],
  );
  const saveEdit = useCallback(
    (key: string, item: LineInput) => {
      write((c) => ({ ...c, lines: replaceLine(c.lines, key, { ...item, steps: unitNames(productsById.get(item.productId)?.options ?? []).length }) }));
      dropDraft(store.id, item.productId, key);
      // "o tamanho M acabou" já foi resolvido
      dismissErrors();
      toast("Item atualizado");
    },
    [write, toast, productsById, store.id],
  );
  const setNote = useCallback(
    (key: string, note: string) => write((c) => ({ ...c, lines: setLineNote(c.lines, key, note) })),
    [write],
  );
  const clearSent = useCallback(
    (sent: StoredCart | null) =>
      write((c) => ({ ...c, lines: removeSent(c.lines, sent?.lines ?? []), coupon: couponAfterSend(c.coupon, sent?.coupon) })),
    [write],
  );
  const setMode = useCallback((m: FulfillmentMode) => write((c) => ({ ...c, mode: m })), [write]);

  const applyCoupon = useCallback(
    (code: string) => {
      const found = findCoupon(coupons, code);
      if (!found) return { ok: false, message: COUPON_NOT_FOUND };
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
    deals,
    todayDeals,
    laterDeals,
    tomorrowDeals,
    setDealSlot,
    cart,
    lines,
    qtyByProduct,
    modes,
    mode,
    payment,
    coupon,
    reward,
    totals,
    neighborhood,
    deliveryServed: quote.served,
    quoteFee: quote.fee,
    feeRange,
    feeHint: feePending ? pendingFeeText(feeRange) : null,
    customer,
    setCustomer,
    add,
    setQty,
    setAmount,
    editKey,
    openEdit,
    saveEdit,
    setNote,
    clearSent,
    setMode,
    applyCoupon,
    removeCoupon,
    conflict,
    resolveConflict,
    closeConflict,
    productId,
    openProduct,
    openWith,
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
