import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BadgePercent, BellRing, Bike, ChevronRight, ReceiptText, Store as StoreIcon, TicketPercent } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { money, number, percent } from "@/lib/format";
import { countNewOrders } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { quotesTab, storeBoardWords } from "@/lib/queries/order-area";
import { cn } from "@/lib/utils";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { PERIODS, getOrderInsights, resolvePeriod, type OrderInsights } from "@/lib/queries/merchant";
import { Progress } from "@/components/painel/ui";
import { delta } from "@/components/painel/kpi";
import { SURFACE, SectionHead, Segmented, StatCell } from "@/components/painel/surface";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { countOf, noneOf, titleOf, type BoardWords } from "@/components/painel/order-words";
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
  const [data, newCount, newQuotes, enrollments, words] = await Promise.all([getOrderInsights(store.id, period.days, tz), countNewOrders(store.id), quotesTab(store), enrollmentTab(store.id), storeBoardWords(store)]);
  const periodText = period.days ? `nos últimos ${period.days} dias` : "desde o início";
  const hrefFor = (key: string) => (key === "30" ? "/painel/pedidos/relatorio" : `/painel/pedidos/relatorio?periodo=${key}`);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-6">
      <OrdersHeader active="relatorio" newCount={newCount} newQuotes={newQuotes} enrollments={enrollments} />

      <h2 className="sr-only">Resumo {periodText}</h2>
      <Segmented
        fill
        label="Período"
        className="sm:w-[340px]"
        items={PERIODS.map((p) => ({ label: p.label, href: hrefFor(p.key), active: p.key === period.key }))}
      />

      {data.sent === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-9 text-center")}>
          <ReceiptText className="size-6 text-fg-3" aria-hidden />
          <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
            {noneOf(words)} {periodText}
          </p>
          <p className="text-[13.5px] leading-snug text-fg-2">Quando chegar, os números aparecem aqui.</p>
          <Link href="/painel/produtos" className="mt-3 inline-flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[14.5px] font-semibold text-ink transition-colors hover:bg-sunken/60">
            Revisar {area.toLowerCase()}
          </Link>
        </section>
      ) : (
        <Insights area={area} modes={kind === "service" ? SERVICE_MODE : MODE} data={data} words={words} />
      )}

      <section className={cn(SURFACE, "flex items-center gap-3 px-5 py-4")}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
          <BellRing className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">{store.clientsTermsAt ? "Resumo do dia no celular" : "Resumo de ontem no celular"}</p>
          <p className="text-[13px] leading-snug text-fg-2">{store.clientsTermsAt ? "De manhã: as consultas de hoje e quantos chamar de volta." : `De manhã, quando teve ${words.one}: o total, quanto vendeu e o que mais saiu.`}</p>
        </div>
        <AvailabilityToggle available={store.dailySummary} action={setDailySummary} name="Resumo no celular" onLabel="Ligado" offLabel="Desligado" compact className="hit relative" />
      </section>
    </div>
  );
}

/** com menos que isto, "pico" é só o horário de um cliente */
const ENOUGH_FOR_PEAK = 5;

