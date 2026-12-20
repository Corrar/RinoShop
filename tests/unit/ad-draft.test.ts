import { describe, expect, it } from "vitest";
import { DRAFT_TTL_MS, parseAdDraft } from "@/lib/ad-draft";

const now = Date.parse("2026-12-20T12:00:00Z");
const ok = {
  adType: "HOME_HERO",
  title: "Bolo de pote por R$ 14",
  subtitle: "Feito hoje",
  bgColor: "#EA1D2C",
  ctaLabel: "Pedir agora",
  couponId: "",
  imageUrl: "/b.webp",
  days: 7,
  savedAt: now - 3_600_000,
};

describe("parseAdDraft: rascunho do anúncio guardado no aparelho", () => {
  it("aceita um rascunho válido", () => expect(parseAdDraft(ok, now)).toEqual(ok));
  it("lixo ou formato errado: nada", () => {
    expect(parseAdDraft(null, now)).toBeNull();
    expect(parseAdDraft("x", now)).toBeNull();
    expect(parseAdDraft({ ...ok, title: 3 }, now)).toBeNull();
  });
  it("rascunho velho expira", () => expect(parseAdDraft({ ...ok, savedAt: now - DRAFT_TTL_MS - 1 }, now)).toBeNull());
  it("corrige o que passou do limite em vez de perder tudo", () => {
    const d = parseAdDraft({ ...ok, title: "x".repeat(60), subtitle: "y".repeat(90), days: 400, bgColor: "vermelho", imageUrl: "javascript:alert(1)" }, now)!;
    expect(d.title).toHaveLength(40);
    expect(d.subtitle).toHaveLength(70);
    expect(d.days).toBe(60);
    expect(d.bgColor).toBe("#EA1D2C");
    expect(d.imageUrl).toBe("");
  });
  it("imagem só do próprio site ou https", () => {
    expect(parseAdDraft({ ...ok, imageUrl: "https://cdn.exemplo.com/a.webp" }, now)!.imageUrl).toBe("https://cdn.exemplo.com/a.webp");
    expect(parseAdDraft({ ...ok, imageUrl: "//evil.com/a.png" }, now)!.imageUrl).toBe("");
  });
});
