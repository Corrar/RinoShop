/** Página do cartão (QR code do balcão): a frase do fim combina com os selos que a pessoa já tem. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const card = vi.hoisted(() => ({ now: null as { stamps: number; rewards: number } | null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: "cliente", role: "CUSTOMER" }) }));
vi.mock("@/lib/store-team", () => ({ isStaffOf: async () => false }));
vi.mock("@/lib/google-wallet", () => ({ walletOpenTo: () => false }));
vi.mock("@/lib/loyalty-server", () => ({ getLoyaltyCard: async () => card.now, getRewardProduct: async () => null }));
vi.mock("@/lib/queries/app-orders", () => ({ storeTakesAppOrders: async () => true }));
vi.mock("@/lib/queries/public", () => ({
  getStorePage: async () => ({
    id: "l1", slug: "bela", name: "Bela", ownerId: "dona", logoUrl: null, coverUrl: null, brandColor: "#2F80ED", address: "",
    loyaltyEnabled: true, loyaltyGoal: 10, loyaltyRewardType: "FIXED", loyaltyRewardValue: 1000, loyaltyMinCents: 0,
  }),
  parseSource: () => "DIRECT",
  recordStoreView: async () => {},
}));
import StoreCardPage from "@/app/(site)/loja/[slug]/cartao/page";

const shown = async () =>
  renderToStaticMarkup((await StoreCardPage({ params: Promise.resolve({ slug: "bela" }), searchParams: Promise.resolve({}) })) as ReactElement).replace(/<[^>]+>/g, " ");

beforeEach(() => void (card.now = null));

it("sem selo: explica quando o cartão aparece nos outros lugares", async () => {
  expect(await shown()).toContain("depois do primeiro selo");
});

it.each([{ stamps: 4, rewards: 0 }, { stamps: 0, rewards: 1 }])("quem já tem selo ou prêmio (%o) não lê que falta o primeiro selo", async (now) => {
  card.now = now;
  const text = await shown();
  expect(text).not.toContain("primeiro selo");
  expect(text).toContain("O cartão está no seu Perfil e na página da loja.");
});
