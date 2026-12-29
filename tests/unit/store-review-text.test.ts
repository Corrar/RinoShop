import { describe, expect, it } from "vitest";
import { reviewClear, reviewTitle, withDone } from "@/lib/store-review/text";
import type { ReviewFinding } from "@/lib/store-review/types";

const f = (id: string): ReviewFinding => ({ id, weight: "hurts", title: id, why: "", label: "", href: "/painel" });
const view = (...a: Parameters<typeof withDone>) => withDone(...a).map((r) => `${r.kind}:${r.finding.id}`);

describe("cartão da revisão", () => {
  it("contagem no singular e no plural, e a linha de tudo certo", () => {
    expect(reviewTitle(1)).toBe("1 ponto para arrumar na loja");
    expect(reviewTitle(3)).toBe("3 pontos para arrumar na loja");
    expect(reviewClear(9)).toBe("Olhei 9 pontos da sua loja e está tudo certo.");
  });
  it("a resposta do toque fica no lugar do ponto, com a lista nova ou a antiga", () => {
    const done = { finding: f("b"), at: 1 };
    expect(view([f("a"), f("b"), f("c")], null)).toEqual(["finding:a", "finding:b", "finding:c"]);
    expect(view([f("a"), f("b"), f("c")], done)).toEqual(["finding:a", "done:b", "finding:c"]);
    expect(view([f("a"), f("c")], done)).toEqual(["finding:a", "done:b", "finding:c"]);
    expect(view([], done)).toEqual(["done:b"]);
  });
});
