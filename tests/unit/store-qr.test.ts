/** Cartaz de avaliação com a cara da loja: a cor vem da logo e o QR code pronto continua legível. */
import jsQR from "jsqr";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { kitImage } from "@/lib/promo-kit-image";
import { contrastOnWhite, deepen, storeMark } from "@/lib/store-qr";

const svg = (body: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">${body}</svg>`)).png().toBuffer();
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const store = { name: "Panificadora e Confeitaria Pão Nosso de Cada Dia", slug: "pao-nosso", brandColor: "#C9B8FF", logoUrl: null as string | null, kind: "service" as const, reviewCode: "abc23defgh" };
const BASE = "https://vitraa.com.br";

afterEach(() => vi.unstubAllGlobals());

describe("cor da loja", () => {
  it("sempre escura o bastante para a câmera, sem mexer na que já é", () => {
    for (const c of ["#C9B8FF", "#FFB938", "#FF8FB1", "#6CC4FF", "#FFFFFF", "#BCBAB4", "#FFFF00", "#00FF88"]) expect(contrastOnWhite(deepen(c)), c).toBeGreaterThanOrEqual(5.5);
    expect(deepen("#0D3877")).toBe("#0D3877");
  });
  it("vem da logo, e não da cor cadastrada", async () => {
    const [r, g, b] = rgb((await storeMark(await svg('<rect width="200" height="200" fill="#FFD21F"/><circle cx="100" cy="100" r="60" fill="#B3400F"/>'), "#6CC4FF")).color);
    expect(r).toBeGreaterThan(150);
    expect(b).toBeLessThan(60);
    expect(g).toBeLessThan(100);
  });
  it("logo preta fica em preto; branca com fundo transparente ganha a cor da loja atrás; arquivo ruim usa a cor da loja", async () => {
    expect((await storeMark(await svg('<rect width="200" height="200" fill="#000"/><circle cx="100" cy="100" r="20" fill="#fff"/>'), "#FF7A45")).color).toBe("#1A1A1A");
    const own = deepen("#FF7A45");
    expect(await storeMark(await svg('<circle cx="100" cy="100" r="50" fill="#fff"/>'), "#FF7A45")).toEqual({ color: own, background: own });
    expect(await storeMark(Buffer.from("isto não é imagem"), "#FF7A45")).toEqual({ color: own, background: own });
  });
});

describe("cartaz de avaliação", () => {
  const draw = async (over: Partial<typeof store> = {}) => Buffer.from(await (await kitImage("avaliacao", { ...store, ...over }, BASE)).arrayBuffer());
  /** lê o cartaz como a câmera: menor e um pouco desfocado */
  const read = async (png: Buffer, width: number, blur: number) => {
    const { data, info } = await sharp(png).resize(width).blur(blur).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
  };

  it("sai em A4 de 300 dpi, o QR abre o endereço curto e nada sai da página com nome longo", async () => {
    const png = await draw();
    const { width, height } = await sharp(png).metadata();
    expect([width, height]).toEqual([2480, 3508]);
    for (const [w, blur] of [[1240, 0.5], [620, 0.8]] as const) expect(await read(png, w, blur), `${w}px`).toBe(`${BASE}/a/abc23defgh`);
    const foot = await sharp(await sharp(png).extract({ left: 0, top: 3440, width: 2480, height: 60 }).toBuffer()).stats();
    expect(Math.min(...foot.channels.map((c) => c.min))).toBeGreaterThan(240);
  }, 30_000);

  it("com logo escura cobrindo o centro, continua legível", async () => {
    const logo = await svg('<rect width="200" height="200" fill="#C2185B"/>');
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(logo)));
    const png = await draw({ logoUrl: "/api/uploads/00000000-0000-0000-0000-000000000000.png" });
    expect(await read(png, 1240, 0.5)).toBe(`${BASE}/a/abc23defgh`);
    // a logo está mesmo no centro do código
    const { data } = await sharp(png).extract({ left: 1236, top: 1900, width: 8, height: 8 }).raw().toBuffer({ resolveWithObject: true });
    expect([data[0], data[1], data[2]]).toEqual([194, 24, 91]);
  }, 30_000);

  it("nome misto fica com a parte que a fonte desenha", async () => {
    expect((await draw({ name: "Sushi Yama 寿司" })).equals(await draw({ name: "Sushi Yama" }))).toBe(true);
  }, 30_000);

  it("nome em escrita que a fonte não tem: sai sem o nome, e não com quadradinhos", async () => {
    const top = await sharp(await sharp(await draw({ name: "متجر الورد" })).extract({ left: 0, top: 200, width: 2480, height: 150 }).toBuffer()).stats();
    expect(Math.min(...top.channels.map((c) => c.min))).toBe(255);
  }, 30_000);

  it("sem código da loja não sai", async () => {
    await expect(kitImage("avaliacao", { ...store, reviewCode: undefined }, BASE)).rejects.toThrow();
  });
});
