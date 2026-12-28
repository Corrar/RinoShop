/** App do motoboy: manifesto, abas, voltar depois de entrar e o convite de instalar. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InstallState } from "@/components/pwa/pwa";

const now = vi.hoisted(() => ({ state: {} as Record<string, unknown>, app: null as string | null, path: "/motoboy/entregas", own: true }));
vi.mock("next/navigation", async (o) => ({ ...(await o<object>()), usePathname: () => now.path }));
vi.mock("@/components/pwa/pwa", async (o) => ({ ...(await o<object>()), useInstallState: () => now.state }));
vi.mock("@/lib/in-app-browser", async (o) => ({ ...(await o<object>()), useInAppBrowser: () => now.app }));
// fora do Next, a imagem importada vem sem as medidas
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/components/motoboy-app/shell/own-load", () => ({ useOwnLoad: () => now.own }));
import { destination, safeNext } from "@/app/(auth)/safe-next";
import { GET } from "@/app/motoboy/manifest.webmanifest/route";
import siteManifest from "@/app/manifest";
import robots from "@/app/robots";
import { InstallRider } from "@/components/motoboy-app/shell/install";
import { RiderTabBar } from "@/components/motoboy-app/shell/tab-bar";
import { COURIER_DUTY_SHORT } from "@/lib/legal";
import { RiderFrame } from "@/components/motoboy-app/shell/frame";
import { OpenRiderApp } from "@/components/motoboy-app/shell/open-app-link";
import { Welcome } from "@/components/motoboy-app/shell/welcome";
import { riderTab } from "@/components/motoboy-app/shell/tabs";

const html = (c: Parameters<typeof h>[0]) => renderToStaticMarkup(h(c));
const set = (over: Partial<InstallState> = {}) => void (now.state = { standalone: false, canPrompt: false, ios: null, installed: false, device: "android", ...over });
beforeEach(() => {
  set();
  Object.assign(now, { app: null, path: "/motoboy/entregas", own: true });
});

describe("manifesto", () => {
  it("é outro app, só com /motoboy/ dentro dele: /motoboys (cadastro público) fica fora", async () => {
    const res = GET();
    expect(res.headers.get("content-type")).toContain("application/manifest+json");
    const m = await res.json();
    expect(m).toMatchObject({ id: "/motoboy", name: "Vitraa Entrega", short_name: "Entrega", start_url: "/motoboy/entregas", scope: "/motoboy/", display: "standalone" });
    expect(m.id).not.toBe(siteManifest().id);
    expect("/motoboys/meu".startsWith(m.scope)).toBe(false);
    for (const url of [m.start_url, ...m.shortcuts.map((s: { url: string }) => s.url)]) expect([url, url.startsWith(m.scope)]).toEqual([url, true]);
    expect(m.shortcuts.map((s: { name: string }) => s.name)).toEqual(["Entregas", "Ganhos"]);
  });

  it("os ícones existem no tamanho que dizem, com um maskable, e não são os do app do cliente", async () => {
    const m = await GET().json();
    expect(m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
    for (const i of m.icons) {
      const file = join(process.cwd(), "public", i.src.split("?")[0]);
      expect([file, existsSync(file)]).toEqual([file, true]);
      const { width, height } = await sharp(file).metadata();
      expect(`${width}x${height}`).toBe(i.sizes);
      expect(siteManifest().icons!.map((s) => s.src)).not.toContain(i.src);
    }
  });
});

describe("abas", () => {
  it("acende pelo endereço, também nas telas de dentro", () => {
    expect(["/motoboy/entregas", "/motoboy/ganhos/novo", "/motoboy/trabalhos", "/motoboy/perfil", "/motoboy/comecar", "/motoboys/meu", "/motoboy"].map(riderTab)).toEqual(["entregas", "ganhos", "trabalhos", "perfil", null, null, null]);
  });

  it("quatro links, só a aba aberta com aria-current; em começar não há barra", () => {
    now.path = "/motoboy/ganhos";
    const bar = html(RiderTabBar);
    expect([...bar.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/motoboy/entregas", "/motoboy/ganhos", "/motoboy/trabalhos", "/motoboy/perfil"]);
    expect(bar.match(/aria-current="page"/g)).toHaveLength(1);
    expect(bar).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/motoboy\/ganhos"/);
    expect([...bar.matchAll(/<\/span>([^<]+)<\/a>/g)].map((m) => m[1])).toEqual(["Início", "Ganhos", "Trabalhos", "Perfil"]);
    // globals.css: o campo com foco para acima da barra (em toda largura, porque ela nunca some), e ela não sai no papel
    expect(bar).toMatch(/<nav[^>]*data-abas="sempre"/);
    expect(readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8")).toContain('html:has([data-abas="sempre"])');
    now.path = "/motoboy/comecar";
    expect(html(RiderTabBar)).toBe("");
  });
});

describe("moldura", () => {
  const frame = () => renderToStaticMarkup(h(RiderFrame, null, h("p", null, "conteúdo")));
  it("o Início começa no topo da tela, para o mapa; as outras telas têm o nome do app em cima", () => {
    expect(frame()).not.toContain("<header");
    expect(frame()).toContain("conteúdo");
    for (const path of ["/motoboy/ganhos", "/motoboy/perfil", "/motoboy/comecar", "/motoboy/trabalhos/vaga/abc"]) {
      now.path = path;
      expect([path, /<header.*Entrega<\/span>/.test(frame())]).toEqual([path, true]);
    }
  });
  it("o convite de instalar entra sozinho no Perfil; no Início, quem põe é a página, dentro do painel dela", () => {
    expect(frame()).not.toContain("Instalar o app");
    now.path = "/motoboy/perfil";
    expect(frame()).toContain("Instalar o app");
  });
});

describe("boas-vindas", () => {
  const show = (p: Parameters<typeof Welcome>[0]) => renderToStaticMarkup(h(Welcome, p));
  const links = (s: string) => [...s.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
  it("sem conta: o cadastro começa criando a conta e continua sozinho; quem já tem entra e volta para o app", () => {
    const s = show({ name: null, signup: true });
    expect(links(s)).toEqual(expect.arrayContaining([`/cadastro?next=${encodeURIComponent("/motoboy/cadastro")}`, `/entrar?next=${encodeURIComponent("/motoboy/entregas")}`]));
    for (const t of ["Quero me cadastrar", "Já tenho conta", "Já entrego para uma loja"]) expect(s).toContain(t);
  });
  it("com conta: vai direto ao cadastro e diz em qual conta está, com a saída para outra", () => {
    const s = show({ name: "Beatriz", signup: true });
    expect(links(s)).toContain("/motoboy/cadastro");
    expect(s).toContain("Você entrou como Beatriz");
    expect(s).toContain("Entrar com outra conta");
    expect(s).not.toContain("Já tenho conta");
  });
  it("rede desligada: sem cadastro, que daria em página que não existe", () => {
    expect(show({ name: null, signup: false })).not.toMatch(/me cadastrar|motoboys?\/cadastro/);
  });
  it("não promete trabalho, renda nem tempo, e traz inteira a frase de responsabilidade", () => {
    const s = show({ name: null, signup: true });
    expect(s).not.toMatch(/ganhe |renda|emprego|garanti|rápid|minutos|bônus|promoç/i);
    expect(s).toContain(renderToStaticMarkup(h("p", null, COURIER_DUTY_SHORT)).slice(3, -4));
  });
});

it("as outras telas chamam o app pelo nome", () => {
  expect(html(OpenRiderApp)).toContain("Abrir o Vitraa Entrega");
});

it("depois de entrar, o app do motoboy abre para qualquer conta: dono de loja também entrega", () => {
  for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"]) for (const to of ["/motoboy", "/motoboy/ganhos"]) expect(destination(role, safeNext(to))).toBe(to);
  expect(destination("MERCHANT", "/motoboys")).toBe("/painel");
});

it("robots: o app fica fora da busca sem levar junto o cadastro público", () => {
  const { disallow } = robots().rules as { disallow: string[] };
  expect(disallow.some((d) => "/motoboy/entregas".startsWith(d))).toBe(true);
  expect(disallow.some((d) => "/motoboys".startsWith(d))).toBe(false);
});

describe("instalar", () => {
  it("some se já é app, no computador sem convite, dentro do Instagram e fora do Início e do Perfil", () => {
    set({ standalone: true });
    expect(html(InstallRider)).toBe("");
    set({ device: "desktop" });
    expect(html(InstallRider)).toBe("");
    set({ device: "unknown" });
    expect(html(InstallRider)).toBe("");
    set();
    now.app = "Instagram";
    expect(html(InstallRider)).toBe("");
    Object.assign(now, { app: null, path: "/motoboy/ganhos" });
    expect(html(InstallRider)).toBe("");
  });

  it("com o convite do Chrome, instala; sem ele no Android, o passo pelo menu", () => {
    set({ canPrompt: true });
    expect(html(InstallRider)).toContain(">Instalar<");
    set();
    expect(html(InstallRider)).toContain(">Como instalar<");
  });

  it("convite que veio de uma tela do cliente instalaria o app errado: vale o passo pelo menu", () => {
    set({ canPrompt: true });
    now.own = false;
    expect(html(InstallRider)).toContain(">Como instalar<");
    set({ canPrompt: true, device: "desktop" });
    expect(html(InstallRider)).toBe("");
  });

  it("iPhone: só onde dá para adicionar à tela de início", () => {
    set({ device: "ios", ios: "safari" });
    expect(html(InstallRider)).toContain(">Como instalar<");
    set({ device: "ios" });
    expect(html(InstallRider)).toBe("");
  });
});
