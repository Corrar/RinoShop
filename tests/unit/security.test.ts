import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { buildCsp } from "@/lib/csp";
import { mapsPage } from "@/lib/maps-policy";
import { proxy } from "@/proxy";
import { isOwnImage, ourBlobHost } from "@/lib/images";
import { imageUrl } from "@/components/painel/schemas";

describe("CSP", () => {
  it("scripts só com nonce, sem unsafe-inline; imagens só de origens conhecidas", () => {
    const csp = buildCsp("abc123", false);
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc123'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    const img = csp.split("; ").find((d) => d.startsWith("img-src"))!;
    expect(img).not.toMatch(/ https: |https:$/);
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("a página só chama o próprio site e o programa de impressão deste computador", () => {
    expect(buildCsp("abc123", false).split("; ").find((d) => d.startsWith("connect-src"))).toBe("connect-src 'self' http://127.0.0.1:28371 http://127.0.0.1:28372 http://127.0.0.1:28373");
  });

  it("quadros (iframe) só do Instagram, para os posts da loja", () => {
    const frame = buildCsp("abc123", false).split("; ").find((d) => d.startsWith("frame-src"));
    expect(frame).toBe("frame-src https://www.instagram.com");
  });

  it("Facebook (Cadastro do WhatsApp) só nas páginas do painel", () => {
    const pub = buildCsp("abc123", false);
    expect(pub).not.toContain("facebook");
    const painel = buildCsp("abc123", false, { meta: true }).split("; ");
    expect(painel.find((d) => d.startsWith("frame-src"))).toBe("frame-src https://www.instagram.com https://www.facebook.com https://web.facebook.com https://staticxx.facebook.com");
    expect(painel.find((d) => d.startsWith("connect-src"))).toContain("https://graph.facebook.com");
    expect(painel.find((d) => d.startsWith("script-src"))).not.toContain("unsafe-inline");
  });
});

describe("mapa do Google na CSP", () => {
  const google = /google|gstatic|unsafe-eval|worker-src[^;]*blob/;
  it("só com a opção ligada; o resto do site não muda", () => {
    expect(buildCsp("abc123", false)).not.toMatch(google);
    const part = (name: string) => buildCsp("abc123", false, { maps: true }).split("; ").find((d) => d.startsWith(name))!;
    expect(part("script-src")).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(part("style-src")).toContain("https://fonts.googleapis.com");
    expect(part("font-src")).toContain("https://fonts.gstatic.com");
    expect(part("img-src")).toContain("https://tile.openstreetmap.org");
    for (const d of ["img-src", "connect-src"]) for (const h of ["https://*.googleapis.com", "https://*.gstatic.com", "https://*.google.com"]) expect(part(d)).toContain(h);
    expect(part("frame-src")).toBe("frame-src https://www.instagram.com https://*.google.com");
    expect(part("worker-src")).toBe("worker-src 'self' blob:");
  });
  it("só no app do motoboy e na tela do pedido", () => {
    for (const p of ["/motoboy", "/motoboy/entregas", "/pedido/abc", "/pedido/abc/avaliar"]) expect([p, mapsPage(p)]).toEqual([p, true]);
    for (const p of ["/", "/motoboys", "/motoboys/meu", "/pedidos", "/pedido", "/painel/pedidos", "/loja/motoboy"]) expect([p, mapsPage(p)]).toEqual([p, false]);
  });
  it("no proxy, só com as duas chaves", async () => {
    const csp = async (path: string) => (await proxy(new NextRequest(`http://x.teste${path}`))).headers.get("content-security-policy")!;
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "segredo-inventado-so-para-este-teste-1234567890");
    vi.stubEnv("GOOGLE_ROUTES_KEY", "x");
    vi.stubEnv("GOOGLE_MAPS_BROWSER_KEY", "");
    expect(await csp("/motoboy/entregas")).not.toMatch(google);
    vi.stubEnv("GOOGLE_MAPS_BROWSER_KEY", "y");
    expect(await csp("/motoboy/entregas")).toMatch(google);
    expect(await csp("/pedido/abc?t=1")).toMatch(google);
    expect(await csp("/motoboys")).not.toMatch(google);
    expect(await csp("/")).not.toMatch(google);
    vi.unstubAllEnvs();
  });
});

describe("imagens aceitas", () => {
  const id = "0b7c8a2e-1111-4222-8333-123456789abc";
  it("só o nosso storage", () => {
    expect(isOwnImage(`/api/uploads/${id}.webp`)).toBe(true);
    // sem saber qual é o nosso store, nenhum Blob passa na validação
    expect(isOwnImage(`https://abc123.public.blob.vercel-storage.com/uploads/${id}.png`)).toBe(false);
    expect(isOwnImage("https://evil.example.com/x.png")).toBe(false);
    expect(isOwnImage(`/api/uploads/../${id}.webp`)).toBe(false);
    expect(isOwnImage("javascript:alert(1)")).toBe(false);
  });

  it("só o nosso store do Vercel Blob passa (host tirado do token, como o SDK faz)", () => {
    // token falso montado em partes (o formato é o do SDK: vercel_blob_rw_<id>_<segredo>)
    const fakeToken = (id: string) => ["vercel", "blob", "rw", id, "x"].join("_");
    expect(ourBlobHost({ BLOB_READ_WRITE_TOKEN: fakeToken("StoreAbc1") })).toBe("storeabc1.public.blob.vercel-storage.com");
    expect(ourBlobHost({ BLOB_PUBLIC_HOST: "X.public.blob.vercel-storage.com" })).toBe("x.public.blob.vercel-storage.com");
    expect(ourBlobHost({})).toBeNull();

    const before = process.env.BLOB_READ_WRITE_TOKEN;
    process.env.BLOB_READ_WRITE_TOKEN = fakeToken("Abc123");
    try {
      expect(isOwnImage(`https://abc123.public.blob.vercel-storage.com/uploads/${id}.png`)).toBe(true);
      expect(isOwnImage(`https://outrastore.public.blob.vercel-storage.com/uploads/${id}.png`)).toBe(false);
    } finally {
      if (before === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
      else process.env.BLOB_READ_WRITE_TOKEN = before;
    }
  });

  it("o formulário recusa link de outro site e aceita vazio", () => {
    expect(imageUrl.safeParse("https://evil.example.com/x.png").success).toBe(false);
    expect(imageUrl.safeParse("").data).toBeNull();
    expect(imageUrl.safeParse(`/api/uploads/${id}.jpg`).data).toBe(`/api/uploads/${id}.jpg`);
  });
});
