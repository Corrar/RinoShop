"use client";

import { MAX_LINE_OPTIONS, OPTION_ID_MAX, clampQty, cleanLineAnswers, cleanNote, type FulfillmentMode, type PaymentMethod, type StoredLine } from "@/lib/cart";
import { AMOUNT_MAX, isUnit } from "@/lib/measure";
import { createLocalStore, storedKeys, type LocalStore } from "./local-store";

/* Persistência da sacola (uma por loja) e dos dados do cliente */

export const CART_PREFIX = "rinoshop:cart:";
export const ACTIVE_CART_KEY = "rinoshop:cart:active";
export const CUSTOMER_KEY = "rinoshop:customer";

export type StoredCart = {
  v: 1;
  storeId: string;
  storeName: string;
  storeSlug: string;
  lines: StoredLine[];
  coupon: string | null;
  mode: FulfillmentMode | null;
  updatedAt: number;
};

export type CustomerPrefs = {
  name: string;
  phone: string;
  address: string;
  reference: string;
  payment: PaymentMethod | null;
  changeFor: number | null;
};

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** a chave leva todas as escolhas: cortada, duas montagens que começam igual virariam a mesma linha */
const KEY_MAX = MAX_LINE_OPTIONS * (OPTION_ID_MAX + 1) + 4000;

function parseCart(v: unknown): StoredCart | null {
  if (!isObj(v) || typeof v.storeId !== "string") return null;
  const lines: StoredLine[] = Array.isArray(v.lines)
    ? v.lines
        .filter(isObj)
        .map((l) => {
          const options = Array.isArray(l.options)
            ? l.options.filter((o): o is string => typeof o === "string" && o.length <= OPTION_ID_MAX).slice(0, MAX_LINE_OPTIONS)
            : [];
          const answers = cleanLineAnswers(isObj(l.answers) ? l.answers : null);
          return {
            key: str(l.key, KEY_MAX),
            productId: str(l.productId, 40),
            qty: clampQty(Number(l.qty)),
            note: cleanNote(str(l.note)),
            ...(options.length ? { options } : {}),
            ...(answers ? { answers } : {}),
            // por kg ou medida, em milésimos; sacola antiga não tem
            ...(typeof l.amount === "number" && Number.isInteger(l.amount) && l.amount > 0 && l.amount <= AMOUNT_MAX ? { amount: l.amount, ...(isUnit(l.unit) ? { unit: l.unit } : {}) } : {}),
            ...(typeof l.steps === "number" && Number.isInteger(l.steps) && l.steps > 0 && l.steps <= 1000 ? { steps: l.steps } : {}),
          };
        })
        .filter((l) => l.key && l.productId && l.qty > 0)
    : [];
  return {
    v: 1,
    storeId: v.storeId,
    storeName: str(v.storeName, 120),
    storeSlug: str(v.storeSlug, 80),
    lines,
    coupon: typeof v.coupon === "string" && v.coupon ? v.coupon.slice(0, 40) : null,
    mode: v.mode === "DELIVERY" || v.mode === "PICKUP" ? v.mode : null,
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : 0,
  };
}

const carts = new Map<string, LocalStore<StoredCart | null>>();

export function cartStore(storeId: string): LocalStore<StoredCart | null> {
  let s = carts.get(storeId);
  if (!s) {
    s = createLocalStore<StoredCart | null>(`${CART_PREFIX}${storeId}`, null, parseCart);
    carts.set(storeId, s);
  }
  return s;
}

export const activeCartStore = createLocalStore<string | null>(ACTIVE_CART_KEY, null, (v) =>
  typeof v === "string" && v.length < 60 ? v : null,
);

/** Apaga as sacolas de todas as lojas (só uma é a ativa, mas as outras também ficam guardadas) */
export function clearBags() {
  // as da memória também: com o storage bloqueado, só existem lá
  const keys = new Set([...storedKeys(CART_PREFIX), ...[...carts.values()].map((s) => s.key)]);
  keys.delete(ACTIVE_CART_KEY);
  for (const k of keys) cartStore(k.slice(CART_PREFIX.length)).remove();
  activeCartStore.remove();
}

export const EMPTY_CUSTOMER: CustomerPrefs = { name: "", phone: "", address: "", reference: "", payment: null, changeFor: null };

export const customerStore = createLocalStore<CustomerPrefs>(CUSTOMER_KEY, EMPTY_CUSTOMER, (v) => {
  if (!isObj(v)) return null;
  const payment = v.payment === "PIX" || v.payment === "CARD" || v.payment === "CASH" ? v.payment : null;
  const change = Number(v.changeFor);
  return {
    name: str(v.name, 80),
    phone: str(v.phone, 20),
    address: str(v.address, 200),
    reference: str(v.reference, 140),
    payment,
    changeFor: Number.isFinite(change) && change > 0 ? Math.round(change) : null,
  };
});
