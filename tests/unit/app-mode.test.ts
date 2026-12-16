import { describe, expect, it } from "vitest";
import { APP_COOKIE, ANDROID_PACKAGE_DEFAULT, androidAppSignal } from "@/lib/app-mode";

const url = (q = "") => new URL(`https://vitraa.com.br/${q}`);

describe("androidAppSignal", () => {
  it("liga pelo parâmetro ?app=android do endereço de abertura do app", () => {
    expect(androidAppSignal(url("?app=android"), null)).toBe("on");
  });

  it("liga quando quem abriu foi o app (referer android-app:// do pacote)", () => {
    expect(androidAppSignal(url(), `android-app://${ANDROID_PACKAGE_DEFAULT}/`)).toBe("on");
  });

  it("não liga por referer de outro app", () => {
    expect(androidAppSignal(url(), "android-app://com.whatsapp/")).toBe(null);
    expect(androidAppSignal(url(), `android-app://${ANDROID_PACKAGE_DEFAULT}.falso/`)).toBe(null);
  });

  it("aceita o pacote configurado no ambiente", () => {
    expect(androidAppSignal(url(), "android-app://br.com.outro.app/", "br.com.outro.app")).toBe("on");
  });

  it("navegação comum não muda nada", () => {
    expect(androidAppSignal(url("?app=web2"), "https://google.com/")).toBe(null);
    expect(androidAppSignal(url(), null)).toBe(null);
  });

  it("usa um nome de cookie estável", () => {
    expect(APP_COOKIE).toBe("vt_app");
  });
});

describe("blockPurchaseInApp", () => {
  it("recusa a compra só quando o cookie do app está presente", async () => {
    const { vi } = await import("vitest");
    let jar: Record<string, string> = {};
    vi.doMock("next/headers", () => ({
      cookies: async () => ({ get: (k: string) => (k in jar ? { name: k, value: jar[k] } : undefined) }),
    }));
    const { blockPurchaseInApp, isAndroidApp } = await import("@/lib/app-mode-server");
    const { APP_PURCHASE_BLOCKED } = await import("@/lib/app-mode");

    expect(await isAndroidApp()).toBe(false);
    expect(await blockPurchaseInApp()).toBeNull();

    jar = { [APP_COOKIE]: "android" };
    expect(await isAndroidApp()).toBe(true);
    expect(await blockPurchaseInApp()).toEqual({ ok: false, message: APP_PURCHASE_BLOCKED });

    jar = { [APP_COOKIE]: "outra-coisa" };
    expect(await blockPurchaseInApp()).toBeNull();
    vi.doUnmock("next/headers");
  });
});
