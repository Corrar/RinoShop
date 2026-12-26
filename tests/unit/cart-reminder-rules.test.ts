/** Lembrete de sacola: assinatura da sacola, quando lembrar, texto da notificação e o cartão do início. */
import { describe, expect, it } from "vitest";
import {
  cartItems,
  cartReminderPush,
  cartItemsText,
  previewRequest,
  reusablePreview,
  storeStatus,
  PREVIEW_TTL_MS,
  cartSignature,
  hiddenAfter,
  isDiscreetStore,
  itemsText,
  syncDelay,
  reminderDue,
  shouldSync,
  waitingCart,
} from "@/lib/cart-reminder-rules";
import type { StoredCart } from "@/components/site/cart/cart-storage";

const H = 3600_000;
const D = 24 * H;
const NOW = new Date("2026-12-18T13:41:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const line = (qty: number, key = `k${qty}`) => ({ key, productId: "p1", qty, note: "" });
const cart = (lines: ReturnType<typeof line>[], extra: Partial<StoredCart> = {}): StoredCart => ({
  v: 1,
  storeId: "s1",
  storeName: "Burguer do Zé",
  storeSlug: "burguer-do-ze",
  lines,
  coupon: null,
  mode: null,
  updatedAt: 0,
  ...extra,
});

describe("cartItems", () => {
  it("soma as quantidades das linhas", () => expect(cartItems(cart([line(2, "a"), line(1, "b")]))).toBe(3));
  it("sem sacola é 0", () => expect(cartItems(null)).toBe(0));
  it("para em 999", () => expect(cartItems(cart([line(600, "a"), line(600, "b")]))).toBe(999));
});

describe("cartSignature / shouldSync", () => {
  it("assinatura com itens e vazia", () => {
    expect(cartSignature("s1", 3)).toBe("s1:3");
    expect(cartSignature("s1", 0)).toBe("0");
    expect(cartSignature(null, 0)).toBe("0");
  });
  it("só avisa o servidor quando muda", () => {
    expect(shouldSync(null, "0")).toBe(false);
    expect(shouldSync(null, "s1:3")).toBe(true);
    expect(shouldSync("s1:3", "s1:3")).toBe(false);
    expect(shouldSync("s1:3", "0")).toBe(true);
  });
});

describe("reminderDue", () => {
  const r = (cartAt: Date, remindedAt: Date | null = null, items = 3) => ({ items, cartAt, remindedAt });
  it("janela de 12 a 72 horas", () => {
    expect(reminderDue(r(ago(12 * H - 60_000)), NOW)).toBe(false);
    expect(reminderDue(r(ago(12 * H)), NOW)).toBe(true);
    expect(reminderDue(r(ago(72 * H)), NOW)).toBe(true);
    expect(reminderDue(r(ago(72 * H + 60_000)), NOW)).toBe(false);
  });
  it("sacola vazia não lembra", () => expect(reminderDue(r(ago(13 * H), null, 0), NOW)).toBe(false));
  it("no máximo um lembrete a cada 7 dias", () => {
    expect(reminderDue(r(ago(13 * H), ago(6 * D)), NOW)).toBe(false);
    expect(reminderDue(r(ago(13 * H), ago(8 * D)), NOW)).toBe(true);
  });
  it("a mesma sacola nunca é lembrada duas vezes", () => {
    // sacola parada desde antes do último lembrete (fora da janela de qualquer jeito, mas a regra vale sozinha)
    expect(reminderDue({ items: 3, cartAt: ago(8 * D + H), remindedAt: ago(8 * D) }, new Date(ago(8 * D).getTime() + 7 * D + 13 * H))).toBe(false);
  });
});

describe("textos", () => {
  it("itemsText", () => {
    expect(itemsText(1)).toBe("1 item");
    expect(itemsText(3)).toBe("3 itens");
  });
  it("notificação com o nome da loja", () => {
    const p = cartReminderPush({ items: 3, storeName: "Burguer do Zé", storeSlug: "burguer-do-ze", discreet: false });
    expect(p.title).toBe("Sua sacola ficou esperando");
    expect(p.body).toBe("Burguer do Zé: você deixou 3 itens na sacola. É só continuar de onde parou.");
    expect(p.url).toBe("/loja/burguer-do-ze?sacola=1");
    expect(p.tag).toBe("vitraa-cart");
    expect(p.quiet).toBe(true);
    expect(p.calm).toBe(true);
  });
  it("farmácia: sem o nome da loja na tela bloqueada", () => {
    const p = cartReminderPush({ items: 1, storeName: "Drogaria Central", storeSlug: "drogaria", discreet: true });
    expect(p.body).toBe("Você deixou 1 item na sacola. É só continuar de onde parou.");
    expect(p.body).not.toContain("Drogaria");
  });
});

describe("waitingCart", () => {
  it("sacola com itens vira cartão", () =>
    expect(waitingCart(cart([line(2)]), null)).toEqual({
      storeName: "Burguer do Zé",
      storeSlug: "burguer-do-ze",
      items: 2,
      sig: "s1:2",
    }));
  it("escondida até a sacola mudar", () => {
    expect(waitingCart(cart([line(2)]), "s1:2")).toBeNull();
    expect(waitingCart(cart([line(3)]), "s1:2")?.items).toBe(3);
  });
  it("sem itens ou sem slug, nada", () => {
    expect(waitingCart(null, null)).toBeNull();
    expect(waitingCart(cart([]), null)).toBeNull();
    expect(waitingCart(cart([line(2)], { storeSlug: "" }), null)).toBeNull();
  });
});

describe("correções da revisão", () => {
  it("sacola que virou pedido avisa o servidor na hora; mudança comum espera 3 s", () => {
    expect(syncDelay("0")).toBe(0);
    expect(syncDelay("s1:2")).toBe(3000);
  });
  it("sacola esvaziada libera o cartão escondido para a próxima sacola", () => {
    expect(hiddenAfter("s1:2", "0")).toBeNull();
    expect(hiddenAfter("s1:2", "s1:3")).toBe("s1:2");
    expect(hiddenAfter(null, "s1:2")).toBeNull();
  });
  it("farmácia e saúde (principal, extra ou ramo) não mostram o nome na tela bloqueada", () => {
    expect(isDiscreetStore({ categorySlug: "farmacias", extraCategorySlug: null, serviceKind: null })).toBe(true);
    expect(isDiscreetStore({ categorySlug: "lanches", extraCategorySlug: "farmacias", serviceKind: null })).toBe(true);
    expect(isDiscreetStore({ categorySlug: "saude", extraCategorySlug: null, serviceKind: null })).toBe(true);
    expect(isDiscreetStore({ categorySlug: "servicos", extraCategorySlug: "saude", serviceKind: null })).toBe(true);
    expect(isDiscreetStore({ categorySlug: "servicos", extraCategorySlug: null, serviceKind: "health" })).toBe(true);
    expect(isDiscreetStore({ categorySlug: "lanches", extraCategorySlug: null, serviceKind: null })).toBe(false);
  });
});

describe("cartItemsText", () => {
  it("lista os nomes como se fala", () => {
    expect(cartItemsText([])).toBe("");
    expect(cartItemsText(["Smash Duplo"])).toBe("Smash Duplo");
    expect(cartItemsText(["Smash Duplo", "Combo Família"])).toBe("Smash Duplo e Combo Família");
    expect(cartItemsText(["Smash Duplo", "Combo Família", "Coca"])).toBe("Smash Duplo, Combo Família e Coca");
    expect(cartItemsText(["Smash Duplo", "Combo Família", "Coca", "Batata"])).toBe("Smash Duplo, Combo Família e mais 2");
  });
});

describe("previewRequest", () => {
  const line = (productId: string, qty: number, options?: string[]) => ({ key: productId, productId, qty, note: "x", options });
  const cart = (lines: ReturnType<typeof line>[]) => ({ v: 1, storeId: "s1", storeName: "Zé", storeSlug: "ze", lines, coupon: null, mode: "DELIVERY", updatedAt: 1 }) as never;

  it("manda só produto, quantidade e escolhas (nada de observação)", () => {
    expect(previewRequest(cart([line("p1", 2, ["o1"]), line("p2", 1)]))).toEqual({
      storeId: "s1",
      lines: [
        { productId: "p1", qty: 2, options: ["o1"] },
        { productId: "p2", qty: 1, options: [] },
      ],
    });
  });

  it("por kg ou medida: vai junto quanto foi escolhido", () => {
    expect(previewRequest(cart([{ ...line("p1", 1), amount: 2000 } as never]))?.lines).toEqual([{ productId: "p1", qty: 1, options: [], amount: 2000 }]);
  });

  it("sacola vazia ou ausente: nada a pedir; muitas linhas: as 80 primeiras", () => {
    expect(previewRequest(null)).toBeNull();
    expect(previewRequest(cart([]))).toBeNull();
    expect(previewRequest(cart(Array.from({ length: 90 }, (_, i) => line(`p${i}`, 1))))?.lines).toHaveLength(80);
  });
});

describe("reusablePreview", () => {
  const at = 1_000_000;
  const entry = { key: "k", value: { x: 1 }, at };
  it("reaproveita só a mesma sacola, por poucos minutos", () => {
    expect(reusablePreview(entry, "k", at + 1000)).toEqual({ x: 1 });
    expect(reusablePreview(entry, "outra", at + 1000)).toBeUndefined();
    expect(reusablePreview(entry, "k", at + PREVIEW_TTL_MS + 1)).toBeUndefined();
    expect(reusablePreview(null, "k", at)).toBeUndefined();
    expect(PREVIEW_TTL_MS).toBeLessThanOrEqual(5 * 60_000);
  });
});

describe("storeStatus", () => {
  // sexta-feira 18/12/2026, 20:00 em Rinópolis (23:00 UTC)
  const night = new Date("2026-12-18T23:00:00Z");
  const hours = JSON.stringify({ 4: [["18:00", "23:30"]], 5: [["18:00", "23:30"]] });
  it("aberta, fechada e pausada, calculado na hora em que mostra", () => {
    expect(storeStatus({ openingHours: hours, acceptingOrders: true }, night)).toEqual({ tone: "open", label: "Aberto até 23:30" });
    expect(storeStatus({ openingHours: hours, acceptingOrders: true }, new Date("2026-12-18T15:00:00Z"))).toMatchObject({ tone: "closed" });
    expect(storeStatus({ openingHours: hours, acceptingOrders: false }, night)).toEqual({ tone: "paused", label: "Pedidos pausados" });
  });
});
