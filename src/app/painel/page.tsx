import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  CircleCheck,
  Circle,
  Eye,
  House,
  LayoutGrid,
  Link2,
  Megaphone,
  MessageCircle,
  MousePointerClick,
  Package,
  PartyPopper,
  Search,
  Star,
  Store,
  TicketPercent,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ReactNode } from "react";
import { requireMerchant } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { VIVID, AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { date, number, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { StatCard } from "@/components/ui/stat-card";
import { ButtonLink } from "@/components/ui/button";
import { Table, EmptyState } from "@/components/ui/misc";
import { OverviewChart } from "@/components/painel/overview-chart";
import { StoreStatusBanner } from "@/components/painel/status-banner";
import {
  PERIODS,
  getChannelSummary,
  getDailySeries,
  getRefBreakdown,
  getStoreChecklist,
  resolvePeriod,
  type ChannelKey,
  type ChannelStats,
} from "@/lib/queries/merchant";

export const metadata: Metadata = { title: "Visão geral" };

const VIEWS = [
  { key: "canal", label: "Por canal" },
  { key: "dia", label: "Por dia" },
  { key: "cupom", label: "Por cupom e destaque" },
] as const;

const CHANNELS: { key: ChannelKey; label: string; color: string; icon: ReactNode }[] = [
  { key: "HOME", label: "Página inicial", color: VIVID.amber, icon: <House /> },
  { key: "SEARCH", label: "Busca", color: VIVID.lavender, icon: <Search /> },
  { key: "CATEGORY", label: "Categorias", color: VIVID.bone, icon: <LayoutGrid /> },
  { key: "AD", label: "Destaques pagos", color: VIVID.mint, icon: <Megaphone /> },
  { key: "COUPONS", label: "Cupons", color: VIVID.pink, icon: <TicketPercent /> },
  { key: "DIRECT", label: "Direto e favoritos", color: VIVID.sky, icon: <Link2 /> },
];

const contactsOf = (s: ChannelStats) => s.whatsapp + s.phone;

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  const { user, store } = await requireMerchant();
  const settings = await getSettings();
  const period = resolvePeriod(sp.periodo);
  const view = VIEWS.find((v) => v.key === sp.ver)?.key ?? "canal";
  const welcome = sp["bem-vindo"] === "1";

  const [summary, checklist] = await Promise.all([
    getChannelSummary(store.id, period.days),
    getStoreChecklist(store),
  ]);
  const [series, refs] = await Promise.all([
    view === "dia" ? getDailySeries(store.id, period.days) : Promise.resolve(null),
    view === "cupom" ? getRefBreakdown(store.id, period.days) : Promise.resolve(null),
  ]);

  const { totals, previous, channels } = summary;
  const contacts = contactsOf(totals);
  const contactRate = totals.views ? contacts / totals.views : 0;
  const topChannel = [...CHANNELS].sort((a, b) => channels[b.key].views - channels[a.key].views)[0];

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams();
    const merged = { ver: view, periodo: period.key, ...patch };
    if (merged.ver !== "canal") params.set("ver", merged.ver);
    if (merged.periodo !== "30") params.set("periodo", merged.periodo);
    const q = params.toString();
    return q ? `/painel?${q}` : "/painel";
  };

  const periodText = period.days ? `Nos últimos ${period.days} dias` : "Desde que sua loja entrou no RinoShop";
  const firstName = user.name.split(" ")[0];

  return (
    <div className="grid gap-8">
      {welcome && <WelcomeCard name={firstName} slug={store.slug} pending={store.status === "PENDING"} />}
      <StoreStatusBanner status={store.status} billingEnabled={settings.billingEnabled} subscription={store.subscription} />

      <header className="grid gap-5">
        <div className="max-w-3xl">
          <div className="eyebrow mb-2">{store.name} · visão geral</div>
          <h1 className="font-display text-[30px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[40px]">
            De onde vêm as visitas e os contatos
          </h1>
          <p className="mt-3 text-[14.5px] leading-relaxed text-fg-3">
            {totals.views > 0 ? (
              <>
                {periodText}, <b className="text-fg-2">{number(totals.views)} visitas</b> chegaram à sua página e{" "}
                <b className="text-fg-2">{number(contacts)} viraram contato</b> pelo WhatsApp ou telefone
                {totals.coupons > 0 && (
                  <>
                    {" "}— além de <b className="text-fg-2">{number(totals.coupons)} cupons copiados</b>
                  </>
                )}
                . O canal que mais trouxe gente foi <b className="text-fg-2">{topChannel.label}</b>.
              </>
            ) : (
              <>
                {periodText} ainda não registramos visitas. Complete sua loja e compartilhe o link — os números
                aparecem aqui assim que os clientes chegarem.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            className="bg-sunken shadow-hi"
            items={VIEWS.map((v) => ({ label: v.label, href: href({ ver: v.key }), active: v.key === view }))}
          />
          <Segmented
            size="sm"
            className="border-[.5px] border-line"
            items={PERIODS.map((p) => ({ label: p.label, href: href({ periodo: p.key }), active: p.key === period.key }))}
          />
        </div>
      </header>

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" aria-label="Indicadores">
        <Kpi
          icon={<Eye />}
          label="Visualizações"
          value={number(totals.views)}
          delta={previous ? delta(totals.views, previous.views) : null}
        />
        <Kpi
          icon={<MessageCircle />}
          label="Cliques WhatsApp"
          value={number(totals.whatsapp)}
          delta={previous ? delta(totals.whatsapp, previous.whatsapp) : null}
        />
        <Kpi
          icon={<MousePointerClick />}
          label="Taxa de contato"
          value={percent(contactRate)}
          caption={`${number(contacts)} de ${number(totals.views)} visitas`}
        />
        <Kpi
          icon={<BadgePercent />}
          label="Cupons copiados"
          value={number(totals.coupons)}
          delta={previous ? delta(totals.coupons, previous.coupons) : null}
        />
        <Kpi
          icon={<Star />}
          label="Avaliação média"
          value={store.ratingCount ? store.ratingAvg.toFixed(1).replace(".", ",") : "—"}
          caption={store.ratingCount ? `${store.ratingCount} avaliações` : "Sem avaliações ainda"}
          className="col-span-2 sm:col-span-1"
        />
      </section>

      {view === "canal" && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Visitas por canal">
          {CHANNELS.map((c) => {
            const s = channels[c.key];
            const share = totals.views ? s.views / totals.views : 0;
            const pct = (n: number) => (s.views ? percent(n / s.views) : "0%");
            return (
              <StatCard
                key={c.key}
                label={c.label}
                icon={c.icon}
                color={c.color}
                value={number(s.views)}
                caption={`visitas · ${percent(share)} do total`}
                rows={[
                  { label: "Contatos via WhatsApp", value: number(s.whatsapp), hint: pct(s.whatsapp) },
                  { label: "Ligações", value: number(s.phone), hint: pct(s.phone) },
                  { label: "Cupons copiados", value: number(s.coupons), hint: pct(s.coupons) },
                ]}
              />
            );
          })}
        </section>
      )}

      {view === "dia" && series && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Visitas e contatos por dia</CardTitle>
              <p className="mt-1 text-[13px] text-fg-3">Passe o dedo ou o mouse sobre o gráfico para ver cada dia.</p>
            </div>
          </CardHeader>
          <CardBody>
            <OverviewChart data={series} />
            <details className="mt-5 rounded-2xl bg-sunken">
              <summary className="cursor-pointer px-4 py-3 text-[13px] font-medium text-fg-2">Ver em tabela</summary>
              <Table className="max-h-80 overflow-y-auto">
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th className="text-right">Visitas</th>
                    <th className="text-right">Contatos</th>
                    <th className="text-right">Cupons</th>
                  </tr>
                </thead>
                <tbody>
                  {[...series].reverse().map((p) => (
                    <tr key={p.day}>
                      <td>{date(`${p.day}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}</td>
                      <td className="text-right font-mono">{p.views}</td>
                      <td className="text-right font-mono">{p.contacts}</td>
                      <td className="text-right font-mono">{p.coupons}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </details>
          </CardBody>
        </Card>
      )}

      {view === "cupom" && refs && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cupons</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">Quantas vezes cada cupom foi copiado no período.</p>
              </div>
              <ButtonLink href="/painel/cupons" variant="ghost" size="sm">
                Gerenciar
              </ButtonLink>
            </CardHeader>
            <CardBody className="grid gap-2">
              {refs.coupons.length === 0 ? (
                <EmptyState
                  icon={<TicketPercent />}
                  title="Nenhum cupom ainda"
                  description="Cupons atraem quem está procurando promoção na aba Cupons do app."
                  action={<ButtonLink href="/painel/cupons/novo" size="sm">Criar cupom</ButtonLink>}
                />
              ) : (
                <>
                  {refs.coupons.map((c) => {
                    const max = Math.max(1, refs.coupons[0].copies);
                    return (
                      <div key={c.id} className="grid gap-1.5 rounded-2xl bg-sunken px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate">
                            <b className="font-mono text-[13px] tracking-wider">{c.code}</b>
                            <span className="ml-2 text-[13px] text-fg-3">{c.title}</span>
                          </span>
                          <b className="font-display text-lg">{number(c.copies)}</b>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-black/30">
                          <div className="h-full rounded-full bg-pink" style={{ width: `${(c.copies / max) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {refs.untaggedCopies > 0 && (
                    <p className="px-1 text-xs text-fg-3">
                      + {number(refs.untaggedCopies)} cópias feitas pela lista geral de cupons (sem cupom identificado).
                    </p>
                  )}
                </>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Destaques pagos</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">Quantas pessoas viram e clicaram nos seus anúncios.</p>
              </div>
              <ButtonLink href="/painel/destaques" variant="ghost" size="sm">
                Ver todos
              </ButtonLink>
            </CardHeader>
            <CardBody className="grid gap-2">
              {refs.promotions.length === 0 ? (
                <EmptyState
                  icon={<Megaphone />}
                  title="Nenhum destaque no período"
                  description="Coloque sua loja no topo da página inicial a partir de poucos reais por dia."
                  action={<ButtonLink href="/painel/destaques/novo" size="sm">Destacar minha loja</ButtonLink>}
                />
              ) : (
                refs.promotions.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-sunken px-4 py-3">
                    <span className="size-8 shrink-0 rounded-xl" style={{ background: p.bgColor }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{p.title}</p>
                      <p className="truncate text-xs text-fg-3">
                        {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} –{" "}
                        {date(p.endsAt, { day: "2-digit", month: "short" })}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <div>
                        <b className="text-[13.5px]">{number(p.clicks)}</b> <span className="text-fg-3">cliques</span>
                      </div>
                      <div className="text-fg-3">
                        {number(p.impressions)} vistas · CTR {percent(p.impressions ? p.clicks / p.impressions : 0)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Checklist {...checklist} />
        <QuickActions slug={store.slug} />
      </div>
    </div>
  );
}

function delta(current: number, prev: number) {
  if (!prev) return current > 0 ? { up: true, text: "novo" } : null;
  const d = (current - prev) / prev;
  return { up: d >= 0, text: `${d >= 0 ? "+" : ""}${Math.round(d * 100)}%` };
}

function Kpi({
  icon,
  label,
  value,
  caption,
  delta,
  className,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  delta?: { up: boolean; text: string } | null;
  className?: string;
}) {
  return (
    <div className={cn("rounded-[22px] border-[.5px] border-line-2 bg-card p-4 shadow-mat", className)}>
      <div className="flex items-center gap-2 text-fg-3 [&_svg]:size-3.5">
        {icon}
        <span className="eyebrow !text-[10.5px] !text-fg-3">{label}</span>
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="font-display text-[28px] font-bold leading-none tracking-[-0.04em]">{value}</span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11.5px] font-semibold [&_svg]:size-3",
              delta.up ? "text-mint" : "text-danger",
            )}
            title="Comparado ao período anterior"
          >
            {delta.up ? <TrendingUp /> : <TrendingDown />}
            {delta.text}
          </span>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs text-fg-3">{caption ?? (delta ? "vs. período anterior" : " ")}</div>
    </div>
  );
}

function Checklist({
  items,
  done,
  total,
}: Awaited<ReturnType<typeof getStoreChecklist>>) {
  const pct = Math.round((done / total) * 100);
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{done === total ? "Sua loja está completa!" : "Complete sua loja"}</CardTitle>
          <p className="mt-1 text-[13px] text-fg-3">
            {done === total
              ? "Lojas completas aparecem melhor na busca e passam mais confiança."
              : `${done} de ${total} passos feitos. Lojas completas recebem mais contatos.`}
          </p>
        </div>
        <span className="font-display text-2xl font-bold tracking-tight">{pct}%</span>
      </CardHeader>
      <CardBody className="grid gap-4">
        <div className="h-2 overflow-hidden rounded-full bg-sunken">
          <div
            className="h-full rounded-full bg-gradient-to-r from-coral via-amber to-mint transition-all"
            style={{ width: `${Math.max(4, pct)}%` }}
          />
        </div>
        <ul className="grid gap-1 sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.key}>
              <Link
                href={it.href}
                className={cn(
                  "group flex min-h-14 items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-hover",
                  it.done && "opacity-60",
                )}
              >
                {it.done ? (
                  <CircleCheck className="size-5 shrink-0 text-mint" />
                ) : (
                  <Circle className="size-5 shrink-0 text-fg-3" />
                )}
                <span className="grid min-w-0 leading-tight">
                  <span className={cn("text-[13.5px] font-medium", it.done && "line-through")}>{it.label}</span>
                  {!it.done && <span className="text-xs text-fg-3">{it.hint}</span>}
                </span>
                {!it.done && <ArrowRight className="ml-auto size-4 shrink-0 text-fg-3 group-hover:text-fg" />}
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

function QuickActions({ slug }: { slug: string }) {
  const actions = [
    { href: "/painel/loja", label: "Editar como minha loja aparece", icon: <Store />, color: VIVID.lavender },
    { href: "/painel/produtos/novo", label: "Cadastrar produto", icon: <Package />, color: VIVID.bone },
    { href: "/painel/cupons/novo", label: "Criar cupom", icon: <TicketPercent />, color: VIVID.pink },
    { href: "/painel/destaques/novo", label: "Destacar na página inicial", icon: <Megaphone />, color: VIVID.amber },
  ];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Atalhos</CardTitle>
          <p className="mt-1 text-[13px] text-fg-3">O que os lojistas mais fazem por aqui.</p>
        </div>
      </CardHeader>
      <CardBody className="grid gap-2">
        {actions.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="group flex min-h-14 items-center gap-3 rounded-2xl bg-sunken px-3 py-2.5 transition-colors hover:bg-raised"
          >
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl text-ink [&_svg]:size-4"
              style={{ background: a.color }}
            >
              {a.icon}
            </span>
            <span className="text-[14px] font-medium">{a.label}</span>
            <ArrowRight className="ml-auto size-4 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
          </Link>
        ))}
        <Link
          href={`/loja/${slug}`}
          target="_blank"
          className="mt-1 text-center text-[13px] font-medium text-fg-3 hover:text-fg"
        >
          Ver minha página como cliente →
        </Link>
      </CardBody>
    </Card>
  );
}

function WelcomeCard({ name, slug, pending }: { name: string; slug: string; pending: boolean }) {
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-coral p-6 text-white shadow-vivid sm:p-8">
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage: "radial-gradient(rgb(255 255 255 / .6) 1px, transparent 1.4px)",
          backgroundSize: "18px 18px",
          maskImage: "linear-gradient(110deg, transparent 30%, #000)",
        }}
      />
      <div className="relative grid gap-4 sm:max-w-xl">
        <span className="grid size-11 place-items-center rounded-full bg-white/25 [&_svg]:size-5">
          <PartyPopper />
        </span>
        <h2 className="font-display text-[28px] font-bold leading-none tracking-[-0.04em] sm:text-[34px]">
          Bem-vindo ao RinoShop, {name}!
        </h2>
        <p className="text-[15px] leading-relaxed text-white/85">
          {pending
            ? "Recebemos o cadastro da sua loja. Ela passa por uma conferência rápida e logo aparece para toda Rinópolis. "
            : "Sua loja já está no ar para toda Rinópolis. "}
          Siga o passo a passo abaixo para deixá-la completa e começar a receber contatos.
        </p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/painel/loja" className="bg-white text-ink hover:bg-white">
            Completar minha loja
          </ButtonLink>
          <ButtonLink
            href={`/loja/${slug}`}
            target="_blank"
            variant="ghost"
            className="text-white hover:bg-white/15 hover:text-white"
          >
            Ver como ficou
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
