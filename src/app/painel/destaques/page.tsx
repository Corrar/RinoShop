import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, House, LayoutGrid, Plus, QrCode, RotateCcw, Search, Sparkles, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { adPlaces, firstAdOffer, lastDay } from "@/lib/ad-slots";
import { db } from "@/lib/db";
import { AD_TYPES } from "@/lib/constants";
import { date, money, number, percent } from "@/lib/format";
import { PROMO_STATE_LABEL, promoCanRenew, promoState } from "@/lib/promo-state";
import { cn, readableOn } from "@/lib/utils";
import { BigHeader, SURFACE, StatCell } from "@/components/painel/surface";
import { ActionButton } from "@/components/painel/confirm-button";
import { SavedToast } from "@/components/painel/limit-meter";
import { getAdRemainingSlots, localDayKey } from "@/lib/queries/merchant";
import { cancelPromotion } from "./actions";
import { isAndroidApp } from "@/lib/app-mode-server";
import { AppUnavailable } from "@/components/painel/app-unavailable";

export const metadata: Metadata = { title: "Destaques" };

const SHORT: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" };

const ICONS: Record<string, typeof House> = {
  HOME_HERO: House,
  HOME_FEATURED: Sparkles,
  CATEGORY_TOP: LayoutGrid,
  SEARCH_TOP: Search,
};

