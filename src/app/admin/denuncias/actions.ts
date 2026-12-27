"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { hideReview, resolveReports, restoreReview } from "@/lib/reports";
import { decideReviewPhoto } from "@/lib/review-photo/server";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";
import { setStoreStatus } from "../lojas/actions";

function revalidateModeration(slug?: string) {
  revalidatePath("/admin/denuncias");
  revalidatePath("/admin", "layout");
  if (slug) revalidatePath(`/loja/${slug}`);
  revalidatePath("/painel/avaliacoes");
}

async function findReport(fd: FormData) {
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return { error: invalid(p.error), report: null };
  const report = await db.report.findUnique({
    where: { id: p.data.id },
    select: { id: true, target: true, reviewId: true, storeId: true, store: { select: { slug: true, name: true } } },
  });
  if (!report) return { error: fail("Denúncia não encontrada."), report: null };
  return { error: null, report };
}

/** Tira a avaliação do ar (some da loja e da nota) e fecha as denúncias dela */
export async function hideReportedReview(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { report, error } = await findReport(fd);
  if (!report) return error;
  if (report.target !== "REVIEW" || !report.reviewId) return fail("Esta denúncia não é de uma avaliação.");
  if (!(await hideReview(report.reviewId))) return fail("Avaliação não encontrada.");
  revalidateModeration(report.store.slug);
  return ok("Avaliação oculta. Ela saiu da loja e da nota média.");
}

/** Volta a mostrar uma avaliação oculta por engano */
export async function restoreReportedReview(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { report, error } = await findReport(fd);
  if (!report) return error;
  if (!report.reviewId) return fail("Esta denúncia não é de uma avaliação.");
  if (!(await restoreReview(report.reviewId))) return fail("Avaliação não encontrada.");
  revalidateModeration(report.store.slug);
  return ok("Avaliação de volta na loja.");
}

/** Suspende a loja (mesma ação da tela de lojas) e fecha as denúncias dela, ou do item denunciado */
export async function suspendReportedStore(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { report, error } = await findReport(fd);
  if (!report) return error;
  const form = new FormData();
  form.set("id", report.storeId);
  form.set("status", "SUSPENDED");
  const res = await setStoreStatus(null, form);
  if (!res?.ok) return res;
  if (report.target !== "REVIEW") await resolveReports(report.id, "SUSPEND_STORE");
  revalidateModeration(report.store.slug);
  return ok(`${report.store.name} suspensa: saiu do app.`);
}

/** a decisão vale para a foto que estava na tela, não para outra enviada depois */
const photoSchema = idSchema.extend({ photoUrl: z.string().min(1).max(1000) });

async function decidePhoto(fd: FormData, publish: boolean): Promise<ActionState> {
  await requireAdmin();
  const p = photoSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const done = await decideReviewPhoto(p.data.id, p.data.photoUrl, publish);
  if (!done) return fail("Esta foto mudou depois que você abriu a página. Atualize para ver como ela está agora.");
  revalidateModeration(done.slug);
  return ok(publish ? "Foto publicada na avaliação." : "Foto apagada. A nota e o comentário continuam na loja.");
}

/** Foto de avaliação que esperava conferência: publica */
export async function publishReviewPhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  return decidePhoto(fd, true);
}

/** Foto de avaliação que não segue as regras: apaga só a foto */
export async function removeReviewPhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  return decidePhoto(fd, false);
}

/** Analisou e não viu problema: fecha as denúncias abertas do mesmo conteúdo */
export async function dismissReport(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { report, error } = await findReport(fd);
  if (!report) return error;
  const count = await resolveReports(report.id, "NONE");
  revalidateModeration();
  return ok(count > 1 ? `${count} denúncias marcadas como resolvidas.` : "Denúncia marcada como resolvida.");
}
