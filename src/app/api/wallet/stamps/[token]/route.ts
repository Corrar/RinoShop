import { db } from "@/lib/db";
import { resolveLook, walletLook } from "@/lib/loyalty-look";
import { loyaltyLookSelect } from "@/lib/loyalty-server";
import { recordError } from "@/lib/monitoring";
import { readStampsToken, stampsVersion } from "@/lib/wallet-stamps";
import { stampsImage } from "@/lib/wallet-stamps-image";

/**
 * Faixa de selos do cartão na Carteira do Google (`heroImage`). Link público, mas assinado:
 * só abre se a versão do link for a de agora (selos, prêmios, meta e visual do banco).
 */
const notFound = () => new Response("Não encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/api/wallet/stamps/[token]">) {
  const { token } = await ctx.params;
  const read = readStampsToken(token);
  if (!read) return notFound();
  const card = await db.loyaltyCard.findUnique({
    where: { id: read.cardId },
    select: { stamps: true, rewards: true, store: { select: { ...loyaltyLookSelect, loyaltyGoal: true, deletedAt: true, status: true } } },
  });
  if (!card || card.store.deletedAt || card.store.status === "DELETED") return notFound();
  const s = card.store;
  const look = walletLook(resolveLook(s));
  const version = stampsVersion({ stamps: card.stamps, rewards: card.rewards, goal: s.loyaltyGoal, look, logoUrl: s.logoUrl, coverUrl: s.coverUrl });
  if (version !== read.version) return notFound();
  try {
    return await stampsImage({ look, goal: s.loyaltyGoal, stamps: card.stamps, rewardReady: card.rewards > 0, logoUrl: s.logoUrl, coverUrl: s.coverUrl });
  } catch (e) {
    await recordError({
      source: "SERVER",
      message: `Faixa de selos: ${e instanceof Error ? e.message : String(e)}`,
      routePath: "/api/wallet/stamps/[token]",
      routeType: "route",
      stack: e instanceof Error ? e.stack : undefined,
    }).catch(() => {});
    return new Response("Erro ao desenhar", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
