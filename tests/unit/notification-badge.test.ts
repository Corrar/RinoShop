import { readFileSync } from "node:fs";
import sharp from "sharp";
import { expect, it } from "vitest";

it("símbolo do aviso no topo do Android tem fundo transparente (imagem cheia vira um quadrado)", async () => {
  const path = /badge: "(\/[^"]+)"/.exec(readFileSync("public/sw.js", "utf8"))![1];
  const { channels } = await sharp(`public${path}`).stats();
  expect(channels).toHaveLength(4);
  expect(channels[3].min).toBe(0);
  expect(channels[3].max).toBe(255);
});
