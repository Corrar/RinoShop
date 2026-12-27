import type { StoredCart } from "@/components/site/cart/cart-storage";
import type { PushPayload } from "./push";
import { openState } from "./hours";
import type { MeasureUnit } from "./measure";
import type { StoreZone } from "@/lib/store-zone";

/* ==========================================================================
   Lembrete de sacola — regras puras (sem React/DOM/servidor).
   O aparelho manda ao servidor só o resumo da sacola (loja e quantos itens);
   a rotina diária lembra quem deixou a sacola parada.
   ========================================================================== */

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** parada há pelo menos 12 h ("no dia seguinte") */
export const CART_MIN_IDLE_MS = 12 * HOUR;
/** depois de 3 dias a vontade passou: lembrar vira incômodo */
export const CART_MAX_IDLE_MS = 72 * HOUR;
/** no máximo um lembrete por semana por aparelho */
export const CART_COOLDOWN_MS = 7 * DAY;
/** registro sem mudança há 30 dias é apagado */
export const CART_PRUNE_MS = 30 * DAY;

const MAX_ITEMS = 999;

/** Quantos itens a sacola tem (soma das quantidades), até 999 */
export function cartItems(cart: Pick<StoredCart, "lines"> | null): number {
  if (!cart) return 0;
  const n = cart.lines.reduce((s, l) => s + (Number.isFinite(l.qty) && l.qty > 0 ? l.qty : 0), 0);
  return Math.min(MAX_ITEMS, n);
}

/** O que importa da sacola para o lembrete: a loja e quantos itens. "0" = sem sacola. */
export function cartSignature(storeId: string | null, items: number): string {
  return storeId && items > 0 ? `${storeId}:${items}` : "0";
}

/** Avisa o servidor só quando a assinatura muda (sem nada para contar na primeira visita) */
export function shouldSync(last: string | null, sig: string): boolean {
  if (last === null) return sig !== "0";
  return last !== sig;
}

/** A rotina deve lembrar este aparelho agora? */
export function reminderDue(r: { items: number; cartAt: Date; remindedAt: Date | null }, now: Date): boolean {
  if (r.items <= 0) return false;
  const idle = now.getTime() - r.cartAt.getTime();
  if (idle < CART_MIN_IDLE_MS || idle > CART_MAX_IDLE_MS) return false;
  if (!r.remindedAt) return true;
  // uma vez por semana, e nunca a mesma sacola de novo
  return now.getTime() - r.remindedAt.getTime() >= CART_COOLDOWN_MS && r.cartAt > r.remindedAt;
}

export const itemsText = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

/** parâmetro do link "Continuar pedido": a página da loja abre a sacola ao chegar */
export const CART_OPEN_PARAM = "sacola";
export const continueCartHref = (slug: string) => `/loja/${slug}?${CART_OPEN_PARAM}=1`;

/** O que o cartão do início pede ao servidor: produto, quantidade (ou medida) e escolhas (sem observação) */
export function previewRequest(cart: StoredCart | null): { storeId: string; lines: { productId: string; qty: number; options: string[]; amount?: number; unit?: MeasureUnit }[] } | null {
  if (!cart?.lines.length) return null;
  return {
    storeId: cart.storeId,
    lines: cart.lines.slice(0, 80).map((l) => ({ productId: l.productId, qty: l.qty, options: l.options ?? [], ...(l.amount ? { amount: l.amount, ...(l.unit ? { unit: l.unit } : {}) } : {}) })),
  };
}

/** A prévia do cartão vale por poucos minutos (preço e "aberto agora" mudam); depois pede de novo */
export const PREVIEW_TTL_MS = 3 * 60_000;
export function reusablePreview<T>(last: { key: string; value: T; at: number } | null, key: string, now: number): T | undefined {
  return last && last.key === key && now - last.at < PREVIEW_TTL_MS ? last.value : undefined;
}

/** Selo da loja no cartão, calculado na hora em que aparece (não envelhece com a página aberta) */
export function storeStatus(
  s: { openingHours: string | null; acceptingOrders: boolean; tz?: StoreZone },
  at = new Date(),
): { tone: "open" | "closed" | "paused"; label: string } {
  if (!s.acceptingOrders) return { tone: "paused", label: "Pedidos pausados" };
  const o = openState(s.openingHours, at, s.tz);
  return { tone: o.open ? "open" : "closed", label: o.label };
}

/** Nomes dos itens como se fala: "A", "A e B", "A, B e C", "A, B e mais 2". */
export function cartItemsText(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
}

/** A notificação. `discreet` (farmácia): sem o nome da loja, porque a tela bloqueada é vista por outros. */
export function cartReminderPush(c: { items: number; storeName: string; storeSlug: string; discreet: boolean }): PushPayload {
  const left = `deixou ${itemsText(c.items)} na sacola. É só continuar de onde parou.`;
  return {
    title: "Sua sacola ficou esperando",
    // sem artigo antes do nome: "na sacola da Mercado São José" soaria errado
    body: c.discreet ? `Você ${left}` : `${c.storeName}: você ${left}`,
    url: continueCartHref(c.storeSlug),
    tag: "vitraa-cart",
    quiet: true,
    calm: true,
  };
}

/** O cartão "Sua sacola está esperando" do início; some quando escondido, até a sacola mudar */
export function waitingCart(
  cart: StoredCart | null,
  hiddenSig: string | null,
): { storeName: string; storeSlug: string; items: number; sig: string } | null {
  const items = cartItems(cart);
  if (!cart || !items || !cart.storeSlug) return null;
  const sig = cartSignature(cart.storeId, items);
  if (sig === hiddenSig) return null;
  return { storeName: cart.storeName || "loja", storeSlug: cart.storeSlug, items, sig };
}

/** espera antes de avisar o servidor; sacola que virou pedido (ou esvaziou) vai na hora, antes de a pessoa sair */
export const syncDelay = (sig: string) => (sig === "0" ? 0 : 3000);

/** Sacola esvaziada (pedido feito): o cartão escondido volta a valer para a próxima sacola */
export const hiddenAfter = (hidden: string | null, sig: string): string | null => (sig === "0" ? null : hidden);

/**
 * Notificação sem o nome da loja: farmácia ou saúde (categoria principal ou extra, ou ramo
 * "health", a mesma regra de isHealthStore). A tela bloqueada é vista por outras pessoas.
 */
export function isDiscreetStore(s: { categorySlug: string; extraCategorySlug: string | null; serviceKind: string | null }): boolean {
  const sensitive = (slug: string | null) => slug === "farmacias" || slug === "saude";
  return sensitive(s.categorySlug) || sensitive(s.extraCategorySlug) || s.serviceKind === "health";
}
