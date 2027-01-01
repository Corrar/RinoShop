/** Miniatura das fotos de fora: pequena, sempre imagem de verdade, e nunca guardada. */
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

let site: Buffer | null;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/link-read/fetch", () => ({ fetchPublic: async () => (site ? { url: new URL("https://site.exemplo/a.jpg"), type: "image/jpeg", bytes: site } : { code: "DOWN", error: "x" }) }));
let taken: [string, number, number, number][] = [];
let room = true;
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async (...a: [string, number, number, number]) => (taken.push(a), { ok: room, remaining: 0, retryAfterSec: 1 }) }));
const { linkThumb, takeLinkPhotos } = await import("@/lib/link-photos");

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#c33" } }).jpeg().toBuffer();
beforeEach(() => {
  taken = [];
  room = true;
  vi.stubEnv("ANTHROPIC_API_KEY", "chave-falsa-do-teste");
});

describe("miniatura", () => {
  it("vira um quadrado pequeno que a página pode mostrar", async () => {
    site = await photo(1600, 900);
    const url = await linkThumb("https://site.exemplo/a.jpg");
    expect(url).toMatch(/^data:image\/webp;base64,/);
    const { width, height } = await sharp(Buffer.from(url!.split(",")[1], "base64")).metadata();
    expect([width, height]).toEqual([300, 300]);
  });
  it("ícone, desenho, página e foto que não abre ficam de fora", async () => {
    site = await photo(64, 64);
    expect(await linkThumb("x")).toBeNull();
    for (const text of ['<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>', "<html>não achei</html>"]) {
      site = Buffer.from(text);
      expect(await linkThumb("x")).toBeNull();
    }
    site = null;
    expect(await linkThumb("x")).toBeNull();
  });
});

describe("cota da loja", () => {
  it("conta cada foto, por loja, e diz quando acabou", async () => {
    expect(await takeLinkPhotos({ id: "s1", status: "ACTIVE" }, "fotos", 4)).toBeNull();
    expect(taken[0].slice(2)).toEqual([3600, 4]);
    expect(taken[0][0]).toContain("s1");
    room = false;
    expect(await takeLinkPhotos({ id: "s1", status: "ACTIVE" }, "fotos", 4)).toMatch(/Continue mais tarde/);
  });
  it("leitura desligada ou loja suspensa não buscam nada", async () => {
    expect(await takeLinkPhotos({ id: "s1", status: "SUSPENDED" }, "fotos", 1)).not.toBeNull();
    vi.stubEnv("PRODUCT_PHOTO_AI", "0");
    expect(await takeLinkPhotos({ id: "s1", status: "ACTIVE" }, "fotos", 1)).not.toBeNull();
    expect(taken).toEqual([]);
  });
});
