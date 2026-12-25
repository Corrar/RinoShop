/** A cor da capa é calculada uma vez por foto e fica no banco: servidor novo não refaz a conta. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const read = vi.fn();
vi.mock("@/lib/storage", async (orig) => ({ ...(await orig<typeof import("@/lib/storage")>()), readUpload: read }));

const url = `/api/uploads/${randomUUID()}.webp`;
const store = { coverUrl: url, logoUrl: null, brandColor: "#EE5641" };

beforeEach(() => vi.resetModules());
afterAll(async () => {
  await db.coverTone.deleteMany({ where: { key: { contains: url } } });
  await db.$disconnect();
});

it("servidor novo usa a cor guardada, sem ler a foto de novo", async () => {
  const data = await sharp({ create: { width: 411, height: 140, channels: 3, background: "#3060c0" } }).webp().toBuffer();
  read.mockResolvedValue({ data, type: "image/webp" });
  const first = await (await import("@/lib/cover-color")).storeBarColor(store, 5000);
  expect(read).toHaveBeenCalledTimes(1);
  await vi.waitFor(async () => expect(await db.coverTone.count({ where: { key: { contains: url } } })).toBe(1));

  vi.resetModules();
  const mod = await import("@/lib/cover-color");
  expect(first).not.toBe(mod.plainBarColor(store));
  expect(await mod.storeBarColor(store, 5000)).toBe(first);
  expect(read).toHaveBeenCalledTimes(1);
});
