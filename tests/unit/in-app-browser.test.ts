/** Navegador de dentro do Instagram e do Facebook: o Google não deixa entrar por ele. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthChoices } from "@/app/(auth)/auth-choices";
import { inAppBrowser } from "@/lib/in-app-browser";

const app = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("@/lib/in-app-browser", async (original) => ({ ...(await original<object>()), useInAppBrowser: () => app.name }));

const ua = {
  instagramAndroid: "Mozilla/5.0 (Linux; Android 14; SM-A155M Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android (34/14; 450dpi; 1080x2124; samsung; SM-A155M; a15; mt6789; pt_BR; 674675098)",
  instagramIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 360.0.0.30.109 (iPhone14,5; iOS 18_1; pt_BR; pt; scale=3.00; 1170x2532; 671551917)",
  facebookAndroid: "Mozilla/5.0 (Linux; Android 13; moto g52 Build/T1SRS33; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/493.0.0.60.79;]",
  facebookIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21G80 [FBAN/FBIOS;FBAV/492.0.0.50.101;FBBV/671171111;FBDV/iPhone13,2;FBLC/pt_BR]",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  // app instalado no iPhone (sem "Version" nem "Safari") e WebView de outro app: não sabemos se o Google recusa
  installedIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  otherWebView: "Mozilla/5.0 (Linux; Android 14; SM-A155M; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
  desktop: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("inAppBrowser", () => {
  it("reconhece o Instagram e o Facebook, no Android e no iPhone", () => {
    expect(inAppBrowser(ua.instagramAndroid)).toBe("Instagram");
    expect(inAppBrowser(ua.instagramIphone)).toBe("Instagram");
    expect(inAppBrowser(ua.facebookAndroid)).toBe("Facebook");
    expect(inAppBrowser(ua.facebookIphone)).toBe("Facebook");
  });
  it("não pega o Chrome (o app da Play Store roda nele), o Safari nem o app instalado", () => {
    for (const k of ["chromeAndroid", "safariIphone", "installedIphone", "otherWebView", "desktop"] as const) expect(inAppBrowser(ua[k]), k).toBeNull();
  });
});

describe("botões de entrar", () => {
  afterEach(() => void (app.name = null));
  const html = () => renderToStaticMarkup(createElement(AuthChoices, { providers: ["apple", "google"], emailHref: "/entrar?com=email" }));
  const order = (h: string) => ["com=email", "/api/auth/apple", "/api/auth/google"].sort((a, b) => h.indexOf(a) - h.indexOf(b));

  it("no navegador comum, tudo como sempre e sem aviso", () => {
    expect(order(html())).toEqual(["/api/auth/apple", "/api/auth/google", "com=email"]);
    expect(html()).not.toContain("navegador");
  });
  it("dentro do Instagram: e-mail primeiro, e o aviso ensina a abrir no navegador", () => {
    app.name = "Instagram";
    const h = html();
    expect(order(h)[0]).toBe("com=email");
    expect(h).toContain("dentro do Instagram");
    expect(h).toContain("abrir no navegador");
  });
});
