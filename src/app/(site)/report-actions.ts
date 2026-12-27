"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { notifyAdmins } from "@/lib/push";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { reportReasonLabel, type ReportTarget } from "@/lib/report-reasons";
import { createReport, reportSchema, reportVisitor } from "@/lib/reports";

export type ReportState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const TITLES: Record<ReportTarget, string> = { REVIEW: "Avaliação denunciada", STORE: "Loja denunciada", PRODUCT: "Item denunciado" };

/**
 * Denúncia de avaliação, item ou loja, pelo app. Vale com conta (cliente ou lojista) e sem conta
 * (visitante, com limite por IP). A primeira denúncia de cada conteúdo avisa os admins.
 */
export async function reportContent(_prev: ReportState, fd: FormData): Promise<ReportState> {
  const parsed = reportSchema.safeParse({
    target: fd.get("target"),
    id: fd.get("id"),
    reason: fd.get("reason") ?? "",
    details: fd.get("details") ?? "",
  });
  if (!parsed.success) {
    const errors = z.flattenError(parsed.error).fieldErrors as Record<string, string[]>;
    return { ok: false, message: Object.values(errors).flat()[0] ?? "Confira a denúncia.", errors };
  }

  const user = await getCurrentUser();
  const visitor = user ? null : reportVisitor(await clientIp());
  const limit = user ? await rateLimit(`report:u:${user.id}`, 10, 60 * 60) : await rateLimit(`report:v:${visitor}`, 5, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas denúncias seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };

  const r = await createReport(parsed.data, { userId: user?.id, visitor });
  if (!r.ok) return { ok: false, message: r.message };

  if (r.first) {
    const what = TITLES[parsed.data.target];
    after(async () => {
      // teto geral: uma enxurrada de denúncias não vira uma enxurrada de e-mails
      if (!(await rateLimit("report:notify", 20, 60 * 60)).ok) return;
      await notifyAdmins(
        { title: `${what}: ${r.storeName}`, body: reportReasonLabel(parsed.data.reason), url: "/admin/denuncias", tag: "report" },
        "Aviso automático das denúncias do Vitraa.",
      );
    });
  }
  return { ok: true, message: "Recebemos sua denúncia. A equipe do Vitraa vai analisar e tirar do ar o que quebrar as regras." };
}
