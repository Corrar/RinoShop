import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { notifyAdmins, sendPushToUser } from "@/lib/push";
import { gatherFacts, type Check } from "./checks";
import { runVerificationAgent, type AgentVerdict } from "./agent";

/**
 * Verificação automática da loja recém-cadastrada:
 * 1. fatos sem IA (documento, Receita, repetidos) → 2. parecer do agente →
 * 3. o código decide: aprova sozinho só com parecer APPROVE confiante e nenhum bloqueio;
 *    o resto fica "em análise" e o admin recebe o resumo no celular.
 * Sem ANTHROPIC_API_KEY o agente não roda e toda loja nova espera o admin.
 */

export const verificationEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

/** confiança mínima do parecer para aprovar sem pessoa */
export const AUTO_APPROVE_CONFIDENCE = 0.8;
/** uma verificação "rodando" há mais tempo que isso morreu no caminho (função encerrada) */
const STALE_MS = 10 * 60_000;

export type Outcome = "AUTO_APPROVED" | "REVIEW";

export function decide(v: Pick<AgentVerdict, "verdict" | "confidence">, hardFlags: string[]): Outcome {
  return v.verdict === "APPROVE" && v.confidence >= AUTO_APPROVE_CONFIDENCE && hardFlags.length === 0 ? "AUTO_APPROVED" : "REVIEW";
}

const VERDICT_TEXT: Record<AgentVerdict["verdict"], string> = {
  APPROVE: "parece legítima",
  REVIEW: "precisa de um olhar",
  REJECT: "parece suspeita",
};

/** A loja precisa (de novo) da verificação? Usado pelo painel para retomar uma que se perdeu */
export async function needsVerification(storeId: string) {
  if (!verificationEnabled()) return false;
  const last = await db.storeVerification.findFirst({ where: { storeId }, orderBy: { createdAt: "desc" } });
  if (!last) return true;
  return last.status === "RUNNING" && Date.now() - last.createdAt.getTime() > STALE_MS;
}

export async function verifyStore(storeId: string, opts: { force?: boolean; client?: Anthropic } = {}) {
  const store = await db.store.findUnique({
    where: { id: storeId },
    select: { id: true, name: true, status: true, ownerId: true, deletedAt: true, city: true },
  });
  if (!store || store.deletedAt || store.status === "DELETED") return null;

  // outra verificação desta loja em andamento: não roda duas vezes
  const running = await db.storeVerification.findFirst({
    where: { storeId, status: "RUNNING", createdAt: { gt: new Date(Date.now() - STALE_MS) } },
    select: { id: true },
  });
  if (running && !opts.force) return null;

  const row = await db.storeVerification.create({ data: { storeId }, select: { id: true } });
  const link = `/admin/lojas/${storeId}`;
  const pending = store.status === "PENDING";

  let baseChecks: Check[] = [];
  try {
    const facts = await gatherFacts(storeId);
    if (!facts) throw new Error("Loja não encontrada.");
    baseChecks = facts.checks;

    if (!verificationEnabled()) {
      await db.storeVerification.update({
        where: { id: row.id },
        data: {
          status: "DONE",
          outcome: "REVIEW",
          summary: "Verificação automática desligada (sem chave da Anthropic). Confira os dados e aprove.",
          checks: baseChecks,
          finishedAt: new Date(),
        },
      });
      if (pending)
        await notifyAdmins({
          title: `Loja nova esperando aprovação · ${store.name}`,
          body: `${store.city}. Toque para conferir e aprovar.`,
          url: link,
          tag: `vitraa-loja-${storeId}`,
        });
      return { outcome: "REVIEW" as Outcome };
    }

    const result = await runVerificationAgent(facts, opts.client);
    const outcome = decide(result.verdict, facts.hardFlags);
    await db.storeVerification.update({
      where: { id: row.id },
      data: {
        status: "DONE",
        verdict: result.verdict.verdict,
        confidence: result.verdict.confidence,
        summary: result.verdict.summary,
        checks: [...baseChecks, ...result.verdict.points],
        sources: result.sources,
        outcome,
        model: result.model,
        finishedAt: new Date(),
      },
    });

    let approved = false;
    if (outcome === "AUTO_APPROVED" && pending) {
      // CNPJ ativo e com o nome batendo: ganha também o selo de verificada
      const badge = facts.cnpj?.situacao === "ATIVA" && result.verdict.cnpj_name_matches === "sim";
      const done = await db.store.updateMany({
        where: { id: storeId, status: "PENDING" },
        data: { status: "ACTIVE", ...(badge ? { verified: true } : {}) },
      });
      approved = done.count > 0;
      if (approved) {
        // rodando depois da página (after) o Next pode recusar a revalidação: o cache curto expira sozinho
        try {
          revalidatePath("/", "layout");
        } catch {}
        await sendPushToUser(store.ownerId, {
          title: "Sua loja foi aprovada!",
          body: `${store.name} já aparece no Vitraa. Capriche nas fotos e nos produtos.`,
          url: "/painel",
          tag: "vitraa-loja-aprovada",
        });
      }
    }

    if (pending)
      await notifyAdmins(
        approved
          ? {
              title: `Loja nova aprovada · ${store.name}`,
              body: `${store.city}. O agente aprovou: ${result.verdict.summary}`.slice(0, 180),
              url: link,
              tag: `vitraa-loja-${storeId}`,
              quiet: true,
            }
          : {
              title: `Loja nova para revisar · ${store.name}`,
              body: `Agente: ${VERDICT_TEXT[result.verdict.verdict]}. ${facts.hardFlags[0] ?? result.verdict.summary}`.slice(0, 180),
              url: link,
              tag: `vitraa-loja-${storeId}`,
            },
      );
    return { outcome, approved };
  } catch (e) {
    console.error("verificação da loja", e);
    await db.storeVerification.update({
      where: { id: row.id },
      data: {
        status: "ERROR",
        outcome: "REVIEW",
        checks: baseChecks,
        error: e instanceof Error ? e.message.slice(0, 300) : "Erro desconhecido",
        finishedAt: new Date(),
      },
    });
    if (pending)
      await notifyAdmins({
        title: `Loja nova para revisar · ${store.name}`,
        body: "A verificação automática falhou. Toque para conferir e aprovar.",
        url: link,
        tag: `vitraa-loja-${storeId}`,
      });
    return { outcome: "REVIEW" as Outcome, error: true };
  }
}
