import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { multilineText } from "@/components/painel/schemas";
import { db } from "./db";
import { recalcStoreRating } from "./ratings";
import { REPORT_DETAILS_MAX, REPORT_REASON_CODES } from "./report-reasons";

/**
 * Denúncias de conteúdo de usuário (avaliações, itens e lojas) e moderação pelo admin.
 * Política de conteúdo gerado por usuário do Google Play: quem usa o app precisa conseguir
 * denunciar pelo próprio app, e o admin precisa conseguir tirar o conteúdo do ar.
 */

export const reportSchema = z
  .object({
    target: z.enum(["REVIEW", "STORE", "PRODUCT"]),
    id: z.string().min(1).max(40),
    reason: z.enum(REPORT_REASON_CODES, "Escolha um motivo."),
    details: multilineText(REPORT_DETAILS_MAX).default(""),
  })
  .refine((r) => r.reason !== "OTHER" || r.details.length >= 5, {
    path: ["details"],
    message: "Conte em poucas palavras o que aconteceu.",
  });

export type ReportInput = z.infer<typeof reportSchema>;
export type Reporter = { userId?: string | null; visitor?: string | null };
export type CreateReportResult =
  | { ok: true; created: boolean; storeName: string; first: boolean }
  | { ok: false; message: string };

/** Hash do IP de quem denuncia sem conta (identifica repetição sem guardar o IP); a faxina diária o apaga depois de um dia (lib/retention.ts) */
export function reportVisitor(ip: string) {
  return createHash("sha256").update(`${process.env.AUTH_SECRET}|report|${ip}`).digest("hex").slice(0, 24);
}

/** As denúncias do mesmo conteúdo */
function sameContent(r: { target: string; storeId: string; reviewId: string | null; productId: string | null }) {
  if (r.target === "REVIEW") return { target: "REVIEW", reviewId: r.reviewId };
  if (r.target === "PRODUCT") return { target: "PRODUCT", storeId: r.storeId, productId: r.productId };
  return { target: "STORE", storeId: r.storeId };
}

/**
 * Grava a denúncia. A mesma pessoa denunciando o mesmo conteúdo de novo (enquanto a primeira
 * está aberta) não cria outra linha. `first` diz se é a primeira denúncia aberta daquele
 * conteúdo (só então vale avisar os admins).
 */
export async function createReport(input: ReportInput, who: Reporter): Promise<CreateReportResult> {
  const userId = who.userId ?? null;
  const visitor = userId ? null : (who.visitor ?? null);
  if (!userId && !visitor) return { ok: false, message: "Não foi possível enviar a denúncia." };

  let storeId: string;
  let storeName: string;
  let reviewId: string | null = null;
  let productId: string | null = null;
  if (input.target === "REVIEW") {
    const review = await db.review.findUnique({
      where: { id: input.id },
      select: { id: true, userId: true, hiddenAt: true, store: { select: { id: true, name: true } } },
    });
    if (!review || review.hiddenAt) return { ok: false, message: "Avaliação não encontrada." };
    if (userId && review.userId === userId) return { ok: false, message: "Você não pode denunciar a sua própria avaliação." };
    storeId = review.store.id;
    storeName = review.store.name;
    reviewId = review.id;
  } else if (input.target === "PRODUCT") {
    // a loja sai do próprio item, nunca do que o navegador mandou
    const product = await db.product.findFirst({
      where: { id: input.id, store: { deletedAt: null, status: { not: "DELETED" } } },
      select: { id: true, store: { select: { id: true, name: true, ownerId: true } } },
    });
    if (!product) return { ok: false, message: "Item não encontrado." };
    if (userId && product.store.ownerId === userId) return { ok: false, message: "Você não pode denunciar um item da sua própria loja." };
    storeId = product.store.id;
    storeName = product.store.name;
    productId = product.id;
  } else {
    const store = await db.store.findFirst({
      where: { id: input.id, deletedAt: null, status: { not: "DELETED" } },
      select: { id: true, name: true, ownerId: true },
    });
    if (!store) return { ok: false, message: "Loja não encontrada." };
    if (userId && store.ownerId === userId) return { ok: false, message: "Você não pode denunciar a sua própria loja." };
    storeId = store.id;
    storeName = store.name;
  }

  const targetWhere = sameContent({ target: input.target, storeId, reviewId, productId });
  const mine = await db.report.findFirst({
    where: { ...targetWhere, status: "OPEN", ...(userId ? { reporterId: userId } : { visitor }) },
    select: { id: true },
  });
  if (mine) return { ok: true, created: false, storeName, first: false };

  const others = await db.report.count({ where: { ...targetWhere, status: "OPEN" } });
  await db.report.create({
    data: { target: input.target, storeId, reviewId, productId, reason: input.reason, details: input.details, reporterId: userId, visitor },
  });
  return { ok: true, created: true, storeName, first: others === 0 };
}

