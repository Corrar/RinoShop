import { existsSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "" }), JetBrains_Mono: () => ({ variable: "" }) }));
import { APPLE_SPLASH } from "@/lib/apple-splash";
import { metadata } from "@/app/layout";

describe("tela de abertura no iPhone", () => {
  it("cada tamanho de tela tem a sua imagem, e a imagem existe", () => {
    expect(APPLE_SPLASH.length).toBeGreaterThanOrEqual(10);
    expect(new Set(APPLE_SPLASH.map((s) => s.media)).size).toBe(APPLE_SPLASH.length);
    for (const s of APPLE_SPLASH) expect(existsSync(`public${s.url}`)).toBe(true);
  });

  it("o layout declara as telas para o app instalado", () => {
    const apple = metadata.appleWebApp as { startupImage?: unknown[] };
    expect(apple.startupImage).toHaveLength(APPLE_SPLASH.length);
  });
});
