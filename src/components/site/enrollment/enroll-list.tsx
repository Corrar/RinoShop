"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { useAccountId } from "@/components/site/account-context";
import { useLocalStore } from "@/components/site/cart/local-store";
import { ENROLL_KIND_LABEL, enrollHref, isLiveEnrollment, type EnrollKind, type EnrollStatus } from "@/lib/enrollment";
import type { EnrollmentSnapshot } from "@/lib/enrollments";
import { date } from "@/lib/format";
import type { TrialUse } from "@/lib/lesson-rules";
import { slotText } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { readEnrollment } from "./enroll-live";
import { rowState, splitLessons, type RowState } from "./enroll-text";
import { myEnrollmentsStore, type LocalEnrollment } from "./my-enrollments";

/* Matrículas e aulas experimentais em /pedidos e no Perfil: as da conta (vêm do servidor) e as pedidas neste aparelho sem conta. */

export type EnrollRow = {
  id: string;
  href: string;
  storeName: string;
  logoUrl?: string | null;
  brandColor?: string;
  courseName: string;
  kind: EnrollKind;
  createdAt: Date | number;
  tz?: StoreZone;
  /** ausente = ainda consultando, ou sem rede */
  status?: EnrollStatus;
  cancelledBy?: string | null;
  /** próxima aula marcada */
  slot?: string | null;
  /** ISO: vaga guardada para a pessoa até esta hora */
  holdUntil?: string | null;
  /** a escola mandou horários para escolher */
  offers?: boolean;
  /** disse quando pode e espera a escola */
  asked?: boolean;
  /** experimentais: quantas foram, quantas faltam */
  trial?: TrialUse | null;
};

/** Pedido com login (account), ou de quem entrou depois (owner), fica fora: num celular dividido, só a dona vê */
export const deviceEnrollments = (all: readonly LocalEnrollment[], exclude: readonly string[], viewer: string | null = null) =>
  all.filter((e) => !e.account && (!e.owner || e.owner === viewer) && !exclude.includes(e.id));

const NO_COLOR = "#6f6c68";
const TONES: Record<RowState["tone"], string> = { act: "bg-coral text-white", good: "bg-mint-soft text-mint-deep", wait: "bg-amber-soft text-amber-deep", no: "bg-coral-soft text-coral-deep", off: "bg-sunken text-fg-2" };
const stateOf = (e: EnrollRow) => rowState({ kind: e.kind, status: e.status ?? "", cancelledBy: e.cancelledBy, hold: Boolean(e.holdUntil && Date.parse(e.holdUntil) > Date.now()), offers: e.offers, asked: e.asked, trial: e.trial });
/** encerradas que aparecem sem tocar em "Ver mais" */
const CLOSED_SHOWN = 3;

export function EnrollSection({ title, rows }: { title: string; rows: readonly EnrollRow[] }) {
  if (!rows.length) return null;
  const open = rows.filter((e) => !e.status || isLiveEnrollment(e.status));
  const closed = rows.filter((e) => e.status && !isLiveEnrollment(e.status));
  const more = closed.slice(CLOSED_SHOWN);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label={title}>
      <h2 className="px-1 text-[13px] sm:text-[14px] font-semibold text-fg-2">{title}</h2>
      <Rows rows={[...open, ...closed.slice(0, CLOSED_SHOWN)]} />
      {more.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-1 text-[13px] sm:text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {`Ver mais ${more.length} ${more.length === 1 ? "matrícula" : "matrículas"}`}
            <ChevronRight className="size-4 text-fg-3 transition-transform group-open:rotate-90" />
          </summary>
          <Rows rows={more} />
        </details>
      )}
    </section>
  );
}

