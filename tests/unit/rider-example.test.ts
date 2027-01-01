/** O app do motoboy com dados de exemplo, para o dono ver as telas: só admin abre, e as abas ficam dentro do exemplo. */
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({ path: "/motoboy/exemplo/entregas", admin: true }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (o) => ({ ...(await o<object>()), usePathname: () => now.path, useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => {
    if (!now.admin) throw new Error("FORA");
  },
}));
// nada do exemplo pode vir do banco
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get: () => { throw new Error("leu o banco"); } }) }));
vi.mock("@/app/equipe/actions", () => ({}));
vi.mock("@/app/painel/pedidos/actions", () => ({}));
vi.mock("@/app/motoboy/offer-actions", () => ({}));
vi.mock("@/app/motoboy/ganhos/actions", () => ({}));
vi.mock("@/app/(site)/motoboys/actions", () => ({}));
vi.mock("@/app/(auth)/actions", () => ({ logout: "/sair" }));
vi.mock("@/components/motoboy-app/rider-map", () => ({ RiderMap: () => null }));
vi.mock("@/components/motoboy-app/shell/own-load", () => ({ useOwnLoad: () => true }));
vi.mock("@/components/pwa/pwa", async (o) => ({ ...(await o<object>()), useInstallState: () => ({ standalone: false, canPrompt: true, ios: null, installed: false, device: "android" }) }));
vi.mock("@/lib/in-app-browser", async (o) => ({ ...(await o<object>()), useInAppBrowser: () => null }));

const { riderTab } = await import("@/components/motoboy-app/shell/tabs");
const { RiderTabBar } = await import("@/components/motoboy-app/shell/tab-bar");
const { InstallRider } = await import("@/components/motoboy-app/shell/install");
const { default: Page } = await import("@/app/motoboy/exemplo/[aba]/page");

const open = async (aba: string, tela?: string) =>
  renderToStaticMarkup(await Page({ params: Promise.resolve({ aba }), searchParams: Promise.resolve(tela ? { tela } : {}) }));
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => void Object.assign(now, { path: "/motoboy/exemplo/entregas", admin: true }));

describe("quem abre", () => {
  it("só admin, em todas as abas", async () => {
    now.admin = false;
    for (const aba of ["entregas", "ganhos", "trabalhos", "perfil"]) await expect(open(aba)).rejects.toThrow("FORA");
  });
  it("aba que não existe não abre", async () => {
    await expect(open("dinheiro")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });
});

describe("a moldura", () => {
  it("as abas ficam no exemplo e não levam para o app de verdade", () => {
    expect(riderTab("/motoboy/exemplo/ganhos")).toBe("ganhos");
    now.path = "/motoboy/exemplo/ganhos";
    const bar = renderToStaticMarkup(h(RiderTabBar));
    expect([...bar.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(["entregas", "ganhos", "trabalhos", "perfil"].map((t) => `/motoboy/exemplo/${t}`));
    expect(bar.match(/aria-current="page"/g)).toHaveLength(1);
  });
  it("não convida a instalar pelo exemplo", () => {
    expect(renderToStaticMarkup(h(InstallRider))).toBe("");
    now.path = "/motoboy/entregas";
    expect(renderToStaticMarkup(h(InstallRider))).toContain("Instalar o app");
  });
});

describe("as telas", () => {
  it("toda aba diz que é exemplo, volta ao admin e não deixa mexer", async () => {
    for (const aba of ["entregas", "ganhos", "trabalhos", "perfil"]) {
      const html = await open(aba);
      expect(plain(html), aba).toContain("Exemplo");
      expect(html, aba).toContain('href="/admin/motoboys"');
      expect(html, aba).toMatch(/<div[^>]* inert=""/);
    }
  });
  it("Início: pedido novo, entregando e sem pedido", async () => {
    expect(plain(await open("entregas"))).toContain("Aceitar pedido");
    const busy = plain(await open("entregas", "entregando"));
    expect(busy).toContain("2 a caminho");
    expect(busy).not.toContain("Aceitar pedido");
    expect(plain(await open("entregas", "livre"))).toContain("Nenhuma entrega agora");
    expect(plain(await open("entregas", "qualquer"))).toContain("Aceitar pedido");
  });
  it("Ganhos: a conta fecha com as linhas", async () => {
    const { exampleEarnings } = await import("@/lib/courier/example");
    const v = exampleEarnings(new Date("2026-12-30T01:30:00.000Z"));
    const sum = (f: (l: (typeof v.lines)[number]) => boolean) => v.lines.filter(f).reduce((n, l) => n + l.cents, 0);
    expect(v.receivedCents).toBe(sum((l) => l.type === "RECEIVED"));
    expect(v.incomeCents).toBe(sum((l) => l.type === "ENTRY" && l.kind === "INCOME"));
    expect(v.expenseCents).toBe(sum((l) => l.type === "ENTRY" && l.kind !== "INCOME"));
    expect(v.profitCents).toBe(v.receivedCents + v.incomeCents - v.expenseCents);
    expect(v.dueCents).toBe(v.due.reduce((n, d) => n + d.cents, 0));
    // 22h30 em Rinópolis ainda é dia 29
    expect(v.today).toBe("2026-12-29");
    for (const l of v.lines) expect(l.day >= v.range.from && l.day <= v.today, l.day).toBe(true);
    expect(plain(await open("ganhos"))).toContain("Loja Exemplo");
  });
  it("Trabalhos e Perfil trazem conteúdo", async () => {
    const jobs = plain(await open("trabalhos"));
    expect(jobs).toContain("Vagas abertas 1");
    expect(jobs).toContain("Agenda");
    const me = plain(await open("perfil"));
    expect(me).toContain("Motoboy Exemplo");
    expect(me).toContain("Aprovado");
  });
});

it("no exemplo, a vaga combina com os dias marcados", async () => {
  const text = plain(await open("trabalhos"));
  expect(text).toContain("Todos os dias à noite");
  expect(text).toContain("Nos seus dias");
});
