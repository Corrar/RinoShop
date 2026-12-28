/** As rotas de arquivo do motoboy levam id na URL: passam pela checagem do byte nulo do proxy. */
import { readFileSync } from "node:fs";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "@/proxy";

const runs = (path: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: `https://vitraa.teste${path}` });

describe("proxy nas rotas do motoboy", () => {
  it("roda no envio e na leitura; as outras APIs continuam de fora", () => {
    expect(runs("/api/motoboy/arquivo")).toBe(true);
    expect(runs("/api/motoboy/cmabc/arquivo/PHOTO")).toBe(true);
    expect(runs("/api/orcamento/cmabc/foto/x")).toBe(true);
    expect(runs("/api/matricula/cmabc")).toBe(true);
    for (const path of ["/api/upload", "/api/cron/agendados", "/api/queues/motoboy", "/_next/static/a.js"]) expect(runs(path), path).toBe(false);
  });
  it("byte nulo no id responde 400; endereço normal segue", async () => {
    expect((await proxy(new NextRequest("https://vitraa.teste/api/motoboy/a%00b/arquivo/PHOTO"))).status).toBe(400);
    expect((await proxy(new NextRequest("https://vitraa.teste/api/motoboy/ab/arquivo/PHOTO"))).status).toBe(200);
  });
  it("o matcher é texto fixo no arquivo: o Next lê no build e ignora variável", () => {
    expect(readFileSync("src/proxy.ts", "utf8")).toMatch(/matcher: \[("[^"]*"(, )?)+\]/);
  });
});
