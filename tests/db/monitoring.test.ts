import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleanPath, errorFingerprint, recordError } from "@/lib/monitoring";
import { onRequestError } from "@/instrumentation";

const TAG = "VitestMonitor";

afterAll(async () => {
  await db.errorLog.deleteMany({ where: { message: { contains: TAG } } });
  await db.$disconnect();
});

describe("monitoramento", () => {
  it("tira a query do caminho (o link do pedido leva segredo)", () => {
    expect(cleanPath("/pedido/abc?t=segredo#x")).toBe("/pedido/abc");
  });

  it("o mesmo erro com ids diferentes agrupa", () => {
    const a = errorFingerprint({ source: "SERVER", message: "Pedido cmxjpncck000h7dbzgfcze9fb sumiu 12", path: "/x" });
    const b = errorFingerprint({ source: "SERVER", message: "Pedido cmxdvsdju00127dl374po9avf sumiu 99", path: "/x" });
    expect(a).toBe(b);
    expect(errorFingerprint({ source: "CLIENT", message: "Pedido x sumiu", path: "/x" })).not.toBe(a);
  });

  it("grava, soma no contador e não guarda a query", async () => {
    await recordError({ source: "CLIENT", message: `${TAG} quebrou`, path: "/pedido/1?t=segredo" });
    await recordError({ source: "CLIENT", message: `${TAG} quebrou`, path: "/pedido/1?t=outro" });
    const rows = await db.errorLog.findMany({ where: { message: { contains: TAG }, source: "CLIENT" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
    expect(rows[0].path).toBe("/pedido/1");
  });

  it("onRequestError registra erro do servidor com a rota", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    const err = Object.assign(new Error(`${TAG} no servidor`), { digest: "123" });
    await onRequestError(
      err,
      { path: "/loja/x?ref=1", method: "GET", headers: {} },
      { routerKind: "App Router", routePath: "/(site)/loja/[slug]", routeType: "render", renderSource: "server-rendering", revalidateReason: undefined },
    );
    const row = await db.errorLog.findFirstOrThrow({ where: { message: { contains: TAG }, source: "SERVER" } });
    expect(row).toMatchObject({ path: "/loja/x", routePath: "/(site)/loja/[slug]", routeType: "GET render", digest: "123" });
  });
});
