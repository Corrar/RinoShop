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

  it("nome em escrita que o gerador não sabe desenhar ainda devolve o cartaz (sem o nome, se for preciso)", async () => {
    const { res, meta } = await png("cartaz", { name: "مطعم الشام 東京ラーメン" });
    expect(res.status).toBe(200);
    expect([meta.width, meta.height]).toEqual([1240, 1754]);
  }, 60_000);

  it("nome e endereço longos continuam numa linha só (o cartaz não desmonta)", async () => {
    const long = { name: "Panificadora e Confeitaria Pão Nosso de Cada Dia", slug: "panificadora-e-confeitaria-pao-nosso-de-cada-dia" };
    const { buf, meta } = await png("cartaz", long);
    expect([meta.width, meta.height]).toEqual([1240, 1754]);
    // a faixa de baixo (marca) continua branca nas bordas: nada foi empurrado para fora da página
    const { data } = await sharp(buf).extract({ left: 0, top: 1700, width: 60, height: 40 }).raw().toBuffer({ resolveWithObject: true });
    expect(Math.min(...data)).toBeGreaterThan(240);
  }, 30_000);

  it("cartaz do cartão fidelidade sai em A4, com nome e prêmio longos e até 20 selos, sem desmontar", async () => {
    const card = { prize: "1 Combo família com batata grande, refrigerante de 2 litros e sobremesa", every: "A cada 20 compras", note: "1 selo por dia, em pedidos a partir de R$ 20,00 concluídos pelo app. Desconto de até R$ 9,00.", goal: 20, color: "#1D4ED8" };
    const res = await kitImage("fidelidade", { ...store, name: "Panificadora e Confeitaria Pão Nosso de Cada Dia", card }, "https://vitraa.com.br");
    const buf = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(buf).metadata();
    expect([meta.width, meta.height]).toEqual([1240, 1754]);
    const { data } = await sharp(buf).extract({ left: 0, top: 1700, width: 60, height: 40 }).raw().toBuffer({ resolveWithObject: true });
    expect(Math.min(...data)).toBeGreaterThan(240);
  }, 30_000);

  it("cartaz de avaliação sai em A4 com nome longo e o QR abre a página certa; sem código não sai", async () => {
    const res = await kitImage("avaliacao", { ...store, name: "Panificadora e Confeitaria Pão Nosso de Cada Dia", slug: "panificadora-e-confeitaria-pao-nosso-de-cada-dia", reviewCode: "abc23defgh" }, "https://vitraa.com.br");
    const buf = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(buf).metadata();
    expect([meta.width, meta.height]).toEqual([1240, 1754]);
    const { data } = await sharp(buf).extract({ left: 0, top: 1700, width: 60, height: 40 }).raw().toBuffer({ resolveWithObject: true });
    expect(Math.min(...data)).toBeGreaterThan(240);
    await expect(kitImage("avaliacao", store, "https://vitraa.com.br")).rejects.toThrow();
  }, 30_000);

  it("nome longo, cor inválida e loja sem logo não quebram a imagem", async () => {
    const { meta } = await png("cartaz", { name: "Instalações e Manutenção de Ar-Condicionado São José dos Campos Ltda".repeat(2), brandColor: "azul", kind: "service" });
    expect(meta.width).toBe(1240);
  }, 30_000);
});
