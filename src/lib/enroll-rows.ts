import type { EnrollRow } from "@/components/site/enrollment/enroll-list";
import { enrollHref, type EnrollKind, type EnrollStatus } from "./enrollment";
import type { listMyEnrollments } from "./enrollments";
import { storeZone } from "./store-zone";

/** Matrículas da conta, para a lista de Pedidos e da Atividade do Perfil */
export const enrollRows = (list: Awaited<ReturnType<typeof listMyEnrollments>>): EnrollRow[] =>
  list.map((e) => ({
    id: e.id,
    href: enrollHref(e.id, null),
    storeName: e.store.name,
    logoUrl: e.store.logoUrl,
    brandColor: e.store.brandColor,
    courseName: e.courseName,
    kind: e.kind as EnrollKind,
    createdAt: e.createdAt,
    tz: storeZone(e.store.state),
    status: e.status as EnrollStatus,
    cancelledBy: e.cancelledBy,
    slot: e.slot,
    holdUntil: e.holdUntil?.toISOString() ?? null,
    offers: e.offers,
    asked: e.asked,
    trial: e.trial,
  }));
