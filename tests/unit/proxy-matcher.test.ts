/** Por onde o proxy passa: toda página leva a CSP, mesmo com ponto no endereço; arquivo de verdade fica fora. */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { unstable_doesMiddlewareMatch as matches } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { config } from "@/proxy";

const runs = (url: string) => matches({ config, nextConfig, url });
const PUBLIC = join(process.cwd(), "public");

describe("matcher do proxy", () => {
  it("página com ponto no endereço também passa", () => {
    for (const p of ["/", "/buscar", "/loja/acai", "/pedido/abc.def", "/pedido/abc.png", "/a/zz.zz", "/equipe/entrar/abc.def", "/redefinir-senha/x.y", "/painel/x.png", "/qualquer.html"])
      expect([p, runs(p)]).toEqual([p, true]);
    expect(runs("/api/pedido/x/pix")).toBe(true);
  });

  it("arquivo que existe não passa: tudo de public/ e os ícones e listas da raiz", () => {
    const files = readdirSync(PUBLIC, { withFileTypes: true }).filter((f) => f.name !== ".gitkeep").map((f) => (f.isDirectory() ? `/${f.name}/x.png` : `/${f.name}`));
    expect(files.length).toBeGreaterThan(5);
    const app = ["favicon.ico", "apple-icon.png"];
    for (const f of app) expect(existsSync(join(process.cwd(), "src/app", f))).toBe(true);
    for (const p of [...files, ...app.map((f) => `/${f}`), "/manifest.webmanifest", "/robots.txt", "/sitemap.xml", "/.well-known/assetlinks.json", "/calendario/abc/agenda.ics", "/_next/static/a.js"])
      expect([p, runs(p)]).toEqual([p, false]);
  });
});
