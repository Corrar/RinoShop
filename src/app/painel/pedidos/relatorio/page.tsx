import { storeZone, type StoreZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import Link from "next/link";
import { BadgePercent, BellRing, Bike, Clock, ReceiptText, ShoppingBag, Store as StoreIcon, TicketPercent } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { date, money, number, percent } from "@/lib/format";
import { countNewOrders } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { countNewQuotes } from "@/lib/quotes";
import { estimateText } from "@/lib/price-type";
import { publicStoreHref } from "@/lib/store-live";
import { cn } from "@/lib/utils";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { PERIODS, getOrderInsights, resolvePeriod, type OrderInsights } from "@/lib/queries/merchant";
import { Progress } from "@/components/painel/ui";
import { delta } from "@/components/painel/kpi";
import { SURFACE, SectionHead, Segmented, StatCell } from "@/components/painel/surface";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { setDailySummary } from "../actions";

export const metadata: Metadata = { title: "Relatório de pedidos" };

type Modes = { DELIVERY: string; PICKUP: string };
const MODE: Modes = { DELIVERY: "Entrega", PICKUP: "Retirada" };
const SERVICE_MODE: Modes = { DELIVERY: "No endereço", PICKUP: "No local" };
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAYS_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export default async function PainelPedidosRelatorioPage({ searchParams }: PageProps<"/painel/pedidos/relatorio">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const period = resolvePeriod(sp.periodo);
  const tz = storeZone(store.state);
  // loja de serviço: as mesmas palavras do quadro e do histórico
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const area = itemsTitle(kind);
  const [data, newCount, newQuotes, enrollments] = await Promise.all([getOrderInsights(store.id, period.days, tz), countNewOrders(store.id), countNewQuotes(store.id), enrollmentTab(store.id)]);
  const periodText = period.days ? `nos últimos ${period.days} dias` : "desde o início";
  const hrefFor = (key: string) => (key === "30" ? "/painel/pedidos/relatorio" : `/painel/pedidos/relatorio?periodo=${key}`);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <OrdersHeader active="relatorio" newCount={newCount} newQuotes={newQuotes} enrollments={enrollments} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">
          Resumo <span className="text-[14px] font-medium text-fg-3">{periodText}</span>
        </h2>
        <Segmented
          fill
          label="Período"
          className="sm:w-[340px] sm:shrink-0"
          items={PERIODS.map((p) => ({ label: p.label, href: hrefFor(p.key), active: p.key === period.key }))}
        />
      </div>

      {data.sent === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
          <span className="grid size-14 place-items-center rounded-full border-[1.5px] border-ink text-ink">
            <ReceiptText className="size-6" />
          </span>
          <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-ink">Nenhum pedido {periodText}</p>
          <p className="max-w-sm text-[14.5px] leading-relaxed text-fg-2">
            Quando um cliente fizer um pedido pelo app, os números aparecem aqui. Fotos nos produtos e um cupom de
            boas-vindas ajudam muito.
          </p>
          <div className="mt-4 grid w-full max-w-sm gap-2.5 sm:flex sm:w-auto sm:max-w-none">
            <Link href="/painel/produtos" className={btn("dark")}>
              Revisar {area.toLowerCase()}
            </Link>
            <Link href="/painel/cupons/novo" className={btn("line")}>
              Criar cupom
            </Link>
          </div>
        </section>
      ) : (
        <Insights area={area} modes={kind === "service" ? SERVICE_MODE : MODE} tz={tz} data={data} periodText={periodText} publicHref={publicStoreHref(store)} />
      )}

      <section className={cn(SURFACE, "flex items-center gap-3 px-5 py-4")}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
          <BellRing className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">{store.clientsTermsAt ? "Resumo do dia no celular" : "Resumo de ontem no celular"}</p>
          <p className="text-[13px] leading-snug text-fg-2">{store.clientsTermsAt ? "De manhã: as consultas de hoje e quantos chamar de volta." : "De manhã, quando teve pedido: quantos, quanto vendeu e o mais pedido."}</p>
        </div>
        <AvailabilityToggle available={store.dailySummary} action={setDailySummary} name="Resumo no celular" onLabel="Ligado" offLabel="Desligado" compact />
      </section>
    </div>
  );
}

