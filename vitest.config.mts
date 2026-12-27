import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": src,
      // módulos de servidor podem ser importados nos testes (fora do Next)
      "server-only": fileURLToPath(new URL("./tests/stubs/empty.ts", import.meta.url)),
      "next/font/local": fileURLToPath(new URL("./tests/stubs/local-font.ts", import.meta.url)),
    },
  },
  test: {
    // DATABASE_URL etc. do .env local (no CI vêm do workflow)
    env: { ...loadEnv("test", process.cwd(), ""), TZ: "UTC" },
    include: ["tests/**/*.test.ts"],
    // os testes de banco mexem nas mesmas lojas: um arquivo por vez
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
