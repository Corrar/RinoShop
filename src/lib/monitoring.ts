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
/** avisa o admin quando um erro aparece pela 1ª vez e quando ele chega a 10 e 100 vezes */
const ALERT_AT = new Set([1, 10, 100]);
const ALERT_GAP_MS = 10 * 60_000;
const g = globalThis as unknown as { __lastErrorAlert?: number };

/**
 * Aviso do erro para os admins: push no celular (quem ativou avisos no app) e e-mail
 * (se o Resend estiver configurado). No máximo um a cada 10 min por servidor, para uma
 * avalanche de erros não virar avalanche de avisos. Falhar aqui nunca gera outro erro.
 */
async function alertAdmins(r: { source: string; message: string; path: string; count: number }) {
  const now = Date.now();
  if (now - (g.__lastErrorAlert ?? 0) < ALERT_GAP_MS) return;
  g.__lastErrorAlert = now;
  try {
    // import tardio: push/email puxam módulos que também registram erros
    const [{ sendPushToUser }, { sendEmail, emailEnabled, buttonEmail }, { siteUrl }] = await Promise.all([
      import("./push"),
      import("./email"),
      import("./site"),
    ]);
    const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true, email: true } });
    const title = r.count === 1 ? "Erro novo na Vitraa" : `Erro repetido ${r.count} vezes`;
    // erro do navegador chega de fora (qualquer um posta em /api/erro): o texto dele não vai
    // no e-mail/push, para ninguém usar o aviso da plataforma como isca
    const body =
      r.source === "CLIENT"
        ? "Navegador · erro novo na tela de um cliente. Detalhes em Admin › Erros."
        : `Servidor · ${r.path || "sem página"} · ${r.message.slice(0, 120)}`;
    const url = `${siteUrl()}/admin/erros`;
    const mail = buttonEmail({
      title,
      intro: body,
      button: "Ver em Admin › Erros",
      url,
      outro: "Você recebe no máximo um aviso a cada 10 minutos. Depois de resolver, limpe a lista em Admin › Erros.",
      eyebrow: "Monitoramento",
    });
    await Promise.allSettled(
      admins.flatMap((a) => [
        sendPushToUser(a.id, { title, body, url: "/admin/erros", tag: "app-error" }),
        emailEnabled() ? sendEmail(a.email, title, mail.html, mail.text) : null,
      ]),
    );
  } catch (e) {
    console.error("monitoring: aviso não enviado", e instanceof Error ? e.message : e);
  }
}

/**
 * Tira a query (?t=segredo do pedido, ?next=…), esconde segredos do caminho (link da agenda,
 * link de redefinir senha/convite, qualquer token longo) e limita o tamanho.
 */
export const cleanPath = (p: string | undefined) =>
  (p ?? "")
    .split(/[?#]/)[0]
    .replace(/\/calendario\/[^/]+/g, "/calendario/[segredo]")
    .replace(/\/redefinir-senha\/[^/]+/g, "/redefinir-senha/[segredo]")
    // trecho longo e aleatório (base64url com maiúscula ou "_"): token; slugs e ids do banco são minúsculos
    .replace(/\/(?=[A-Za-z0-9_-]*[A-Z_])[A-Za-z0-9_-]{20,}(?=\/|$)/g, "/[segredo]")
    .slice(0, 300);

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
    const row = await db.errorLog.upsert({
      where: { fingerprint },
      update: { count: { increment: 1 }, lastAt: now, message, digest: data.digest, path, stack: data.stack || undefined },
      create: { fingerprint, ...data },
      select: { count: true },
    });
    if (ALERT_AT.has(row.count)) await alertAdmins({ source: data.source, message, path, count: row.count });
    if (Math.random() < 0.02) {
      await db.errorLog.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - RETENTION_DAYS * 86_400_000) } } });
    }
  } catch (e) {
    // banco fora do ar: fica só o log
    console.error("monitoring: não gravou o erro", e instanceof Error ? e.message : e);
  }
}
