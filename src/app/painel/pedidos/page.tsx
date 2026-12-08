import type { Metadata } from "next";
import Link from "next/link";
import { Bike, Clock, MessageCircle, ReceiptText, ShoppingBag, Store as StoreIcon, TicketPercent } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { date, money, number, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PERIODS, getOrderInsights, resolvePeriod, type OrderInsights } from "@/lib/queries/merchant";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ChipLinks, Progress } from "@/components/painel/ui";
import { Kpi, delta } from "@/components/painel/kpi";

export const metadata: Metadata = { title: "Pedidos" };

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAYS_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export default async function PainelPedidosPage({ searchParams }: PageProps<"/painel/pedidos">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const period = resolvePeriod(sp.periodo);
  const data = await getOrderInsights(store.id, period.days);
  const periodText = period.days ? `nos últimos ${period.days} dias` : "desde o início";
  const hrefFor = (key: string) => (key === "30" ? "/painel/pedidos" : `/painel/pedidos?periodo=${key}`);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        eyebrow="Vendas"
        emoji="🧾"
        title="Pedidos pelo app"
        description="Sacolas que os clientes montaram no seu cardápio e enviaram para o seu WhatsApp. Confirmação, pagamento e entrega continuam com você, direto na conversa."
      />

      {!store.whatsapp && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber/40 bg-[#FFF8E6] px-4 py-3.5 text-[13.5px] text-[#6b4a00]">
          <MessageCircle className="size-5 shrink-0" />
          <p className="min-w-0 flex-1">
            <b className="font-semibold">Sua loja ainda não recebe pedidos pelo app.</b> Cadastre o WhatsApp para os clientes
            enviarem a sacola direto para você.
          </p>
          <ButtonLink href="/painel/loja" size="sm">
            Cadastrar WhatsApp
          </ButtonLink>
        </div>
      )}

      <ChipLinks
        className="-mx-4 px-4 sm:mx-0 sm:px-0"
        items={PERIODS.map((p) => ({ label: p.label, href: hrefFor(p.key), active: p.key === period.key }))}
      />

      {data.sent === 0 ? (
        <Card>
          <EmptyState
            icon={<ReceiptText />}
            title={`Nenhum pedido ${periodText}`}
            description="Quando um cliente montar a sacola no seu cardápio e tocar em “Enviar pelo WhatsApp”, o pedido aparece aqui. Fotos nos produtos e um cupom de boas-vindas ajudam muito."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/painel/produtos" size="sm">
                  Revisar cardápio
                </ButtonLink>
                <ButtonLink href="/painel/cupons/novo" size="sm" variant="ghost">
                  Criar cupom
                </ButtonLink>
              </div>
            }
          />
        </Card>
      ) : (
        <Insights data={data} periodText={periodText} slug={store.slug} />
      )}
    </div>
  );
}