function btn(kind: "dark" | "line") {
  return cn(
    "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 text-[15px] font-semibold transition-[opacity,background-color,transform] active:scale-[.98]",
    kind === "dark" ? "bg-ink text-on-ink hover:opacity-90" : "border-[1.5px] border-ink text-ink hover:bg-sunken/60",
  );
}

function Insights({ data, periodText, publicHref, tz, modes, area }: { area: string; modes: Modes; data: OrderInsights; periodText: string; publicHref: string | null; tz: StoreZone }) {
  const coverage = data.sent ? data.valued / data.sent : 0;
  const hasValue = data.priced > 0 || data.revenue > 0;
  return (
    <>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float xl:grid-cols-4" aria-label="Indicadores">
        <StatCell
          label="Pedidos enviados"
          value={number(data.sent)}
          delta={data.sentPrev != null ? delta(data.sent, data.sentPrev) : null}
          caption={data.sentPrev && !delta(data.sent, data.sentPrev) ? "igual ao anterior" : undefined}
        />
        <StatCell
          label="Valor em pedidos"
          value={hasValue ? money(data.revenue) : "—"}
          delta={hasValue && data.revenuePrev != null ? delta(data.revenue, data.revenuePrev) : null}
          caption={!hasValue ? "Sem valores ainda" : data.revenuePrev && !delta(data.revenue, data.revenuePrev) ? "igual ao anterior" : undefined}
        />
        <StatCell
          label="Ticket médio"
          value={data.priced ? money(data.avgTicket) : "—"}
          caption={!data.priced ? undefined : data.priced < data.valued ? `em ${number(data.priced)} com valor` : "valor médio por pedido"}
        />
        <StatCell
          label="Itens por pedido"
          value={data.valued ? data.avgItems.toFixed(1).replace(".", ",") : "—"}
          caption={data.valued ? `${number(Math.round(data.avgItems * data.valued))} itens no total` : undefined}
        />
      </div>

      {data.valued < data.sent && (
        <p className="-mt-3 px-1 text-[12.5px] leading-relaxed text-fg-3">
          Valores e itens vêm dos pedidos de clientes com conta no Vitraa ({percent(coverage)} dos pedidos {periodText}).
          Os pedidos feitos sem login também entram no total de pedidos, nos horários e no ranking de produtos.
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <TopProducts data={data} area={area} />
        <div className="grid content-start gap-5">
          <PeakHours byHour={data.byHour} byWeekday={data.byWeekday} />
          <Fulfillment modes={modes} data={data} />
        </div>
      </div>

      <RecentOrders modes={modes} data={data} publicHref={publicHref} tz={tz} />
    </>
  );
}

/* --------------------------------- produtos --------------------------------- */

function TopProducts({ data, area }: { data: OrderInsights; area: string }) {
  const max = Math.max(1, ...data.top.map((t) => t.orders || t.qty));
  return (
    <section className={cn(SURFACE, "p-5 sm:p-6")}>
      <SectionHead
        title="Mais pedidos"
        caption="É esse ranking que aparece como “Mais pedidos” na sua loja."
        more={{ href: "/painel/produtos", label: area }}
      />
      <div className="mt-5">
        {data.top.length === 0 ? (
          <p className="text-[13.5px] text-fg-3">Os produtos aparecem aqui conforme os pedidos chegam.</p>
        ) : (
          <ol className="grid gap-4">
            {data.top.map((t, i) => {
              const main = t.orders || t.qty;
              return (
                <li key={t.productId} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
                  <span
                    className={cn(
                      "row-span-2 grid size-7 place-items-center rounded-full text-[12.5px] font-bold tabular-nums",
                      i < 3 ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className={cn("truncate text-[14.5px] font-semibold", t.exists ? "text-ink" : "text-fg-3 line-through")}>
                    {t.name}
                  </span>
                  <span className="text-right text-[13px] tabular-nums text-fg-2">
                    <b className="font-semibold text-ink">{number(main)}</b> {t.orders ? (main === 1 ? "pedido" : "pedidos") : "un."}
                  </span>
                  <Progress value={main / max} className="col-start-2" color={i < 3 ? "var(--color-ink)" : "var(--color-fg-3)"} />
                  <span className="text-right text-[11.5px] tabular-nums text-fg-3">
                    {t.qty ? `${t.amount ?? `${number(t.qty)} un.`}${t.revenue ? ` · ${money(t.revenue)}` : ""}` : " "}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

/* --------------------------------- horários --------------------------------- */

function PeakHours({ byHour, byWeekday }: { byHour: number[]; byWeekday: number[] }) {
  const maxH = Math.max(1, ...byHour);
  const peakHour = byHour.indexOf(Math.max(...byHour));
  const maxD = Math.max(1, ...byWeekday);
  const peakDay = byWeekday.indexOf(Math.max(...byWeekday));
  return (
    <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")}>
      <SectionHead
        title={
          <span className="flex items-center gap-2">
            <Clock className="size-[18px] text-fg-3" /> Horários de pico
          </span>
        }
        caption={
          <>
            Mais pedidos às <b className="font-semibold text-ink">{peakHour}h</b>, e{" "}
            <b className="font-semibold text-ink">{WEEKDAYS_LONG[peakDay]}</b> é o dia mais forte.
          </>
        }
      />
        <div>
          <div className="flex h-[96px] items-end gap-[3px]" role="img" aria-label={`Pedidos por hora; pico às ${peakHour}h`}>
            {byHour.map((n, h) => (
              <div
                key={h}
                title={`${h}h: ${n} ${n === 1 ? "pedido" : "pedidos"}`}
                className={cn(
                  "grow-bar min-h-[3px] flex-1 rounded-t-[3px] transition-colors",
                  h === peakHour ? "bg-ink" : n ? "bg-ink/25 hover:bg-ink/45" : "bg-sunken",
                )}
                style={{ height: `${Math.max(3, (n / maxH) * 100)}%`, "--d": h } as React.CSSProperties}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-fg-3">
            <span>0h</span>
            <span>6h</span>
            <span>12h</span>
            <span>18h</span>
            <span>23h</span>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <div key={d} className="grid justify-items-center gap-1.5" title={`${WEEKDAYS_LONG[i]}: ${byWeekday[i]}`}>
              <div className="flex h-12 w-full items-end overflow-hidden rounded-[10px] bg-sunken">
                <div
                  className={cn("grow-bar w-full rounded-[10px]", i === peakDay ? "bg-ink" : "bg-ink/25")}
                  style={{ height: `${(byWeekday[i] / maxD) * 100}%`, "--d": i } as React.CSSProperties}
                />
              </div>
              <span className={cn("text-[11.5px]", i === peakDay ? "font-semibold text-ink" : "text-fg-3")}>{d}</span>
            </div>
          ))}
        </div>
    </section>
  );
}

/* ----------------------------- entrega e cupons ----------------------------- */

function Fulfillment({ data, modes }: { data: OrderInsights; modes: Modes }) {
  const known = data.delivery + data.pickup;
  if (!data.valued) return null;
  return (
    <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")}>
      <SectionHead title="Como os clientes pedem" />
        {known > 0 && (
          <div className="grid gap-2">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full bg-ink" style={{ width: `${(data.delivery / known) * 100}%` }} />
              <div className="h-full rounded-full bg-fg-3/50" style={{ width: `${(data.pickup / known) * 100}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              <span className="inline-flex items-center gap-1.5 text-fg-2">
                <span className="size-2.5 rounded-full bg-ink" aria-hidden /> <Bike className="size-4" /> {modes.DELIVERY} <b className="font-semibold text-ink">{percent(data.delivery / known)}</b>
              </span>
              <span className="inline-flex items-center gap-1.5 text-fg-2">
                <span className="size-2.5 rounded-full bg-fg-3/50" aria-hidden /> <StoreIcon className="size-4" /> {modes.PICKUP} <b className="font-semibold text-ink">{percent(data.pickup / known)}</b>
              </span>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3 rounded-[20px] bg-sunken/70 p-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
            <TicketPercent className="size-[18px]" />
          </span>
          <p className="min-w-0 flex-1 text-[13px] text-fg-2">
            <b className="font-semibold text-ink">{percent(data.withCoupon / data.valued)}</b> dos pedidos usaram cupom
            {data.coupons.length > 0 && (
              <>
                {": "}
                {data.coupons.map((c, i) => (
                  <span key={c.code}>
                    {i > 0 && ", "}
                    <b className="font-mono font-semibold text-ink">{c.code}</b> ({c.count})
                  </span>
                ))}
              </>
            )}
            .
          </p>
          <Link
            href="/painel/cupons"
            className="inline-flex h-8 shrink-0 items-center rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
          >
            Cupons
          </Link>
        </div>
        {data.withDeal > 0 && (
          <div className="-mt-2.5 flex items-center gap-3 rounded-[20px] bg-sunken/70 p-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
              <BadgePercent className="size-[18px]" />
            </span>
            <p className="min-w-0 flex-1 text-[13px] text-fg-2 [overflow-wrap:anywhere]">
              <b className="font-semibold text-ink">{percent(data.withDeal / data.valued)}</b> dos pedidos usaram promoção:{" "}
              {data.deals.map((d, i) => (
                <span key={d.title}>
                  {i > 0 && ", "}
                  <b className="font-semibold text-ink">{d.title}</b> ({d.count})
                </span>
              ))}
              .
            </p>
            <Link
              href="/painel/promocoes"
              aria-label="Ver promoções"
              className="inline-flex h-8 shrink-0 items-center rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
            >
              Ver
            </Link>
          </div>
        )}
    </section>
  );
}

/* ------------------------------ últimos pedidos ------------------------------ */

function RecentOrders({ data, publicHref, tz, modes }: { modes: Modes; data: OrderInsights; publicHref: string | null; tz: StoreZone }) {
  if (!data.recent.length) return null;
  return (
    <section className={cn(SURFACE, "px-5 pt-5 sm:px-6 sm:pt-6")}>
      <SectionHead
        title="Últimos pedidos"
        caption="Os 20 mais recentes no período. Os dados do cliente ficam no quadro de pedidos e no histórico."
        more={publicHref ? { href: publicHref, label: "Ver minha loja", external: true } : undefined}
      />
      <ul className="mt-3 divide-y divide-line">
        {data.recent.map((o) => {
          const shown = o.items.slice(0, 3);
          const more = o.items.length - shown.length;
          return (
            <li key={o.id} className="flex items-center gap-3.5 py-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink">
                {o.mode === "DELIVERY" ? <Bike className="size-[18px]" /> : o.mode === "PICKUP" ? <StoreIcon className="size-[18px]" /> : <ShoppingBag className="size-[18px]" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] text-ink">
                  {shown.map((i, k) => (
                    <span key={k}>
                      {k > 0 && ", "}
                      <b className="font-semibold tabular-nums">{i.qty}×</b> {i.name}
                    </span>
                  ))}
                  {more > 0 && <span className="text-fg-3"> + {more}</span>}
                </p>
                <p className="mt-0.5 text-[12.5px] text-fg-3">
                  {date(o.createdAt, { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz })}
                  {" · "}
                  {o.mode === "DELIVERY" ? modes.DELIVERY : o.mode === "PICKUP" ? modes.PICKUP : "A combinar"}
                  {o.couponCode && (
                    <>
                      {" · "}
                      <span className="font-mono font-medium text-ink">{o.couponCode}</span>
                    </>
                  )}
                  {o.dealTitle && (
                    <>
                      {" · "}
                      <span className="font-medium text-ink">{o.dealTitle}</span>
                    </>
                  )}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <b className="text-[15.5px] font-semibold tabular-nums text-ink">{estimateText(o.total, o.estimate, true)}</b>
                {o.deliveryPending && <span className="block text-[11.5px] text-fg-3">+ entrega</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
