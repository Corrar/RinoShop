import { describe, expect, it } from "vitest";
import { showsStoreLink } from "@/lib/account-links";

describe("showsStoreLink", () => {
  it("lojista sempre vê Minha loja", () => {
    expect(showsStoreLink("MERCHANT", true)).toBe(true);
    expect(showsStoreLink("MERCHANT", false)).toBe(true);
  });

  it("admin dono de loja (ex.: loja de teste) vê Minha loja", () => {
    expect(showsStoreLink("ADMIN", true)).toBe(true);
  });

  it("admin sem loja não vê", () => {
    expect(showsStoreLink("ADMIN", false)).toBe(false);
  });

  it("cliente não vê", () => {
    expect(showsStoreLink("CUSTOMER", false)).toBe(false);
  });
});