function Insights({ data, words, modes, area }: { area: string; modes: Modes; data: OrderInsights; words: BoardWords }) {
  const same = (now: number, prev: number | null) => (prev && !delta(now, prev) ? "igual ao anterior" : undefined);
  // só o que diz algo: valor sem preço, ticket de um pedido e "1 item por pedido" ficam de fora
  const cells = [
    <StatCell key="sent" label={titleOf(words)} value={number(data.sent)} delta={data.sentPrev != null ? delta(data.sent, data.sentPrev) : null} caption={same(data.sent, data.sentPrev)} />,
    (data.priced > 0 || data.revenue > 0) && <StatCell key="value" label="Valor" value={money(data.revenue)} delta={data.revenuePrev != null ? delta(data.revenue, data.revenuePrev) : null} caption={same(data.revenue, data.revenuePrev)} />,
    data.priced > 1 && <StatCell key="ticket" label="Ticket médio" value={money(data.avgTicket)} caption={data.priced < data.valued ? `em ${number(data.priced)} com valor` : `por ${words.one}`} />,
    data.avgItems >= 1.05 && <StatCell key="items" label={`Itens por ${words.one}`} value={data.avgItems.toFixed(1).replace(".", ",")} caption={`${number(Math.round(data.avgItems * data.valued))} itens no total`} />,
  ].filter(Boolean);
  const peak = data.byHour.reduce((a, b) => a + b, 0) >= ENOUGH_FOR_PEAK;
  return (
    <>
      <div
        className={cn(
          "grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float",
          // número ímpar: o primeiro ocupa a linha, sem quadrado vazio
          cells.length % 2 === 1 && "max-xl:[&>:first-child]:col-span-2",
          ["", "xl:grid-cols-1", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"][cells.length],
        )}
        role="group"
        aria-label="Indicadores"
      >
        {cells}
      </div>

      {data.valued < data.sent && (
        <p className="px-1 text-[13px] leading-snug text-fg-3">Valores e itens contam {percent(data.valued / data.sent)} do total: o que veio direto do WhatsApp, sem conta, não traz preço.</p>
      )}

      <div className="grid items-start gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <TopProducts data={data} area={area} words={words} />
        <div className="grid content-start gap-3 empty:hidden sm:gap-5">
          {peak && <PeakHours byHour={data.byHour} byWeekday={data.byWeekday} words={words} />}
          <Fulfillment modes={modes} data={data} />
        </div>
      </div>
    </>
  );
}

/* --------------------------------- produtos --------------------------------- */

function TopProducts({ data, area, words }: { data: OrderInsights; area: string; words: BoardWords }) {
  const max = Math.max(1, ...data.top.map((t) => t.orders || t.qty));
  return (
    <section className={cn(SURFACE, "p-5 sm:p-6")}>
      <SectionHead
        title="Mais pedidos"
        more={{ href: "/painel/produtos", label: area }}
      />
      <div className="mt-5">
        {data.top.length === 0 ? (
          <p className="text-[13.5px] text-fg-2">Aparece aqui conforme os clientes pedem.</p>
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
                    <b className="font-semibold text-ink">{number(main)}</b> {t.orders ? `${words.one}${main === 1 ? "" : "s"}` : "un."}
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

function PeakHours({ byHour, byWeekday, words }: { byHour: number[]; byWeekday: number[]; words: BoardWords }) {
  const maxH = Math.max(1, ...byHour);
  const peakHour = byHour.indexOf(Math.max(...byHour));
  const maxD = Math.max(1, ...byWeekday);
  const peakDay = byWeekday.indexOf(Math.max(...byWeekday));
  return (
    <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")}>
      <SectionHead
        title="Horários de pico"
        caption={
          <>
            Mais {words.one}s às <b className="font-semibold text-ink">{peakHour}h</b>, e{" "}
            <b className="font-semibold text-ink">{WEEKDAYS_LONG[peakDay]}</b> é o dia mais forte.
          </>
        }
      />
        <div>
          <div className="flex h-[96px] items-end gap-[3px]" role="img" aria-label={`${titleOf(words)} por hora; pico às ${peakHour}h`}>
            {byHour.map((n, h) => (
              <div
                key={h}
                title={`${h}h: ${countOf(words, n)}`}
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
  // 100% de um lado só não conta nada
  const split = data.delivery > 0 && data.pickup > 0;
  if (!split && !data.withCoupon && !data.withDeal) return null;
  return (
    <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")}>
      <SectionHead title="Como os clientes pedem" />
        {split && (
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
        {data.withCoupon > 0 && (
          <UsedRow icon={<TicketPercent className="size-[18px]" />} href="/painel/cupons" label="Ver cupons">
            <b className="font-semibold text-ink">{percent(data.withCoupon / data.valued)}</b> usaram cupom:{" "}
            {data.coupons.map((c, i) => (
              <span key={c.code}>
                {i > 0 && ", "}
                <b className="font-mono font-semibold text-ink">{c.code}</b> ({c.count})
              </span>
            ))}
          </UsedRow>
        )}
        {data.withDeal > 0 && (
          <UsedRow icon={<BadgePercent className="size-[18px]" />} href="/painel/promocoes" label="Ver promoções">
            <b className="font-semibold text-ink">{percent(data.withDeal / data.valued)}</b> usaram promoção:{" "}
            {data.deals.map((d, i) => (
              <span key={d.title}>
                {i > 0 && ", "}
                <b className="font-semibold text-ink">{d.title}</b> ({d.count})
              </span>
            ))}
          </UsedRow>
        )}
    </section>
  );
}

/** A linha inteira leva ao cupom ou à promoção */
function UsedRow({ icon, href, label, children }: { icon: ReactNode; href: string; label: string; children: ReactNode }) {
  return (
    <Link href={href} title={label} className="flex min-h-11 items-center gap-3 rounded-[20px] bg-sunken/70 p-3.5 transition-colors hover:bg-hover">
      <span className="shrink-0 text-ink">{icon}</span>
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{children}</span>
      <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
    </Link>
  );
}
