import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { kitImage } from "@/lib/promo-kit-image";

const store = { name: "Lava Rápido do Zé", slug: "lava-rapido", brandColor: "#1D4ED8", logoUrl: null, kind: "service" as const };

async function png(piece: "cartaz" | "status", over: Partial<typeof store> = {}) {
  const res = await kitImage(piece, { ...store, ...over }, "https://vitraa.com.br");
  const buf = Buffer.from(await res.arrayBuffer());
  return { res, buf, meta: await sharp(buf).metadata() };
}

describe("imagens do kit", () => {
  it("cartaz sai em PNG no tamanho A4 (1240×1754), para baixar, sem cache público", async () => {
    const { res, buf, meta } = await png("cartaz");
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Disposition")).toBe('inline; filename="vitraa-cartaz-lava-rapido.png"');
    expect(buf.subarray(1, 4).toString()).toBe("PNG");
    expect([meta.width, meta.height]).toEqual([1240, 1754]);
  }, 30_000);

  it("imagem de status sai em 1080×1920", async () => {
    const { meta } = await png("status");
    expect([meta.width, meta.height]).toEqual([1080, 1920]);
  }, 30_000);

  it("nome longo, cor inválida e loja sem logo não quebram a imagem", async () => {
    const { meta } = await png("cartaz", { name: "Instalações e Manutenção de Ar-Condicionado São José dos Campos Ltda".repeat(2), brandColor: "azul", kind: "service" });
    expect(meta.width).toBe(1240);
  }, 30_000);
});
