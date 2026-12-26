/**
 * Nome da loja nos avisos ao cliente e no robô do WhatsApp: nunca com artigo antes. O nome pode ser
 * masculino, e "na Mercado São José" soa errado.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cartReminderPush } from "@/lib/cart-reminder-rules";
import { orderStatusPush } from "@/lib/push";
import { stockAlertPush } from "@/lib/stock-alert-rules";
import type { StoreKind } from "@/lib/verticals";
import { greetingText, orderAckText } from "@/lib/whatsapp/bot";

const storeName = "Mercado São José";
const ARTICLE = /(?<!\p{L})(?:[nd]?[ao]|à|ao|pel[ao])\s+Mercado São José/iu;

const KINDS: StoreKind[] = ["food", "fashion", "service", "retail"];
const status = KINDS.flatMap((kind) =>
  ["DELIVERY", "PICKUP"].flatMap((mode) =>
    ["ACCEPTED", "READY", "COMPLETED", "CANCELLED"].flatMap((s) =>
      [{}, { leadTimeDays: 3 }, { scheduledWhen: "amanhã, às 18:30" }].map((extra) => {
        const p = orderStatusPush({ status: s, mode, kind, storeName, etaMinutes: 30, cancelledBy: null, cancelReason: null, ...extra });
        return `${p?.title} | ${p?.body}`;
      }),
    ),
  ),
);
const cart = cartReminderPush({ items: 2, storeName, storeSlug: "mercado", discreet: false }).body;
const back = stockAlertPush({ productId: "p1", productName: "Arroz", storeName, storeSlug: "mercado", discreet: false }).body;
const hello = greetingText({ storeName, customerName: "Ana Lima", custom: "", openLabel: "", open: true, link: "L", kind: "retail" });
const ack = orderAckText({ number: 52, storeName, link: "T", statusUpdates: true });

describe("nome da loja nos avisos", () => {
  it("nenhum aviso põe artigo antes do nome, e todos dizem de que loja é", () => {
    expect("Pode retirar na Mercado São José.").toMatch(ARTICLE);
    const all = [...new Set([...status, cart, back, hello, ack])];
    expect(all.filter((t) => ARTICLE.test(t))).toEqual([]);
    expect([cart, back, hello, ack].filter((t) => !t.includes(storeName))).toEqual([]);
  });

  it("os textos que mudaram continuam frases inteiras", () => {
    const body = (s: string, extra = {}) =>
      orderStatusPush({ status: s, mode: "PICKUP", kind: "retail", storeName, etaMinutes: null, cancelledBy: null, cancelReason: null, ...extra })?.body;
    expect(body("READY")).toBe("Mercado São José: já pode retirar.");
    expect(body("READY", { leadTimeDays: 3 })).toBe("Mercado São José: já pode retirar.");
    expect(body("COMPLETED")).toBe("Mercado São José quer saber como foi.");
    expect(cart).toBe("Mercado São José: você deixou 2 itens na sacola. É só continuar de onde parou.");
    expect(back).toBe("Mercado São José: já dá para pedir.");
    expect(hello).toMatch(/^Olá, Ana! Você está falando com Mercado São José\.\n/);
    expect(ack).toMatch(/^Mercado São José: recebemos seu pedido #0052\. Avisamos/);
  });

  it("nenhuma tela põe artigo antes do nome da loja", () => {
    const wrong = /(?<![\p{L}$.])(?:[nd]?[ao]|à|ao|pel[ao])\s+\$?\{(?:[\w.]*\.)?(?:store\.name|storeName)\}/giu;
    const hits = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) => [...readFileSync(`src/${f}`, "utf8").matchAll(wrong)].map((m) => `${f}: ${m[0]}`));
    expect(hits).toEqual([]);
  });
});
