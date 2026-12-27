import { describe, expect, it } from "vitest";
import { buildCsp } from "@/lib/csp";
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
