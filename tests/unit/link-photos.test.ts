/** Trazer pelo link, lado da tela: qual foto é de qual item, e as que ainda faltam trazer, guardadas no aparelho. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropPhotos, keepPhotos, photosStore, photosText } from "@/components/painel/link/pending";
import { linkTitle, linkWord } from "@/components/painel/link/texts";
import { MAX_LINK_PHOTOS } from "@/components/painel/link/limits";
import { emptyWork, fromDraft, photosOf, toDraft, withPics, type Work } from "@/components/painel/photo/work";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (key: string, name: string, photo?: number): PhotoRow => ({ key, name, price: "20,00", priceType: "FIXED", description: "", section: "Lanches", unsure: false, ...(photo == null ? {} : { photo }) }) as PhotoRow;
const work = (...items: PhotoRow[]): Work => ({ ...emptyWork(), items });
const pic = (n: number, site = "site.exemplo") => ({ n, url: `https://${site}/${n}.jpg`, label: "" });
const one = (i: number) => ({ name: `Item ${i}`, section: "Lanches", url: `https://site.exemplo/${i}.jpg` });

describe("a foto de cada item lido", () => {
  it("vai pelo número da página, e o número que não existe fica sem foto", () => {
    const w = withPics(work(row("r0", "Xis", 2), row("r1", "Suco"), row("r2", "Pastel", 9)), [], [pic(1), pic(2)]);
    expect(w.pics).toEqual({ r0: "https://site.exemplo/2.jpg" });
  });
  it("o segundo link não troca a foto do primeiro: o número recomeça em cada página", () => {
    const first = withPics(work(row("r0", "Xis", 1)), [], [pic(1, "um.exemplo")]);
    const second = withPics({ ...first, items: [...first.items, row("b1r0", "Suco", 1)] }, first.items, [pic(1, "dois.exemplo")]);
    expect(second.pics).toEqual({ r0: "https://um.exemplo/1.jpg", b1r0: "https://dois.exemplo/1.jpg" });
  });
  it("item que veio de uma foto do cardápio ganha a da página", () => {
    const before = [row("r0", "Xis")];
    expect(withPics(work(row("r0", "Xis", 3)), before, [pic(3)]).pics).toEqual({ r0: "https://site.exemplo/3.jpg" });
  });
  it("volta junto com a lista guardada, e a guardada de antes abre sem fotos", () => {
    const w = withPics(work(row("r0", "Xis", 1)), [], [pic(1)]);
    expect(fromDraft(JSON.parse(JSON.stringify(toDraft(w))), "food")?.pics).toEqual(w.pics);
    const { pics: _pics, ...more } = toDraft(w).more!;
    void _pics;
    expect(fromDraft({ rows: w.items, more }, "food")?.pics).toEqual({});
  });
  it("leva o nome corrigido, e o item tirado não leva foto", () => {
    const w = withPics(work(row("r0", "Xis", 1), row("r1", "Suco", 2)), [], [pic(1), pic(2)]);
    expect(photosOf({ ...w, items: [{ ...w.items[0], name: "Xis da casa" }] })).toEqual([{ name: "Xis da casa", section: "Lanches", url: pic(1).url }]);
  });
});

describe("fotos que faltam trazer", () => {
  let disk: Map<string, string>;
  let n = 0;
  const shop = () => `link-${n++}`;
  beforeEach(() => {
    disk = new Map();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const left = (slug: string) => photosStore(slug).get()?.list.map((p) => p.name) ?? [];

  it("saem uma parte por vez, e a última limpa o aparelho", () => {
    const a = shop();
    keepPhotos(a, [one(1), one(2), one(3)]);
    dropPhotos(a, [one(1), one(2)]);
    expect(left(a)).toEqual(["Item 3"]);
    dropPhotos(a, [one(3)]);
    expect([photosStore(a).get(), disk.size]).toEqual([null, 0]);
  });
  it("outra importação soma nas que faltavam, sem repetir, até o teto", () => {
    const a = shop();
    keepPhotos(a, [one(1), one(2)]);
    keepPhotos(a, [{ ...one(2), url: "https://site.exemplo/nova.jpg" }, one(3)]);
    expect(photosStore(a).get()?.list).toEqual([{ ...one(2), url: "https://site.exemplo/nova.jpg" }, one(3), one(1)]);
    keepPhotos(a, Array.from({ length: 200 }, (_, i) => one(i)));
    expect(left(a)).toHaveLength(MAX_LINK_PHOTOS);
  });
  it("uma semana depois não aparecem mais", () => {
    vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z") });
    const a = shop();
    keepPhotos(a, [one(1)]);
    vi.setSystemTime(new Date("2027-01-09T12:00:00Z"));
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => `${disk.get(k)} `, setItem: () => {}, removeItem: () => {} } });
    expect(photosStore(a).get()).toBeNull();
  });
  it("o texto concorda com o número", () => {
    expect([photosText(1), photosText(28)]).toEqual(["1 foto esperando você", "28 fotos esperando você"]);
  });
});

describe("a palavra de cada loja", () => {
  it("cardápio, catálogo ou tabela de preços", () => {
    expect((["food", "fashion", "retail", "service"] as const).map(linkWord)).toEqual(["cardápio", "catálogo", "catálogo", "tabela de preços"]);
    expect(linkTitle("service")).toBe("Link da sua tabela de preços ou site");
    expect(linkTitle("food")).toBe("Link do seu cardápio ou site");
  });
});
