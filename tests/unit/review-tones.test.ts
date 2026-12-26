/** Avaliações no modo escuro: letra do avatar e nome do cliente precisam continuar legíveis. */
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { REVIEW_TONES } from "@/components/site/store/review-tones";
import { StoreReviews } from "@/components/site/store/reviews";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const css = readFileSync("src/app/globals.css", "utf8");
const tokens = (start: string) => {
  const block = css.slice(css.indexOf(start), css.indexOf("\n}", css.indexOf(start)));
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
};
const light = tokens("@theme {");
const dark = { ...light, ...tokens(':root[data-theme="dark"]') };
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("cores das avaliações", () => {
  it("nome do cliente: 4,5:1 sobre o fundo da página nos dois modos", () => {
    for (const [mode, t] of [["claro", light], ["escuro", dark]] as const)
      for (const { name } of REVIEW_TONES) {
        const token = name.replace("text-", "");
        expect(t[token], `${token} no modo ${mode}`).toBeTruthy();
        expect(contrast(t[token], t.bg), `${token} no modo ${mode}`).toBeGreaterThanOrEqual(4.5);
      }
  });

  it("avatar: o fundo é claro nos dois modos, então a letra também fica no modo claro", () => {
    for (const { avatar } of REVIEW_TONES) expect(contrast(light.ink, avatar)).toBeGreaterThanOrEqual(4.5);
    const html = renderToStaticMarkup(
      h(StoreReviews, {
        storeId: "s", ratingAvg: 5, ratingCount: 1, dist: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 }, userId: null, isOwner: false, target: null, loginHref: "/entrar",
        reviews: [{ id: "r", userId: "u", rating: 5, comment: "Muito bom", reply: null, createdAt: new Date(), photoUrl: null, photoStatus: null, visitKey: null, user: { name: "Ana" } }],
      }),
    );
    expect(html).toMatch(/class="[^"]*theme-light[^"]*text-ink[^"]*" style="background:#/);
  });
});
