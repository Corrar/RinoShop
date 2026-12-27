import "server-only";
import type { CourierProfile, Prisma } from "@prisma/client";
import { dayEnd, dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { storeZone } from "@/lib/store-zone";
import { DOOR_BEFORE_H } from "./day";
import { unsettled } from "./deal-view";
import { network, sameWorld } from "./gate";
import { courierView } from "./rules";

/** Quem vê a foto do motoboy. A rota (files.ts) e as telas usam a mesma regra: endereço que não abre não vai para a tela. */

const HOUR = 3_600_000;

/** Já entrou na rede (a CNH pode ter vencido, a pausa com data pode ter acabado) */
export const inNetwork = (p: Parameters<typeof courierView>[0], now: Date) => ["APPROVED", "CNH_EXPIRED"].includes(courierView(p, now).key);

export const photoUrl = (profileId: string) => `/api/motoboy/${profileId}/arquivo/PHOTO`;

/** A loja, do jeito que a regra precisa */
export const PHOTO_STORE = {
  id: true, ownerId: true, state: true, status: true, isTest: true, deletedAt: true, courierEntry: { select: { allowedAt: true, pausedAt: true, pausedUntil: true } },
} satisfies Prisma.StoreSelect;
type PhotoStore = Prisma.StoreGetPayload<{ select: typeof PHOTO_STORE }>;
export type Viewer = "OWNER" | "ATTENDANT";

/**
 * De quais destes motoboys a foto abre. Para o dono de loja liberada, do mesmo mundo, enquanto o motoboy está na
 * rede. E, com a rede ligada ou não, para quem confere na porta: o dono que tem dia marcado com ele e o atendente,
 * só no dia ou com a porta já aberta. O dono também vê enquanto tem acerto ou pagamento aberto com ele: precisa
 * saber a quem está pagando.
 */
export async function photoSeenBy(stores: { store: PhotoStore; as: Viewer }[], profiles: CourierProfile[], now: Date): Promise<Set<string>> {
  const open = stores.filter((s) => !s.store.deletedAt);
  if (!open.length || !profiles.length) return new Set();
  const days = await db.courierDay.findMany({
    where: {
      profileId: { in: profiles.map((p) => p.id) }, cancelledAt: null,
      OR: open.map(({ store, as }) => {
        const tz = storeZone(store.state);
        const today = localDayKey(now, tz);
        // a porta abre antes: quem começa logo depois da meia-noite chega ainda na véspera
        const until = new Date(Math.max(dayEnd(today, tz).getTime(), now.getTime() + DOOR_BEFORE_H * HOUR));
        return { deal: { storeId: store.id }, endsAt: { gte: dayStart(today, tz) }, ...(as === "OWNER" ? {} : { startsAt: { lte: until } }) };
      }),
    },
    distinct: ["profileId"], select: { profileId: true },
  });
  const seen = new Set(days.map((d) => d.profileId!));
  const mine = open.filter((s) => s.as === "OWNER").map((s) => s.store.id);
  const left = profiles.filter((p) => !seen.has(p.id)).map((p) => p.id);
  if (mine.length && left.length) {
    const worked = await db.courierDay.findMany({
      where: { profileId: { in: left }, deal: { storeId: { in: mine } }, receivedAt: null, OR: [{ doorOkAt: { not: null } }, { lateFeeCents: { not: null } }, { unpaidAt: { not: null } }] },
    });
    for (const d of worked) if (unsettled(d, now)) seen.add(d.profileId!);
  }
  const hiring = open.filter(({ store: s, as }) => {
    const e = s.courierEntry;
    const paused = e && (e.pausedAt || e.pausedUntil) && (!e.pausedUntil || e.pausedUntil > now);
    return as === "OWNER" && s.status === "ACTIVE" && Boolean(e?.allowedAt) && !paused;
  });
  const rest = profiles.filter((p) => !seen.has(p.id) && inNetwork(p, now) && hiring.some(({ store }) => sameWorld(store.isTest, p.isTest)));
  if (rest.length && (await network()).mode === "ON") for (const p of rest) seen.add(p.id);
  return seen;
}

/** Endereço da foto de cada motoboy, para as telas desta loja. Sem foto, ou que a loja não abriria, fica de fora */
export async function photosFor(storeId: string, profileIds: (string | null)[], now: Date, as: Viewer = "OWNER"): Promise<Map<string, string>> {
  const ids = [...new Set(profileIds.filter((id) => id !== null))];
  if (!ids.length) return new Map();
  const [store, profiles] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: PHOTO_STORE }),
    db.courierProfile.findMany({ where: { id: { in: ids }, files: { some: { kind: "PHOTO" } } } }),
  ]);
  const seen = store ? await photoSeenBy([{ store, as }], profiles, now) : [];
  return new Map([...seen].map((id) => [id, photoUrl(id)]));
}
