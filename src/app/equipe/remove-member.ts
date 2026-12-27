import "server-only";
import { cancelDay, type Actor } from "@/lib/courier/day";
import { db } from "@/lib/db";
import { StaffError, removeStaff } from "@/lib/staff";

/**
 * Tira a pessoa da equipe (o dono tirou ou ela saiu). Motoboy com o dia aberto passa antes pelo cancelamento do
 * combinado: quem já foi conferido na porta tem o dia encerrado, e o que já fez continua a acertar (`toSettle`).
 * O acesso acaba de qualquer jeito, mesmo que o dia não possa mais mudar. Aqui, e não em staff.ts, que não
 * conhece a rede de motoboys.
 */
export async function removeMember(storeId: string, staffId: string, actor: Actor): Promise<{ toSettle: boolean }> {
  const open = await db.courierDay.findMany({
    where: { staffId, staff: { storeId }, cancelledAt: null, endedAt: null },
    orderBy: { startsAt: "asc" },
    select: { id: true },
  });
  let changed = false;
  let toSettle = false;
  for (const day of open) {
    const r = await cancelDay(day.id, actor, actor.side === "STORE" ? "A loja tirou da equipe" : "Saiu da equipe", new Date());
    changed ||= r.ok;
    toSettle ||= !r.ok || r.ended === true;
  }
  try {
    await removeStaff(storeId, staffId);
  } catch (e) {
    // o cancelamento já cortou o acesso desta mesma pessoa: não sobrou nada para tirar
    if (!(e instanceof StaffError) || !changed) throw e;
  }
  return { toSettle };
}
