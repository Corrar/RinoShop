import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCityNeighborhoods } from "@/lib/settings";
import { findCityByName } from "@/lib/cities";
import { neighborhoodsFor, withOwnNeighborhood } from "@/lib/neighborhoods";
import { parsePayments, parseZones } from "@/lib/cart";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { BigHeader } from "@/components/painel/surface";
import { StoreForm } from "@/components/painel/store-form";
import { couponBenefit } from "@/components/painel/coupon-utils";
import { disconnectGoogleCalendar, setCalendarLink, updateStore } from "./actions";
import { calendarConnectEnabled } from "@/lib/google-calendar";
import { googleCalendarStatus } from "@/lib/google-calendar-sync";
import { siteUrl } from "@/lib/site";

import { cleanServiceKind } from "@/lib/service-kinds";
import { parseAgenda } from "@/lib/service-agenda";
import { parseBooking } from "@/lib/booking";
import { futurePeriodOrders } from "@/lib/booking-server";
export const metadata: Metadata = { title: "Como sua loja aparece" };
// loja em análise editada: a verificação roda de novo depois da resposta (after), até ~3 min
export const maxDuration = 300;

/** rota de servidor que leva o lojista à tela de permissão do Google */
const CONNECT_PATH = "/api/auth/agenda-google";

export default async function LojaPage({ searchParams }: PageProps<"/painel/loja">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  // "Conectar Google Agenda": só aparece quando o recurso está ligado neste servidor
  // Com o recurso desligado, quem já estava conectado continua vendo a conexão (e pode desconectar).
  const googleEnabled = calendarConnectEnabled();
  const googleStatus = await googleCalendarStatus(store.id);
  const googleCalendar = googleEnabled ? googleStatus : (googleStatus ?? undefined);
  const now = new Date();
  const [categories, neighborhoods, coupon] = await Promise.all([
    db.category.findMany({
      where: { OR: [{ active: true }, { id: store.categoryId }, ...(store.extraCategoryId ? [{ id: store.extraCategoryId }] : [])] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, icon: true, keywords: true, active: true },
    }),
    // bairros da cidade da loja (a do app usa a lista do admin), com o da própria loja: em análise ele não está na pública
    (async () => {
      const city = findCityByName(store.city, store.state);
      const list = city ? (await neighborhoodsFor(city)).neighborhoods : await getCityNeighborhoods();
      return withOwnNeighborhood(list, store.neighborhood);
    })(),
    db.coupon.findFirst({
      where: { storeId: store.id, userId: null, active: true, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      orderBy: { createdAt: "desc" },
      select: { discountType: true, discountValue: true },
    }),
  ]);

  return (
    <div className="grid gap-6 sm:gap-8">
      <BigHeader
        eyebrow="Sua vitrine"
        title="Como sua loja aparece"
        description="Tudo o que o cliente vê no Vitraa: nome, fotos, contatos, entrega e horários. A prévia mostra o resultado na hora."
      >
        <Link
          href={`/loja/${store.slug}`}
          target="_blank"
          className="inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full border-[1.5px] border-ink px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink max-lg:hidden"
        >
          Ver minha loja <ExternalLink className="size-4" />
        </Link>
      </BigHeader>
      <StoreForm
        action={updateStore}
        calendarAction={setCalendarLink}
        googleDisconnectAction={disconnectGoogleCalendar}
        categories={categories}
        neighborhoods={neighborhoods}
        store={{
          slug: store.slug,
          name: store.name,
          tagline: store.tagline,
          description: store.description,
          categoryId: store.categoryId,
          extraCategoryId: store.extraCategoryId,
          categoryOther: store.categoryOther,
          logoUrl: store.logoUrl,
          coverUrl: store.coverUrl,
          brandColor: store.brandColor,
          whatsapp: store.whatsapp,
          phone: store.phone,
          instagram: store.instagram,
          facebook: store.facebook,
          tiktok: store.tiktok,
          youtube: store.youtube,
          website: store.website,
          email: store.email,
          pixKey: store.pixKey,
          payments: parsePayments(store.payments),
          address: store.address,
          neighborhood: store.neighborhood,
          city: `${store.city} - ${store.state}`,
          state: store.state,
          deliveryAvailable: store.deliveryAvailable,
          pickupAvailable: store.pickupAvailable,
          acceptsScheduled: store.acceptsScheduled,
          offersServices: store.offersServices,
          catalogOnRequest: store.catalogOnRequest,
          sellsVehicles: store.sellsVehicles,
          serviceKind: cleanServiceKind(store.serviceKind),
          serviceAgenda: parseAgenda(store.serviceAgenda),
          booking: parseBooking(store.booking),
          periodOrders: await futurePeriodOrders(store.id, undefined, storeZone(store.state)),
          // no horário marcado, serviço sem duração não ocupa a agenda: o painel avisa quais são
          untimedServices: (
            await db.product.findMany({ where: { storeId: store.id, durationMin: null }, select: { name: true }, orderBy: { name: "asc" }, take: 6 })
          ).map((p) => p.name),
          calendarUrl: store.calendarToken ? `${siteUrl()}/calendario/${store.calendarToken}/agenda.ics` : null,
          googleCalendar,
          googleCalendarHref: googleEnabled ? CONNECT_PATH : undefined,
          googleCalendarResult: typeof sp.agenda === "string" ? sp.agenda.slice(0, 30) : undefined,
          deliveryFee: store.deliveryFee,
          deliveryZones: parseZones(store.deliveryZones),
          deliveryZonesOnly: store.deliveryZonesOnly,
          deliveryTimeMin: store.deliveryTimeMin,
          deliveryTimeMax: store.deliveryTimeMax,
          priceLevel: store.priceLevel,
          tags: store.tags,
          openingHours: store.openingHours,
          ratingAvg: store.ratingAvg,
          ratingCount: store.ratingCount,
          verified: store.verified,
          couponLabel: coupon ? couponBenefit(coupon) : null,
        }}
      />
    </div>
  );
}
