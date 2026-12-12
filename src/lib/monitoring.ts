import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";

/**
 * Monitoramento sem serviço externo: cada erro vira uma linha de log em JSON
 * (aparece nos logs do Render/Vercel) e um registro agrupado no banco, que o
 * admin vê em /admin/erros. O mesmo erro só soma no contador.
 */

export type ErrorReport = {
  source: "SERVER" | "CLIENT";
  message: string;
  digest?: string | null;
  path?: string;
  routePath?: string;
  routeType?: string;
  stack?: string;
};

const RETENTION_DAYS = 30;

/** Tira a query (?t=segredo do pedido, ?next=…) e limita o tamanho */
export const cleanPath = (p: string | undefined) => (p ?? "").split(/[?#]/)[0].slice(0, 300);

/** Ids, números e hashes viram "#" para o mesmo erro agrupar */
const shape = (msg: string) =>
  msg
    .replace(/\b[a-z0-9]{20,}\b/gi, "#")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "#")
    .replace(/\d+/g, "#")
    .slice(0, 300);

export function errorFingerprint(r: Pick<ErrorReport, "source" | "message" | "routePath" | "path">) {
  const where = r.routePath || cleanPath(r.path).replace(/\/[a-z0-9]{20,}/gi, "/#");
  return createHash("sha1").update(`${r.source}|${shape(r.message)}|${where}`).digest("hex");
}

export async function recordError(r: ErrorReport) {
  const message = (r.message || "Erro sem mensagem").slice(0, 1000);
  const path = cleanPath(r.path);
  const data = {
    source: r.source,
    message,
    digest: r.digest?.slice(0, 100) || null,
    path,
    routePath: (r.routePath ?? "").slice(0, 200),
    routeType: (r.routeType ?? "").slice(0, 30),
    stack: (r.stack ?? "").slice(0, 4000),
  };
  // linha única em JSON: fácil de filtrar nos logs da hospedagem
  console.error(JSON.stringify({ level: "error", event: "app_error", ...data, stack: data.stack.split("\n").slice(0, 6).join("\n") }));
  try {
    const fingerprint = errorFingerprint(r);
    const now = new Date();
    await db.errorLog.upsert({
      where: { fingerprint },
      update: { count: { increment: 1 }, lastAt: now, message, digest: data.digest, path, stack: data.stack || undefined },
      create: { fingerprint, ...data },
    });
    if (Math.random() < 0.02) {
      await db.errorLog.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - RETENTION_DAYS * 86_400_000) } } });
    }
  } catch (e) {
    // banco fora do ar: fica só o log
    console.error("monitoring: não gravou o erro", e instanceof Error ? e.message : e);
  }
}
