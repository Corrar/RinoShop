import { afterEach, describe, expect, it, vi } from "vitest";
import { playStoreUrl } from "@/lib/site";

afterEach(() => vi.unstubAllEnvs());

describe("playStoreUrl", () => {
  it("sem a variável, não há link (a página /baixar fica como está)", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAY_STORE_URL", "");
    expect(playStoreUrl()).toBeNull();
  });
  it("aceita só a ficha na Google Play (https)", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAY_STORE_URL", " https://play.google.com/store/apps/details?id=br.com.vitraa.app ");
    expect(playStoreUrl()).toBe("https://play.google.com/store/apps/details?id=br.com.vitraa.app");
  });
  it("ignora endereço de outro site ou sem https", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAY_STORE_URL", "https://example.com/app.apk");
    expect(playStoreUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_PLAY_STORE_URL", "http://play.google.com/store/apps/details?id=br.com.vitraa.app");
    expect(playStoreUrl()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_PLAY_STORE_URL", "não é url");
    expect(playStoreUrl()).toBeNull();
  });
});
