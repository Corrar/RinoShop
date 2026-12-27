/** Instalar o app: cada navegador recebe só os passos que funcionam nele. */
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InstallState } from "@/components/pwa/pwa";

const now = vi.hoisted(() => ({ state: {} as Record<string, unknown>, app: null as string | null }));
vi.mock("@/components/pwa/pwa", async (original) => ({ ...(await original<object>()), useInstallState: () => now.state }));
vi.mock("@/lib/in-app-browser", async (original) => ({ ...(await original<object>()), useInAppBrowser: () => now.app }));
// a folha fechada não desenha nada: aqui ela mostra sempre o que tem dentro
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => children }));
import { InstallCard } from "@/components/pwa/install-card";
import { InAppInstallNote, InstallButton, InstallGuide } from "@/components/pwa/install-guide";
import { iosBrowser } from "@/components/pwa/pwa";

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const set = (over: Partial<InstallState>) => void (now.state = { standalone: false, canPrompt: false, ios: null, installed: false, device: "android", ...over });
const show = (c: Parameters<typeof h>[0]) => text(renderToStaticMarkup(h(c)));

beforeEach(() => {
  set({});
  now.app = null;
});

describe("iosBrowser", () => {
  const ios = (os: string, tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
  const chrome = "CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
  it("Safari no iPhone e no iPad (que se diz Mac)", () => {
    expect(iosBrowser(ios("15_8", "Version/15.6 Mobile/15E148 Safari/604.1"), 5)).toBe("safari");
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
    expect(iosBrowser(mac, 5)).toBe("safari");
    expect(iosBrowser(mac, 0)).toBeNull();
  });
  it("Chrome só do iOS 16.4 em diante, quando passou a instalar", () => {
    expect(iosBrowser(ios("18_1", chrome), 5)).toBe("chrome");
    expect(iosBrowser(ios("16_4", chrome), 5)).toBe("chrome");
    expect(iosBrowser(ios("16_3_1", chrome), 5)).toBeNull();
    expect(iosBrowser(ios("15_8", chrome), 5)).toBeNull();
  });
  it("outros navegadores, Instagram e Facebook, e Android: nenhum", () => {
    expect(iosBrowser(ios("18_1", "FxiOS/133.0 Mobile/15E148 Safari/605.1.15"), 5)).toBeNull();
    expect(iosBrowser(ios("18_1", "Mobile/22B83 Instagram 360.0.0.30.109 (iPhone14,5; iOS 18_1; pt_BR)"), 5)).toBeNull();
    expect(iosBrowser(ios("18_1", "Mobile/22B83 Safari/604.1 [FBAN/FBIOS;FBAV/492.0.0.50.101]"), 5)).toBeNull();
    expect(iosBrowser("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", 5)).toBeNull();
  });
});

describe("convite de instalar", () => {
  it("Safari: passos do Safari", () => {
    set({ device: "ios", ios: "safari" });
    expect(show(InstallCard)).toContain("na barra do Safari");
  });
  it("Chrome do iPhone: aparece, com os passos do Chrome", () => {
    set({ device: "ios", ios: "chrome" });
    const t = show(InstallCard);
    expect(t).toContain("Instale o app Vitraa");
    expect(t).toContain("pelo Chrome");
    expect(t).toContain("na barra de endereço");
    expect(t).not.toContain("na barra do Safari");
  });
  it("outro navegador do iPhone: não aparece", () => {
    set({ device: "ios" });
    expect(show(InstallCard)).toBe("");
  });
});

describe("passo a passo no Android", () => {
  it("com instalação direta: o botão que o passo cita existe", () => {
    set({ canPrompt: true });
    expect(show(InstallButton)).toBe("Instalar o app");
    expect(show(InstallGuide)).toContain("Toque em Instalar o app aqui em cima");
  });
  it("sem ela: só o caminho pelo menu", () => {
    expect(show(InstallButton)).toBe("Ver como instalar");
    const t = show(InstallGuide);
    expect(t).not.toContain("aqui em cima");
    expect(t).toContain("toque em Instalar app");
  });
});

it("iPhone: os avisos do pedido só chegam com o app instalado", () => {
  set({ device: "ios", ios: "safari" });
  expect(show(InstallGuide)).toContain("os avisos do pedido só chegam com o app instalado");
  set({ device: "android" });
  expect(show(InstallGuide)).not.toContain("avisos do pedido");
});

describe("aberta dentro do Instagram ou do Facebook", () => {
  it("manda abrir no navegador do aparelho e deixa copiar o link", () => {
    now.app = "Instagram";
    let t = show(InAppInstallNote);
    expect(t).toContain("Abra no navegador para instalar");
    expect(t).toContain("dentro do Instagram");
    expect(t).toContain("cole no Chrome");
    expect(t).toContain("Copiar link");
    now.app = "Facebook";
    set({ device: "ios" });
    t = show(InAppInstallNote);
    expect(t).toContain("dentro do Facebook");
    expect(t).toContain("cole no Safari");
  });
  it("no navegador comum, nada", () => expect(show(InAppInstallNote)).toBe(""));
});
