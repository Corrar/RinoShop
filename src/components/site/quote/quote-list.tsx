"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { useAccountId } from "@/components/site/account-context";
import { useLocalStore } from "@/components/site/cart/local-store";
import { date } from "@/lib/format";
import { QUOTE_STATUS_LABEL, quoteHref, quotePriceText, type QuoteSnapshot, type QuoteStatus } from "@/lib/quote";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { myQuotesStore, type LocalQuote } from "./my-quotes";
import { readQuote } from "./quote-live";

/* Orçamentos em /pedidos: os da conta (vêm do servidor) e os pedidos neste aparelho sem conta. */

export type QuoteRow = {
  id: string;
  href: string;
  storeName: string;
  logoUrl?: string | null;
  brandColor?: string;
  text: string;
  createdAt: Date | number;
  /** fuso da cidade da loja */
  tz?: StoreZone;
  /** ausente = ainda consultando, ou sem rede */
  status?: QuoteStatus;
  priceMin?: number | null;
  priceMax?: number | null;
};

const rank = (s?: QuoteStatus) => (s === "ANSWERED" ? 0 : s === "NEW" ? 1 : 2);
/** Respondidos primeiro (esperam a pessoa), depois os que esperam a loja; o resto na ordem em que veio */
export const sortQuotes = (rows: readonly QuoteRow[]) => [...rows].sort((a, b) => rank(a.status) - rank(b.status));

/** Pedido com login (account), ou de quem entrou depois (owner), fica fora: num celular dividido, só a dona vê */
export const deviceQuotes = (all: readonly LocalQuote[], exclude: readonly string[], viewer: string | null = null) =>
  all.filter((q) => !q.account && (!q.owner || q.owner === viewer) && !exclude.includes(q.id));

/** logo sem foto de orçamento guardado antes de a cor da loja ir junto */
const NO_COLOR = "#6f6c68";

/** encerrados à vista; os outros ficam em "Ver mais" para não empurrar os pedidos */
const CLOSED_SHOWN = 3;

export function QuoteSection({ title, rows }: { title: string; rows: readonly QuoteRow[] }) {
  if (!rows.length) return null;
  const sorted = sortQuotes(rows);
  const answered = sorted.filter((q) => q.status === "ANSWERED");
  const waiting = sorted.filter((q) => q.status === "NEW");
  const closed = sorted.filter((q) => rank(q.status) === 2);
  const list = [...waiting, ...closed.slice(0, CLOSED_SHOWN)];
  const more = closed.slice(CLOSED_SHOWN);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label={title}>
      <h2 className="px-1 text-[13px] sm:text-[14px] font-semibold text-fg-2">{title}</h2>
      {answered.map((q) => (
        <AnsweredCard key={q.id} q={q} />
      ))}
      {list.length > 0 && <Rows rows={list} />}
      {more.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 px-1 text-[13px] sm:text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            Ver mais {more.length} {more.length === 1 ? "orçamento" : "orçamentos"}
            <ChevronRight className="size-4 text-fg-3 transition-transform group-open:rotate-90" />
          </summary>
          <Rows rows={more} />
        </details>
      )}
    </section>
  );
}

/** A loja respondeu e a pessoa ainda não escolheu */
function AnsweredCard({ q }: { q: QuoteRow }) {
  return (
    <article className="rise rounded-[20px] sm:rounded-[26px] bg-card p-3.5 sm:p-5 shadow-float">
      <div className="flex items-center gap-3">
        <StoreLogo name={q.storeName} logoUrl={q.logoUrl} color={q.brandColor} size={46} className="max-sm:!size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] sm:text-[15.5px] font-semibold text-ink">{q.storeName}</p>
          <p className="truncate text-[12.5px] sm:text-[13px] text-fg-2">{q.text}</p>
        </div>
      </div>
      <p className="mt-3 sm:mt-4 text-[12.5px] sm:text-[13.5px] font-semibold text-mint">A loja respondeu seu orçamento</p>
      <p className="mt-0.5 text-[20px] sm:text-[24px] font-bold tabular-nums leading-tight tracking-[-0.03em] text-ink">{priceOf(q)}</p>
      <Link href={q.href} className="press mt-3 sm:mt-4 inline-flex min-h-11 sm:min-h-12 w-full items-center justify-center gap-1 rounded-full bg-ink px-4 text-[14.5px] sm:text-[15px] font-semibold text-on-ink">
        Ver e escolher <ChevronRight className="size-4 sm:size-[18px]" />
      </Link>
    </article>
  );
}

