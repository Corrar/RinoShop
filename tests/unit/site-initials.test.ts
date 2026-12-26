/** Letra no círculo do lado do cliente quando não há foto nem logo: nome que começa com emoji virava um símbolo quebrado. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LoyaltyCardFace } from "@/components/site/loyalty/stamp-card";
import { SuggestionRow } from "@/components/site/search-box";
import { StoreReviews } from "@/components/site/store/reviews";
import { resolveLook } from "@/lib/loyalty-look";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

type Data = Parameters<typeof SuggestionRow>[0]["item"] & { kind: "product" };
const product = (name: string) =>
  renderToStaticMarkup(
    h(SuggestionRow, {
      item: { kind: "product", data: { id: "p", name, parts: [{ text: name, hit: false }], section: "", imageUrl: null, price: 1000, promoPrice: null, priceType: "FIXED", emoji: null, score: 1, vehicle: null, store: { id: "s", slug: "s", name: "Loja", logoUrl: null, brandColor: "#EE5641" } } } as unknown as Data,
    }),
  );
const card = (storeName: string) => {
  const look = resolveLook({ name: storeName, loyaltyCardStyle: null, loyaltyCardColor: null, loyaltyStampIcon: null, loyaltyCardName: null, brandColor: "#EE5641", coverUrl: null, logoUrl: null } as Parameters<typeof resolveLook>[0]);
  return renderToStaticMarkup(h(LoyaltyCardFace, { look, storeName, logoUrl: null, coverUrl: null, goal: 10, stamps: 2, rewardLabel: "1 brinde" }));
};
const review = (name: string) =>
  renderToStaticMarkup(
    h(StoreReviews, {
      storeId: "s", ratingAvg: 5, ratingCount: 1, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 }, userId: null, isOwner: false, target: null, loginHref: "/entrar",
      reviews: [{ id: "r", userId: "u", rating: 5, comment: "Muito bom", reply: null, createdAt: new Date(), photoUrl: null, photoStatus: null, visitKey: null, user: { name } }],
    }),
  );

/** cada caractere sozinho dentro de um elemento (metade de um emoji também aparece aqui) */
const letters = (html: string) => [...html.matchAll(/>([^<>\s])</gu)].map((m) => m[1]);

describe("inicial no círculo (busca, cartão fidelidade, avaliações)", () => {
  for (const [where, render] of [["produto sem foto na busca", product], ["cartão fidelidade sem logo", card], ["avaliação", review]] as const) {
    it(`${where}: nome com emoji no começo mostra a primeira letra`, () => {
      for (const name of ["🌻 Ana", "🌻Ana", "✨ ana"]) expect(letters(render(name)), name).toContain("A");
      expect(letters(render("élton souza"))).toContain("É");
      expect(letters(render("🌻🌻"))).toContain("?");
    });
  }

  it("avaliação de quem ficou sem nome continua como “Cliente”", () => {
    const html = review("");
    expect(html).toContain("Cliente");
    expect(letters(html)).toContain("C");
  });
});
