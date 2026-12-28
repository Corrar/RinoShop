import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { EnrollError } from "@/lib/enrollments";
import { revalidatePath } from "@/lib/public-cache";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";

/** O que as ações do aluno em /matricula/[id] dividem. */

export type EnrollFailure = { ok: false; message: string };
export const INVALID: EnrollFailure = { ok: false, message: "Matrícula inválida. Atualize a página." };

/** Quem está pedindo, se ainda está no limite. Sem IP confiável todos dividem a mesma chave: teto maior */
export async function visitor(action: string, max: number): Promise<{ userId: string | null } | { blocked: EnrollFailure }> {
  const user = await getCurrentUser();
  const who = user?.id ?? (await clientIp());
  const limit = await rateLimit(`${action}:${who}`, who === "local" ? max * 6 : max, 60 * 60);
  if (!limit.ok) return { blocked: { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` } };
  return { userId: user?.id ?? null };
}

/** Só EnrollError tem texto feito para a tela; o resto fica no registro do servidor */
export function failure(where: string, e: unknown): EnrollFailure {
  if (e instanceof EnrollError) return { ok: false, message: e.message };
  console.error(where, e);
  return { ok: false, message: "Não deu para concluir agora. Confira a internet e tente de novo." };
}

export function changedNow() {
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  revalidatePath("/pedidos");
}
