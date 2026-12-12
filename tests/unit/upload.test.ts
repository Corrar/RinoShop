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
});
