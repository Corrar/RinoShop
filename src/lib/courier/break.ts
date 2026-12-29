import "server-only";
import { db } from "@/lib/db";
import { activeStaff } from "@/lib/store-team";
import { storeZone } from "@/lib/store-zone";
import { breakEnd, breakText, type BreakKey } from "./break-text";

/** Começa, troca ou (null) encerra a pausa. false = a pessoa não entrega para nenhuma loja agora */
export async function setBreak(userId: string, key: BreakKey | null, now = new Date()): Promise<boolean> {
  if (!key) return (await db.riderBreak.deleteMany({ where: { userId } }), true);
  if (!(await db.storeStaff.count({ where: { userId, role: "COURIER", ...activeStaff(now) } }))) return false;
  const data = { until: breakEnd(key, now), open: key === "open" };
  await db.riderBreak.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return true;
}

/** "João está em pausa até 14:30.", para a loja que acabou de escolher a pessoa */
export async function pausedNote(staffId: string, now = new Date()): Promise<string | null> {
  const s = await db.storeStaff.findUnique({ where: { id: staffId }, select: { name: true, store: { select: { state: true } }, user: { select: { riderBreak: true } } } });
  const text = s && breakText(s.user?.riderBreak, storeZone(s.store.state), now);
  return text ? `${s.name} está ${text}.` : null;
}
