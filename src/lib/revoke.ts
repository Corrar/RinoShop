import "server-only";
import { db } from "./db";
import { touchReach } from "./order-touch";

/**
 * Celular perdido, conta desativada: as sessões antigas deixam de valer e os avisos (push)
 * param de ir para os aparelhos inscritos. O aparelho de quem continua logado se inscreve de
 * novo sozinho ao abrir o painel (permissão já dada).
 */
export async function revokeAllSessions(userId: string, data: { active?: boolean } = {}) {
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { ...data, sessionVersion: { increment: 1 } } }),
    db.pushSubscription.deleteMany({ where: { userId } }),
    // avisos de "seu pedido mudou" ficam por pedido: também param no aparelho perdido
    db.orderWatch.deleteMany({ where: { order: { userId } } }),
    db.quoteWatch.deleteMany({ where: { quote: { userId } } }),
    db.enrollmentWatch.deleteMany({ where: { enrollment: { userId } } }),
    // link de troca de senha ou convite pendente (pode estar no celular perdido)
    db.authToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
  ]);
  await touchReach({ userId });
}

/** Só corta os avisos (troca de senha: a sessão é renovada à parte). */
export async function revokePush(userId: string) {
  await db.pushSubscription.deleteMany({ where: { userId } });
}
