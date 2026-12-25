import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { coverTopColor, logoTopColor, plainBarColor, readOwnImage, rememberSlow, storeBarColor } from "@/lib/cover-color";

const OTHER = "https://exemplo.com/uploads/31737bd6-ba7b-45f8-81d8-d9458d27aa9b.webp";
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function near(hex: string, want: number[], tolerance = 3) {
  rgb(hex).forEach((n, i) => expect(Math.abs(n - want[i]), `${hex} perto de ${want}`).toBeLessThanOrEqual(tolerance));
}

/** foto com faixas de cor, de cima para baixo: [cor, altura] */
async function stripes(width: number, bands: [string, number][]) {
  let top = 0;
  const layers = bands.map(([background, height]) => {
    const layer = { input: { create: { width, height, channels: 4 as const, background } }, left: 0, top };
    top += height;
    return layer;
  });
  return sharp({ create: { width, height: top, channels: 4, background: "#0000" } }).composite(layers).png().toBuffer();
}

describe("cor do alto da capa", () => {
  it("é a faixa de cima com a sombra que a capa tem", async () => {
    // 411x140: branco nos 30 px de cima, azul no resto
    near(await coverTopColor(await stripes(411, [["#ffffff", 30], ["#0000ff", 110]])), [175, 175, 175]);
  });

  it("vale a área que aparece no celular, não o alto do arquivo", async () => {
    // foto quadrada: o object-cover corta em cima e embaixo; o vermelho do alto não aparece
    near(await coverTopColor(await stripes(400, [["#ff0000", 100], ["#00ff00", 200], ["#ff0000", 100]])), [0, 175, 0]);
  });

  it("foto transparente usa o fundo do app, não preto", async () => {
    near(await coverTopColor(await stripes(411, [["#0000", 140]])), [167, 167, 166]);
  });

  it("arquivo que não é imagem dá erro (quem chama usa a cor da marca)", async () => {
    await expect(coverTopColor(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});

describe("sem foto de capa", () => {
  const brand = { coverUrl: null, logoUrl: null, brandColor: "#EE5641" };

  it("sem logo: a cor da marca como nos banners (promoBg)", () => {
    near(plainBarColor(brand), [216, 42, 19]);
    expect(plainBarColor({ ...brand, brandColor: "#888888" })).toBe("#e9452f");
  });

  it("com logo: o fundo claro da marca, e o logo a 80% por cima", async () => {
    const base = plainBarColor({ ...brand, logoUrl: "/api/uploads/x.webp" });
    near(base, [243, 191, 184]);
    // logo cinza: a saturação não muda nada; perto da borda o desfoque deixa passar o fundo
    const [r, g, b] = rgb(await logoTopColor(await stripes(200, [["#808080", 200]]), base));
    for (const n of [r, g, b]) expect(n).toBeGreaterThan(128);
    expect(r).toBeLessThan(170);
    // logo todo transparente: só o fundo
    near(await logoTopColor(await stripes(200, [["#0000", 200]]), base), rgb(base), 1);
  });
});

describe("de onde a foto vem", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("endereço de fora nunca é buscado: fica a cor da marca", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(await readOwnImage(OTHER)).toBeNull();
    expect(await readOwnImage("/api/uploads/../../.env")).toBeNull();
    const store = { coverUrl: OTHER, logoUrl: null, brandColor: "#EE5641" };
    expect(await storeBarColor(store)).toBe(plainBarColor(store));
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("conta demorada", () => {
  it("responde sem esperar, segue a conta e o próximo acesso usa a guardada", async () => {
    let finish = (_: string) => {};
    const run = vi.fn(() => new Promise<string>((ok) => (finish = ok)));
    const get = rememberSlow(run);
    const kept: Promise<unknown>[] = [];
    expect(await get("foto", 5, (w) => kept.push(w))).toBeNull();
    expect(kept).toHaveLength(1);
    // dois acessos juntos: uma conta só
    expect(await get("foto", 5)).toBeNull();
    finish("#123456");
    await kept[0];
    expect(await get("foto", 0)).toBe("#123456");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("falha não derruba nem repete a cada acesso; tenta de novo depois de 5 minutos", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const run = vi.fn<(k: string) => Promise<string>>().mockRejectedValueOnce(new Error("sem foto")).mockResolvedValue("#abcdef");
      const get = rememberSlow(run);
      expect(await get("foto", 50)).toBeNull();
      expect(await get("foto", 50)).toBeNull();
      expect(run).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + 6 * 60_000);
      expect(await get("foto", 50)).toBe("#abcdef");
    } finally {
      vi.useRealTimers();
    }
  });
});