function Insights({ data, periodText, slug }: { data: OrderInsights; periodText: string; slug: string }) {
  const coverage = data.sent ? data.valued / data.sent : 0;
  return (
    <>
      <div className="stagger grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4" aria-label="Indicadores">
        <Kpi
          emoji="🛍️"
          label="Pedidos enviados"
          value={number(data.sent)}
          delta={data.sentPrev != null ? delta(data.sent, data.sentPrev) : null}
        />
        <Kpi
          emoji="💰"
          label="Valor em pedidos"
          value={data.valued ? money(data.revenue) : "—"}
          delta={data.valued && data.revenuePrev != null ? delta(data.revenue, data.revenuePrev) : null}
          caption={data.valued ? `de ${number(data.valued)} ${data.valued === 1 ? "pedido" : "pedidos"} com valor` : "Sem valores ainda"}
        />
        <Kpi
          emoji="🧾"
          label="Ticket médio"
          value={data.valued ? money(data.avgTicket) : "—"}
          caption={data.valued ? "valor médio por pedido" : " "}
        />
        <Kpi
          emoji="📦"
          label="Itens por pedido"
          value={data.valued ? data.avgItems.toFixed(1).replace(".", ",") : "—"}
          caption={data.valued ? `${number(Math.round(data.avgItems * data.valued))} itens no total` : " "}
        />
      </div>

      {data.valued < data.sent && (
        <p className="-mt-3 text-[12.5px] leading-relaxed text-fg-3">
          Valores e itens vêm dos pedidos de clientes com conta no RinoShop ({percent(coverage)} dos pedidos {periodText}).
          Os pedidos feitos sem login também entram no total de pedidos, nos horários e no ranking de produtos.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <TopProducts data={data} />
        <div className="grid content-start gap-4">
          <PeakHours byHour={data.byHour} byWeekday={data.byWeekday} />
          <Fulfillment data={data} />
        </div>
      </div>

      <RecentOrders data={data} slug={slug} />
    </>
  );
}

/* --------------------------------- produtos --------------------------------- */

function TopProducts({ data }: { data: OrderInsights }) {
  const max = Math.max(1, ...data.top.map((t) => t.orders || t.qty));
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Mais pedidos</CardTitle>
          <p className="mt-1 text-[13px] text-fg-3">É esse ranking que aparece como “Mais pedidos” na sua loja.</p>
        </div>
        <ButtonLink href="/painel/produtos" variant="ghost" size="sm">
          Produtos
        </ButtonLink>
      </CardHeader>
      <CardBody>
        {data.top.length === 0 ? (
          <p className="text-[13.5px] text-fg-3">Os produtos aparecem aqui conforme os pedidos chegam.</p>
        ) : (
          <ol className="grid gap-3.5">
            {data.top.map((t, i) => {
              const main = t.orders || t.qty;
              return (
                <li key={t.productId} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
                  <span
                    className={cn(
                      "row-span-2 grid size-7 place-items-center rounded-full text-[12.5px] font-bold tabular-nums",
                      i < 3 ? "bg-coral text-white" : "bg-sunken text-fg-2",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className={cn("truncate text-[14px] font-medium", t.exists ? "text-ink" : "text-fg-3 line-through")}>
                    {t.name}
                  </span>
                  <span className="text-right text-[13px] tabular-nums text-fg-2">
                    <b className="font-semibold text-ink">{number(main)}</b> {t.orders ? (main === 1 ? "pedido" : "pedidos") : "un."}
                  </span>
                  <Progress value={main / max} className="col-start-2" color={i < 3 ? "var(--color-coral)" : "var(--color-fg-3)"} />
                  <span className="text-right text-[11.5px] tabular-nums text-fg-3">
                    {t.qty ? `${number(t.qty)} un. · ${money(t.revenue)}` : " "}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}

/* --------------------------------- horários --------------------------------- */

function PeakHours({ byHour, byWeekday }: { byHour: number[]; byWeekday: number[] }) {
  const maxH = Math.max(1, ...byHour);
  const peakHour = byHour.indexOf(Math.max(...byHour));
  const maxD = Math.max(1, ...byWeekday);
  const peakDay = byWeekday.indexOf(Math.max(...byWeekday));
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Clock className="size-4 text-fg-3" /> Horários de pico
          </CardTitle>
          <p className="mt-1 text-[13px] text-fg-3">
            Mais pedidos às <b className="font-semibold text-ink">{peakHour}h</b>, e{" "}
            <b className="font-semibold text-ink">{WEEKDAYS_LONG[peakDay]}</b> é o dia mais forte.
          </p>
        </div>
      </CardHeader>
      <CardBody className="grid gap-5">
        <div>
          <div className="flex h-[96px] items-end gap-[3px]" role="img" aria-label={`Pedidos por hora; pico às ${peakHour}h`}>
            {byHour.map((n, h) => (
              <div
                key={h}
                title={`${h}h: ${n} ${n === 1 ? "pedido" : "pedidos"}`}
                className={cn(
                  "grow-bar min-h-[3px] flex-1 rounded-t-[3px] transition-colors",
                  h === peakHour ? "bg-coral" : n ? "bg-coral/35 hover:bg-coral/60" : "bg-sunken",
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
              <div className="flex h-12 w-full items-end overflow-hidden rounded-[6px] bg-sunken">
                <div
                  className={cn("grow-bar w-full rounded-[6px]", i === peakDay ? "bg-coral" : "bg-coral/35")}
                  style={{ height: `${(byWeekday[i] / maxD) * 100}%`, "--d": i } as React.CSSProperties}
                />
              </div>
              <span className={cn("text-[11.5px]", i === peakDay ? "font-semibold text-ink" : "text-fg-3")}>{d}</span>
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

/* ----------------------------- entrega e cupons ----------------------------- */

function Fulfillment({ data }: { data: OrderInsights }) {
  const known = data.delivery + data.pickup;
  if (!data.valued) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Como os clientes pedem</CardTitle>
      </CardHeader>
      <CardBody className="grid gap-4">
        {known > 0 && (
          <div className="grid gap-2">
            <div className="flex h-3 overflow-hidden rounded-full bg-sunken">
              <div className="h-full bg-coral" style={{ width: `${(data.delivery / known) * 100}%` }} />
              <div className="h-full bg-lavender" style={{ width: `${(data.pickup / known) * 100}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[13px]">
              <span className="inline-flex items-center gap-1.5 text-fg-2">
                <Bike className="size-4 text-coral" /> Entrega <b className="font-semibold text-ink">{percent(data.delivery / known)}</b>
              </span>
              <span className="inline-flex items-center gap-1.5 text-fg-2">
                <StoreIcon className="size-4 text-lavender" /> Retirada <b className="font-semibold text-ink">{percent(data.pickup / known)}</b>
              </span>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3 rounded-xl bg-sunken/70 px-3.5 py-3">
          <TicketPercent className="size-5 shrink-0 text-mint" />
          <p className="min-w-0 flex-1 text-[13px] text-fg-2">
            <b className="font-semibold text-ink">{percent(data.withCoupon / data.valued)}</b> dos pedidos usaram cupom
            {data.coupons.length > 0 && (
              <>
                {": "}
                {data.coupons.map((c, i) => (
                  <span key={c.code}>
                    {i > 0 && ", "}
                    <b className="font-semibold text-[#2e7d4f]">{c.code}</b> ({c.count})
                  </span>
                ))}
              </>
            )}
            .
          </p>
          <Link href="/painel/cupons" className="shrink-0 text-[13px] font-semibold text-coral hover:underline">
            Cupons
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

/* ------------------------------ últimos pedidos ------------------------------ */

function RecentOrders({ data, slug }: { data: OrderInsights; slug: string }) {
  if (!data.recent.length) return null;
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div>
          <CardTitle>Últimos pedidos</CardTitle>
          <p className="mt-1 text-[13px] text-fg-3">
            Para conferir com a conversa no WhatsApp. Por privacidade, nome e endereço do cliente ficam só na conversa.
          </p>
        </div>
        <ButtonLink href={`/loja/${slug}`} variant="ghost" size="sm" target="_blank">
          Ver cardápio
        </ButtonLink>
      </CardHeader>
      <ul className="divide-y divide-line border-t border-line">
        {data.recent.map((o) => {
          const shown = o.items.slice(0, 3);
          const more = o.items.length - shown.length;
          return (
            <li key={o.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-2">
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
                  {date(o.createdAt, { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {" · "}
                  {o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada" : "A combinar"}
                  {o.couponCode && (
                    <>
                      {" · "}
                      <span className="font-medium text-[#2e7d4f]">{o.couponCode}</span>
                    </>
                  )}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <b className="text-[14.5px] font-semibold tabular-nums text-ink">{money(o.total)}</b>
                {o.deliveryPending && <span className="block text-[11.5px] text-fg-3">+ entrega</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