export default async function DestaquesPage({ searchParams }: PageProps<"/painel/destaques">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const now = new Date();
  const [adProducts, promotions] = await Promise.all([
    db.adProduct.findMany({ where: { active: true } }),
    db.promotion.findMany({
      where: { storeId: store.id },
      include: {
        adProduct: true,
        transactions: { where: { status: "PENDING" }, select: { id: true, claimedAt: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  adProducts.sort((a, b) => AD_TYPES.indexOf(a.type as never) - AD_TYPES.indexOf(b.type as never));
  const slots = await Promise.all(
    adProducts.map((a) => getAdRemainingSlots(a, store, now, new Date(now.getTime() + 60_000))),
  );

  const live = promotions.filter((p) => promoState(p, now) === "LIVE");
  const totals = promotions.reduce(
    (acc, p) => ({ impressions: acc.impressions + p.impressions, clicks: acc.clicks + p.clicks }),
    { impressions: 0, clicks: 0 },
  );
  // app da Play Store: o histórico não mostra valores nem destaques esperando pagamento
  const listed = inApp ? promotions.filter((p) => p.status !== "PENDING_PAYMENT") : promotions;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Atrair clientes"
        title="Destaques"
        description={
          inApp
            ? "Acompanhe onde sua loja aparece e quantas pessoas viram e clicaram."
            : "Apareça primeiro para quem está procurando: na página inicial, na sua categoria ou no topo da busca. Pague só pelos dias que quiser."
        }
      >
        {!inApp && <Link
          href="/painel/destaques/novo"
          className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] max-lg:w-full sm:max-lg:w-fit"
        >
          <Plus className="size-[18px]" /> Novo destaque
        </Link>}
      </BigHeader>

      {sp.pago === "1" && (
        <SavedToast message="Pagamento confirmado! Seu destaque foi para análise e entra no ar na data escolhida." />
      )}

      {promotions.length > 0 ? (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float sm:grid-cols-4" aria-label="Resumo dos destaques">
          <StatCell label="No ar agora" value={number(live.length)} caption={`de ${number(promotions.length)} no total`} />
          <StatCell label="Visualizações" value={number(totals.impressions)} caption="somando todos" />
          <StatCell label="Cliques" value={number(totals.clicks)} caption="visitas à sua loja" />
          <StatCell
            label="Taxa de clique"
            value={totals.impressions ? percent(totals.clicks / totals.impressions) : "—"}
            caption="cliques ÷ visualizações"
          />
        </div>
      ) : (
        !inApp && <FirstPromo offer={firstAdOffer(adProducts)} />
      )}

      {/* app da Play Store: sem compra de destaque aqui dentro (ver lib/app-mode.ts) */}
      {inApp && <AppUnavailable what="seus destaques" />}

      {/* lugares */}
      {!inApp && <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="px-1">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Onde você pode aparecer</h2>
          <p className="mt-0.5 text-[14px] text-fg-2">Toque num lugar para montar o anúncio e ver a prévia.</p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {adProducts.map((a, i) => {
            const Icon = ICONS[a.type] ?? Sparkles;
            const free = slots[i] > 0;
            return (
              <li key={a.id}>
                <Link
                  href={`/painel/destaques/novo?tipo=${a.type}`}
                  className={cn(SURFACE, "group flex h-full flex-col p-5 transition-transform active:scale-[.99]")}
                >
                  <span className="flex items-start justify-between">
                    <span className="grid size-11 place-items-center rounded-full border-[1.5px] border-ink text-ink">
                      <Icon className="size-[18px]" />
                    </span>
                    <ArrowUpRight className="size-5 text-fg-3 transition-[color,transform] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" />
                  </span>
                  <b className="mt-3 text-[16px] font-semibold sm:mt-5 leading-tight tracking-[-0.01em] text-ink">{a.name}</b>
                  <span className="mt-1 line-clamp-2 text-[13px] leading-snug text-fg-2 sm:line-clamp-3">{a.description}</span>
                  <span className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-4 sm:pt-5">
                    <span className="whitespace-nowrap">
                      <b className="text-[24px] font-bold tracking-[-0.03em] text-ink tabular-nums">{money(a.pricePerDay)}</b>
                      <span className="text-[13px] text-fg-3"> /dia</span>
                    </span>
                    <span
                      className={cn(
                        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
                        free ? "border-ink text-ink" : "border-line-2 text-fg-3",
                      )}
                    >
                      <span className={cn("size-1.5 rounded-full", free ? "bg-mint" : "bg-amber")} aria-hidden />
                      {free ? `${slots[i]} de ${adPlaces(a)} vagas hoje` : "Lotado hoje"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>}

      {/* histórico */}
      {listed.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h2 className="flex items-baseline gap-2 px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">
            Seus destaques
            <span className="text-[14px] font-medium tabular-nums text-fg-3">{listed.length}</span>
          </h2>
          <ul className={cn(SURFACE, "divide-y divide-line px-4 sm:px-5")}>
            {listed.map((p) => {
              const state = promoState(p, now);
              const renews = promoCanRenew(state);
              const pendingTx = p.transactions[0];
              // lojista já avisou "Já paguei": aguarda a conferência, não pede para pagar de novo
              const claimed = state === "PENDING_PAYMENT" && Boolean(pendingTx?.claimedAt);
              const ctr = p.impressions ? p.clicks / p.impressions : 0;
              const fg = readableOn(p.bgColor) === "#0B0B0B" ? "#1A1A1A" : "#FFFFFF";
              return (
                <li key={p.id} className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-3 py-4 sm:grid-cols-[148px_minmax(0,1fr)_auto] sm:gap-x-5">
                  <div
                    className="relative grid aspect-square place-items-center overflow-hidden rounded-[16px] px-2 text-center sm:aspect-[16/10] sm:rounded-[18px] sm:px-3"
                    style={{ background: p.bgColor, color: fg }}
                  >
                    <span className="absolute -right-6 -top-8 size-20 rounded-full bg-white/15" aria-hidden />
                    {p.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-70" />
                    )}
                    <span className="relative line-clamp-3 text-[11.5px] font-extrabold leading-tight tracking-tight sm:text-[15px]">{p.title}</span>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        tone={state === "LIVE" ? "live" : claimed || renews ? "wait" : state === "PENDING_PAYMENT" ? "pay" : "off"}
                        label={claimed ? "Pagamento em conferência" : (PROMO_STATE_LABEL[state] ?? p.status)}
                      />
                      <span className="truncate text-[13px] text-fg-3 max-sm:hidden">{p.adProduct.name}</span>
                    </div>
                    <p className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{p.title}</p>
                    <p className="text-[12.5px] text-fg-2 sm:text-[13px]">
                      {date(p.startsAt, SHORT)} – {date(lastDay(p.endsAt), SHORT)} · {p.days}{" "}
                      {p.days === 1 ? "dia" : "dias"}
                      {!inApp && ` · ${money(p.amount)}`}
                    </p>
                    {state === "REJECTED" && p.rejectReason && (
                      <p className="text-[13px] font-medium text-danger">Motivo: {p.rejectReason}</p>
                    )}
                    {/* repetir o mesmo anúncio sem montar de novo; no ar: renova a partir do fim */}
                    {!inApp && state !== "PENDING_PAYMENT" && (
                      <Link
                        href={renews ? `/painel/destaques/novo?de=${p.id}&inicio=${localDayKey(p.endsAt)}` : `/painel/destaques/novo?de=${p.id}`}
                        className="mt-1 inline-flex h-9 w-fit items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink"
                      >
                        <RotateCcw className="size-3.5" />
                        {renews ? "Renovar" : "Repetir"}
                      </Link>
                    )}
                  </div>

                  {state === "PENDING_PAYMENT" ? (
                    <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:justify-end">
                      {/* em conferência, só a tela do pagamento cancela: ela avisa para não desistir de um PIX já enviado */}
                      {!claimed && (
                        <ActionButton
                          action={cancelPromotion.bind(null, p.id)}
                          confirm="Cancelar este destaque? O código PIX deixa de valer."
                          variant="ghost"
                          size="md"
                        >
                          <X className="size-4" /> Cancelar
                        </ActionButton>
                      )}
                      {pendingTx && !inApp && (
                        <Link
                          href={`/painel/pagamento/${pendingTx.id}`}
                          className={cn(
                            "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-opacity hover:opacity-90",
                            claimed ? "bg-sunken text-ink" : "bg-ink text-on-ink",
                          )}
                        >
                          <QrCode className="size-4" /> {claimed ? "Ver pagamento" : "Pagar agora"}
                        </Link>
                      )}
                    </div>
                  ) : (
                    <dl className="col-span-2 grid grid-cols-3 gap-px overflow-hidden rounded-[18px] bg-line text-center sm:col-span-1 sm:w-[252px]">
                      <Metric label="Vistas" value={number(p.impressions)} />
                      <Metric label="Cliques" value={number(p.clicks)} />
                      <Metric label="Taxa" value={percent(ctr)} />
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function FirstPromo({ offer }: { offer: ReturnType<typeof firstAdOffer> }) {
  return (
    <div className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-6 pt-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:p-8">
      <span
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]"
      />
      <p className="text-[13px] font-semibold text-[#ff8a70]">Primeiro destaque</p>
      <h2 className="mt-1 text-[26px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[32px]">Seja a primeira loja que a Região vê</h2>
      <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/65">
        {offer.hero
          ? `Um banner na página inicial é a primeira coisa que todo mundo vê ao abrir o app e custa ${money(offer.price)} por dia.`
          : `Sua loja nos lugares mais vistos do app${offer.price ? `, a partir de ${money(offer.price)} por dia` : ""}.`}{" "}
        Você escolhe os dias e paga com PIX.
      </p>
      <Link
        href={offer.hero ? "/painel/destaques/novo?tipo=HOME_HERO" : "/painel/destaques/novo"}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-white px-6 text-[15px] font-semibold text-ink transition-transform active:scale-[.98] sm:w-auto"
      >
        Montar meu destaque <ArrowUpRight className="size-[18px]" />
      </Link>
    </div>
  );
}

function StatusPill({ tone, label }: { tone: "live" | "wait" | "pay" | "off"; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
        tone === "off" ? "border-line-2 text-fg-3" : tone === "pay" ? "border-ink bg-ink text-on-ink" : "border-ink text-ink",
      )}
    >
      {tone === "live" && <span className="live-pulse" aria-hidden />}
      {tone === "wait" && <span className="size-1.5 rounded-full bg-amber" aria-hidden />}
      {label}
    </span>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-sunken/70 px-3 py-2.5">
      <dt className="text-[11.5px] font-medium text-fg-2">{label}</dt>
      <dd className="mt-0.5 text-[17px] font-bold tracking-[-0.02em] text-ink tabular-nums">{value}</dd>
    </div>
  );
}