function Rows({ rows }: { rows: readonly EnrollRow[] }) {
  return (
    <ul className="rise divide-y divide-line overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float" style={{ "--d": 1 } as CSSProperties}>
      {rows.map((e) => (
        <li key={e.id}>
          <Link href={e.href} className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5 sm:min-h-[72px] sm:gap-3.5 sm:py-3.5 transition-colors hover:bg-sunken/50 active:bg-sunken sm:px-5">
            <StoreLogo name={e.storeName} logoUrl={e.logoUrl} color={e.brandColor} size={46} className="max-sm:!size-10" />
            <span className="grid min-w-0 flex-1 gap-0.5 sm:gap-1 leading-tight">
              <b className="truncate text-[14px] sm:text-[15.5px] font-semibold text-ink">{e.storeName}</b>
              <span className="truncate text-[12.5px] sm:text-[13px] text-fg-2">
                {ENROLL_KIND_LABEL[e.kind]} · {e.courseName}
              </span>
              <small className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] sm:text-[12.5px] text-fg-2">
                <span suppressHydrationWarning>{e.slot ? slotText(e.slot, new Date(), { tz: e.tz ?? DEFAULT_ZONE }) : date(new Date(e.createdAt), { day: "numeric", month: "short", timeZone: e.tz ?? DEFAULT_ZONE })}</span>
                {e.status && (
                  <span suppressHydrationWarning className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", TONES[stateOf(e).tone])}>
                    {stateOf(e).text}
                  </span>
                )}
              </small>
            </span>
            <ChevronRight className="size-[18px] sm:size-5 shrink-0 text-fg-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** O que a consulta do aparelho diz das aulas */
function rowOf(s: EnrollmentSnapshot | undefined, tz: StoreZone): Partial<EnrollRow> {
  if (!s) return {};
  const plan = s.schedule;
  const next = plan ? splitLessons(plan.lessons, new Date(), tz).next[0]?.slot : null;
  return { slot: next ?? (plan ? null : s.slot), holdUntil: s.holdUntil, offers: Boolean(plan?.offers.length), asked: Boolean(plan?.askedAt), trial: plan?.trial };
}

/* --------------------------- pedidas neste aparelho --------------------------- */

export function DeviceEnrollments({ exclude = [], title }: { exclude?: readonly string[]; title: string }) {
  const list = deviceEnrollments(useLocalStore(myEnrollmentsStore), exclude, useAccountId());
  const now = useStatuses(list);
  return (
    <EnrollSection
      title={title}
      rows={list.map((e) => ({
        id: e.id,
        href: enrollHref(e.id, e.token),
        storeName: e.storeName,
        brandColor: e.brandColor ?? NO_COLOR,
        courseName: e.courseName,
        kind: e.kind,
        createdAt: e.createdAt,
        tz: e.tz,
        status: now[e.id]?.status,
        cancelledBy: now[e.id]?.cancelledBy,
        ...rowOf(now[e.id], e.tz ?? DEFAULT_ZONE),
      }))}
    />
  );
}

/** O aviso de "nenhum pedido" só vale para quem também não pediu matrícula neste aparelho */
export function UnlessDeviceEnrollments({ exclude = [], children }: { exclude?: readonly string[]; children?: ReactNode }) {
  return deviceEnrollments(useLocalStore(myEnrollmentsStore), exclude, useAccountId()).length ? null : <>{children}</>;
}

/** Situação de agora de cada uma; a que foi apagada sai da lista do aparelho */
function useStatuses(list: readonly LocalEnrollment[]) {
  const [map, setMap] = useState<Record<string, EnrollmentSnapshot>>({});
  const key = list.map((e) => `${e.id}:${e.token}`).join(",");
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const reads = key.split(",").map(async (pair) => {
      const [id, token] = pair.split(":");
      const e = await readEnrollment(id, token, ctrl.signal);
      if (e && e !== "gone" && !ctrl.signal.aborted) setMap((m) => ({ ...m, [id]: e }));
      return e === "gone" ? id : null;
    });
    // apaga todas de uma vez: mudar a lista recomeça as consultas
    void Promise.all(reads).then((gone) => {
      if (!ctrl.signal.aborted && gone.some(Boolean)) myEnrollmentsStore.set((prev) => prev.filter((e) => !gone.includes(e.id)));
    });
    return () => ctrl.abort();
  }, [key]);
  return map;
}
