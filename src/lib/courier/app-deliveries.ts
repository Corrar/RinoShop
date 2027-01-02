import "server-only";
import { db } from "@/lib/db";
import type { Point } from "@/lib/distance";
import { DEFAULT_CITY, SERVED_CITIES, servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { courierDeliveries, type Delivery, type DoneDelivery } from "@/lib/staff";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { riderOf, type Rider } from "./app-access";
import { riderBikeAlert } from "./bike";
import { listedNow } from "./away-text";
import { breakText } from "./break-text";
import { earningsView } from "./earnings";
import { cashInHand } from "./rides";
import { courierToday, type TodayDay } from "./queries-courier";
import { courierView } from "./rules";
import { troubleOf } from "./trouble-text";

/** Tela de entregas do app do motoboy: todas as lojas em que a pessoa entrega agora, da rede ou fixas */

export type RiderStore = { slug: string; name: string; logoUrl: string | null; brandColor: string; city: string; state: string; /** WhatsApp ou, sem ele, o telefone */ phone: string | null; address: string; neighborhood: string; /** no mapa; null = a loja não marcou */ point: Point | null };
export type StoreDeliveries = { store: RiderStore; open: Delivery[]; done: DoneDelivery[] };
export type RiderDay = TodayDay & { tz: StoreZone; uf: string; point: Point | null };
export type RiderBoard = {
  stores: StoreDeliveries[]; days: RiderDay[];
  /** a hora em que o servidor leu (ISO) */
  now: string;
  /** o que o mapa mostra quando nenhum ponto foi achado: o centro da cidade */
  center: Point;
  /** hoje: o que a pessoa confirmou que recebeu mais o que anotou por fora. Gasto não desconta: isso é a tela de Ganhos */
  earnedCents: number;
  /** dinheiro das entregas que ainda vai para a loja. NÃO é ganho */
  cashCents: number;
  /** aparece para as lojas da rede? null = não é da rede, ou o cadastro não está liberado */
  available: boolean | null;
  /** "em pausa até 14:30"; null = não está em pausa */
  pause: string | null;
  /** "Troca de óleo: faltam 80 km"; null = nenhum lembrete da moto perto */
  bike: string | null;
  /** "o pneu furou": o problema que a pessoa avisou e ainda vale; null = nenhum */
  trouble: string | null;
};

const pointOf = (s: { latitude: number | null; longitude: number | null } | null | undefined): Point | null => (s?.latitude == null || s.longitude == null ? null : { lat: s.latitude, lng: s.longitude });

async function listOf(jobs: Rider["jobs"]): Promise<StoreDeliveries[]> {
  const places = new Map((await db.store.findMany({ where: { id: { in: jobs.map((j) => j.store.id) } }, select: { id: true, address: true, neighborhood: true, latitude: true, longitude: true } })).map((s) => [s.id, s]));
  // sempre na mesma ordem: a lista se lê de novo sozinha, e o cartão não pode trocar de lugar na hora do toque
  const sorted = [...jobs].sort((a, b) => a.store.name.localeCompare(b.store.name, "pt-BR") || a.staffId.localeCompare(b.staffId));
  return Promise.all(
    sorted.map(async ({ staffId, store: s }) => {
      const at = places.get(s.id);
      return {
        store: { slug: s.slug, name: s.name, logoUrl: s.logoUrl, brandColor: s.brandColor, city: s.city, state: s.state, phone: s.whatsapp || s.phone || null, address: at?.address ?? "", neighborhood: at?.neighborhood ?? "", point: pointOf(at) },
        ...(await courierDeliveries(staffId, s.id)),
      };
    }),
  );
}

export async function riderDeliveries(userId: string, now: Date): Promise<{ stores: StoreDeliveries[] }> {
  return { stores: await listOf((await riderOf(userId, now)).jobs) };
}

/** A tela inteira: as entregas, o que fica por cima do mapa e, para quem é da rede, o dia de hoje. `rider`: se a página já leu */
export async function riderBoard(userId: string, now: Date, rider?: Pick<Rider, "jobs" | "profile">): Promise<RiderBoard> {
  const { jobs, profile } = rider ?? (await riderOf(userId, now));
  const [stores, today, money, cashCents, rest, bike, trouble] = await Promise.all([listOf(jobs), profile ? courierToday(profile.id, now) : [], earningsView(userId, "dia", null, now), cashInHand(userId), db.riderBreak.findUnique({ where: { userId } }), riderBikeAlert(userId, now), db.riderTrouble.findUnique({ where: { userId } })]);
  const places = today.length ? await db.courierDay.findMany({ where: { id: { in: today.map((d) => d.id) } }, select: { id: true, deal: { select: { store: { select: { latitude: true, longitude: true } } } } } }) : [];
  const days = today.map((d) => ({ ...d, ...placeOf(d.city), point: pointOf(places.find((p) => p.id === d.id)?.deal.store) }));
  const home = stores[0]?.store ?? (days[0] && { city: days[0].city, state: days[0].uf });
  const city = (home && servedCityByName(home.city, home.state)) ?? servedCityBySlug(profile?.citySlug) ?? DEFAULT_CITY;
  return {
    stores, days, now: now.toISOString(), center: city.center, earnedCents: money.receivedCents + money.incomeCents, cashCents,
    available: profile && courierView(profile, now).key === "APPROVED" ? listedNow(profile, now) : null,
    pause: breakText(rest, storeZone(home?.state), now),
    bike,
    trouble: stores.flatMap((s) => s.open).some((d) => trouble?.orderIds.includes(d.id)) ? troubleOf(trouble, now) : null,
  };
}

/** courierToday traz só o nome da cidade; o estado dá o relógio e o endereço no mapa */
function placeOf(city: string): { tz: StoreZone; uf: string } {
  const uf = SERVED_CITIES.find((c) => servedCityByName(city, c.uf))?.uf ?? "SP";
  return { uf, tz: storeZone(uf) };
}