const priceOf = (q: QuoteRow) => quotePriceText({ priceMin: q.priceMin ?? null, priceMax: q.priceMax ?? null });

function Rows({ rows }: { rows: readonly QuoteRow[] }) {
  return (
    <ul className="rise divide-y divide-line overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float" style={{ "--d": 1 } as CSSProperties}>
      {rows.map((q) => (
        <li key={q.id}>
          <Link href={q.href} className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5 sm:min-h-[72px] sm:gap-3.5 sm:py-3.5 transition-colors hover:bg-sunken/50 active:bg-sunken sm:px-5">
            <StoreLogo name={q.storeName} logoUrl={q.logoUrl} color={q.brandColor} size={46} className="max-sm:!size-10" />
            <span className="grid min-w-0 flex-1 gap-0.5 sm:gap-1 leading-tight">
              <b className="truncate text-[14px] sm:text-[15.5px] font-semibold text-ink">{q.storeName}</b>
              <span className="truncate text-[12.5px] sm:text-[13px] text-fg-2">{q.text}</span>
              <small className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] sm:text-[12.5px] text-fg-2">
                {date(new Date(q.createdAt), { day: "numeric", month: "short", timeZone: q.tz ?? DEFAULT_ZONE })}
                {q.status && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
                      q.status === "ACCEPTED" ? "bg-mint-soft text-mint" : q.status === "REFUSED" ? "bg-coral-soft text-coral" : "bg-sunken text-fg-2",
                    )}
                  >
                    {QUOTE_STATUS_LABEL[q.status]}
                  </span>
                )}
                {(q.status === "ACCEPTED" || q.status === "DECLINED") && <span className="tabular-nums">{priceOf(q)}</span>}
              </small>
            </span>
            <ChevronRight className="size-[18px] sm:size-5 shrink-0 text-fg-3" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* --------------------------- pedidos neste aparelho --------------------------- */

export function DeviceQuotes({ exclude = [], title }: { exclude?: readonly string[]; title: string }) {
  const list = deviceQuotes(useLocalStore(myQuotesStore), exclude, useAccountId());
  const now = useQuoteStatuses(list);
  return (
    <QuoteSection
      title={title}
      rows={list.map((q) => ({ id: q.id, href: quoteHref(q.id, q.token), storeName: q.storeName, brandColor: q.brandColor ?? NO_COLOR, text: q.text, createdAt: q.createdAt, tz: q.tz, status: now[q.id]?.status, priceMin: now[q.id]?.priceMin, priceMax: now[q.id]?.priceMax }))}
    />
  );
}

/** O aviso de "nenhum pedido" só vale para quem também não pediu orçamento neste aparelho */
export function UnlessDeviceQuotes({ exclude = [], children }: { exclude?: readonly string[]; children: ReactNode }) {
  return deviceQuotes(useLocalStore(myQuotesStore), exclude, useAccountId()).length ? null : <>{children}</>;
}

/** Situação de agora de cada um; o que foi apagado sai da lista do aparelho */
function useQuoteStatuses(list: readonly LocalQuote[]) {
  const [map, setMap] = useState<Record<string, QuoteSnapshot>>({});
  const key = list.map((q) => `${q.id}:${q.token}`).join(",");
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const reads = key.split(",").map(async (pair) => {
      const [id, token] = pair.split(":");
      const q = await readQuote(id, token, ctrl.signal);
      if (q && q !== "gone" && !ctrl.signal.aborted) setMap((m) => ({ ...m, [id]: q }));
      return q === "gone" ? id : null;
    });
    // apaga todos de uma vez: mudar a lista recomeça as consultas
    void Promise.all(reads).then((gone) => {
      if (!ctrl.signal.aborted && gone.some(Boolean)) myQuotesStore.set((prev) => prev.filter((q) => !gone.includes(q.id)));
    });
    return () => ctrl.abort();
  }, [key]);
  return map;
}
