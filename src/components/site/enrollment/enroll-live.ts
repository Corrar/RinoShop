import type { EnrollmentSnapshot } from "@/lib/enrollments";

/* Situação da matrícula agora, para a tela de acompanhamento e a lista do aparelho. O ritmo da consulta é o do orçamento (quote-live) */

/** "gone" = apagada (ou o link não vale mais); null = sem rede ou servidor fora, tentar depois */
export async function readEnrollment(id: string, token: string | null, signal?: AbortSignal): Promise<EnrollmentSnapshot | "gone" | null> {
  try {
    const r = await fetch(`/api/matricula/${encodeURIComponent(id)}${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store", signal });
    if (r.ok) return (await r.json()) as EnrollmentSnapshot;
    // só o 404 da nossa rota: o de uma rede de hotel ou de uma versão antiga não apaga nada
    if (r.status === 404 && ((await r.json()) as { error?: string })?.error === "not_found") return "gone";
  } catch {
    /* sem rede */
  }
  return null;
}

/** Marcar ou desmarcar aula não muda o updatedAt da matrícula: no empate vale a que chegou por último */
export const newestEnrollment = (now: EnrollmentSnapshot, next: EnrollmentSnapshot) => (next.updatedAt >= now.updatedAt ? next : now);
