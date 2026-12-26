import { rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_IMAGE_SIDE, readUpload, saveUpload, UPLOAD_DIR, UploadError } from "@/lib/storage";

const saved: string[] = [];
beforeAll(() => {
  // grava no disco (sem Blob e sem banco), dentro de storage/uploads
  delete process.env.BLOB_READ_WRITE_TOKEN;
  process.env.UPLOAD_STORAGE = "disk";
});
afterAll(async () => {
  await Promise.all(saved.map((n) => rm(path.join(UPLOAD_DIR, n), { force: true })));
});

async function upload(buf: Buffer, name: string, type: string) {
  const url = await saveUpload(new File([new Uint8Array(buf)], name, { type }));
  const file = url.split("/").pop()!;
  saved.push(file);
  return { url, file };
}

/** GIF comprido escrito à mão: cada quadro só tem um ponto, mas conta com a tela inteira (`side` x `side`) */
function longGif(side: number, frames: number) {
  const u16 = (n: number) => [n & 255, n >> 8];
  const frame = (i: number) => [
    0x21, 0xf9, 4, 0, ...u16(9), 0, 0, // 0,09 s por quadro
    0x2c, ...u16(i % side), ...u16(0), ...u16(1), ...u16(1), 0, 2, 2, 0x44, 1, 0,
  ];
  return Buffer.from([
    ...Buffer.from("GIF89a"), ...u16(side), ...u16(side), 0x80, 0, 0, 200, 55, 31, 255, 255, 255,
    ...Array.from({ length: frames }, (_, i) => frame(i)).flat(),
    0x3b,
  ]);
}

describe("upload de imagem", () => {
  it("foto grande de celular vira WebP de no máx. 1600px, sem EXIF/GPS", async () => {
    const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#c8371f" } })
      .jpeg({ quality: 95 })
      .withExif({ IFD0: { Make: "Celular", Copyright: "GPS 21.73S 50.72W" } })
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeTruthy();

    const { url, file } = await upload(photo, "foto.jpg", "image/jpeg");
    expect(url).toMatch(/^\/api\/uploads\/[a-f0-9-]{36}\.webp$/);
    const stored = await readUpload(file);
    expect(stored?.type).toBe("image/webp");
    const meta = await sharp(stored!.data).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width!, meta.height!)).toBe(MAX_IMAGE_SIDE);
    expect(meta.exif).toBeUndefined();
  });

  it("imagem pequena não é ampliada", async () => {
    const png = await sharp({ create: { width: 200, height: 120, channels: 4, background: "#fff" } }).png().toBuffer();
    const { file } = await upload(png, "logo.png", "image/png");
    const meta = await sharp((await readUpload(file))!.data).metadata();
    expect([meta.width, meta.height]).toEqual([200, 120]);
  });

  it("arquivo que diz ser imagem mas não é: recusado", async () => {
    await expect(upload(Buffer.from("<script>alert(1)</script>"), "x.png", "image/png")).rejects.toBeInstanceOf(UploadError);
    // cabeçalho de PNG com o resto quebrado
    const fake = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    await expect(upload(fake, "y.png", "image/png")).rejects.toThrow(/Não conseguimos abrir/);
  });

  it("GIF curto continua animado; longo demais diz o motivo, em vez de 'não conseguimos abrir'", async () => {
    const colors = Buffer.concat([0, 120, 240].map((v) => Buffer.alloc(40 * 40 * 3, v)));
    const short = await sharp(colors, { raw: { width: 40, height: 120, channels: 3, pageHeight: 40 } }).gif({ delay: [90, 90, 90] }).toBuffer();
    const { file } = await upload(short, "a.gif", "image/gif");
    const meta = await sharp((await readUpload(file))!.data, { animated: true }).metadata();
    expect([meta.format, meta.pages]).toEqual(["gif", 3]);

    // 1080 x 1080 com 45 quadros (4 s) passa do limite de pontos somados, mesmo com 1 KB
    const long = longGif(1080, 45);
    expect(long.length).toBeLessThan(2000);
    await expect(upload(long, "b.gif", "image/gif")).rejects.toThrow(/animação é longa demais/);
    // arquivo quebrado segue com o aviso de sempre
    await expect(upload(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(8)]), "c.gif", "image/gif")).rejects.toThrow(/Não conseguimos abrir/);
  });
});
