/** Sacola guardada no aparelho: a antiga continua lendo e a quantidade por medida fica. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let disk: Map<string, string>;
beforeEach(() => {
  disk = new Map();
  vi.resetModules();
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) },
  });
});
afterEach(() => vi.unstubAllGlobals());

const read = async (lines: unknown[]) => {
  const { CART_PREFIX, cartStore } = await import("@/components/site/cart/cart-storage");
  disk.set(`${CART_PREFIX}s1`, JSON.stringify({ v: 1, storeId: "s1", storeName: "Loja", storeSlug: "loja", lines, coupon: null, mode: null, updatedAt: 1 }));
  return cartStore("s1").get()?.lines;
};

it("sacola antiga lê igual, sem campo novo", async () => {
  expect(await read([{ key: "p", productId: "p", qty: 2, note: "sem cebola", options: ["a"] }])).toEqual([{ key: "p", productId: "p", qty: 2, note: "sem cebola", options: ["a"] }]);
});
it("guarda a quantidade por medida e ignora a estragada", async () => {
  const line = (amount: unknown) => ({ key: "p", productId: "p", qty: 1, note: "", amount });
  const got = await read([line(2000), line("2000"), line(-5), line(1.5), line(600_000)]);
  expect(got?.map((l) => l.amount)).toEqual([2000, undefined, undefined, undefined, undefined]);
  expect(got).toHaveLength(5);
});
it("a medida em que o cliente escolheu fica junto; desconhecida sai", async () => {
  const line = (unit: unknown, amount: unknown = 3000) => ({ key: "p", productId: "p", qty: 1, note: "", amount, unit });
  expect((await read([line("100g"), line("arroba"), line(undefined), line("kg", "x")]))?.map((l) => l.unit)).toEqual(["100g", undefined, undefined, undefined]);
});
it("quantos havia para montar volta junto; o número torto sai", async () => {
  const line = (steps: unknown) => ({ key: "p", productId: "p", qty: 1, note: "", steps });
  expect((await read([line(2), line("2"), line(0), line(1.5)]))?.map((l) => l.steps)).toEqual([2, undefined, undefined, undefined]);
});
it("item que vem mais de um: todas as escolhas voltam, e duas montagens que começam igual não se misturam", async () => {
  const { addLine, MAX_LINE_OPTIONS } = await import("@/lib/cart");
  const options = Array.from({ length: 200 }, (_, i) => `m${1 + (i % 6)}-escolha${String(i).padStart(4, "0")}`);
  const lines = addLine(addLine([], "p", 1, "", options), "p", 1, "", [...options.slice(0, -1), "m6-outra"]);
  expect(await read(lines)).toEqual(lines);
  expect((await read([{ key: "p", productId: "p", qty: 1, note: "", options: Array(MAX_LINE_OPTIONS + 5).fill("a") }]))?.[0].options).toHaveLength(MAX_LINE_OPTIONS);
});
