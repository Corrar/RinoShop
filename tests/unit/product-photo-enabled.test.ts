import { describe, expect, it } from "vitest";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";

describe("leitura de cardápio por foto ligada", () => {
  it("só com a chave da IA", () => {
    expect(productPhotoEnabled({})).toBe(false);
    expect(productPhotoEnabled({ ANTHROPIC_API_KEY: "  " })).toBe(false);
    expect(productPhotoEnabled({ ANTHROPIC_API_KEY: "k" })).toBe(true);
  });
  it("PRODUCT_PHOTO_AI=0 desliga mesmo com a chave", () => {
    expect(productPhotoEnabled({ ANTHROPIC_API_KEY: "k", PRODUCT_PHOTO_AI: "0" })).toBe(false);
  });
});