export type Resolution = "HIDE_REVIEW" | "SUSPEND_STORE" | "NONE";

/** Fecha todas as denúncias abertas do mesmo conteúdo da denúncia `reportId` */
export async function resolveReports(reportId: string, resolution: Resolution) {
  const report = await db.report.findUnique({ where: { id: reportId }, select: { target: true, storeId: true, reviewId: true, productId: true } });
  if (!report) return 0;
  // item apagado: não dá mais para saber quais denúncias eram do mesmo item, então fecha só esta
  const same = report.target === "PRODUCT" && !report.productId ? { id: reportId } : sameContent(report);
  const { count } = await db.report.updateMany({
    where: { ...same, status: "OPEN" },
    data: { status: "RESOLVED", resolution, resolvedAt: new Date() },
  });
  return count;
}

/** Oculta a avaliação (some da loja e da nota) e fecha as denúncias dela */
export async function hideReview(reviewId: string) {
  const review = await db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId }, select: { id: true, storeId: true, hiddenAt: true } });
    if (!r) return null;
    if (!r.hiddenAt) await tx.review.update({ where: { id: r.id }, data: { hiddenAt: new Date() } });
    await recalcStoreRating(tx, r.storeId);
    await tx.report.updateMany({
      where: { target: "REVIEW", reviewId: r.id, status: "OPEN" },
      data: { status: "RESOLVED", resolution: "HIDE_REVIEW", resolvedAt: new Date() },
    });
    return r;
  });
  return review;
}

/** Desfaz a ocultação (admin mudou de ideia) */
export async function restoreReview(reviewId: string) {
  return db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId }, select: { id: true, storeId: true } });
    if (!r) return null;
    await tx.review.update({ where: { id: r.id }, data: { hiddenAt: null } });
    await recalcStoreRating(tx, r.storeId);
    return r;
  });
}

/** Fila do admin: abertas primeiro (mais antigas no topo) e as últimas resolvidas */
export async function listReports() {
  const select = {
    id: true,
    target: true,
    reason: true,
    details: true,
    status: true,
    resolution: true,
    resolvedAt: true,
    createdAt: true,
    reporter: { select: { name: true, email: true, role: true } },
    store: {
      select: { id: true, name: true, slug: true, status: true, ownerId: true, owner: { select: { active: true } }, category: { select: { active: true } } },
    },
    product: { select: { id: true, name: true, description: true, imageUrl: true, photos: true, section: true } },
    review: { select: { id: true, rating: true, comment: true, photoUrl: true, hiddenAt: true, createdAt: true, user: { select: { name: true, email: true } } } },
  } as const;
  const [open, resolved] = await Promise.all([
    db.report.findMany({ where: { status: "OPEN" }, select, orderBy: { createdAt: "asc" }, take: 200 }),
    db.report.findMany({ where: { status: "RESOLVED" }, select, orderBy: { resolvedAt: "desc" }, take: 20 }),
  ]);
  return { open, resolved };
}

export type ReportRow = Awaited<ReturnType<typeof listReports>>["open"][number];
