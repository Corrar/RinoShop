import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, House, LayoutGrid, Megaphone, Plus, QrCode, Search, Sparkles, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { AD_TYPES, PROMOTION_STATUS_LABEL, type PromotionStatus } from "@/lib/constants";
import { date, money, number, percent } from "@/lib/format";
import { readableOn } from "@/lib/utils";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ActionButton } from "@/components/painel/confirm-button";
import { SavedToast } from "@/components/painel/limit-meter";
import { getAdRemainingSlots } from "@/lib/queries/merchant";
import { cancelPromotion } from "./actions";

export const metadata: Metadata = { title: "Destaques" };

const SHORT: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "2-digit" };

const STATUS_TONE: Record<PromotionStatus, BadgeTone> = {
  PENDING_PAYMENT: "amber",
  PENDING_REVIEW: "sky",
  ACTIVE: "mint",
  REJECTED: "danger",
  EXPIRED: "neutral",
  CANCELLED: "neutral",
};

const ICONS: Record<string, typeof House> = {
  HOME_HERO: House,
  HOME_FEATURED: Sparkles,
  CATEGORY_TOP: LayoutGrid,
  SEARCH_TOP: Search,
};

export default async function DestaquesPage({ searchParams }: PageProps<"/painel/destaques">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const now = new Date();
  const [adProducts, promotions] = await Promise.all([
    db.adProduct.findMany({ where: { active: true } }),
    db.promotion.findMany({
      where: { storeId: store.id },
      include: {
        adProduct: true,
        transactions: { where: { status: "PENDING" }, select: { id: true }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  adProducts.sort((a, b) => AD_TYPES.indexOf(a.type as never) - AD_TYPES.indexOf(b.type as never));
  const slots = await Promise.all(
    adProducts.map((a) => getAdRemainingSlots(a.id, a.maxActive, now, new Date(now.getTime() + 60_000))),
  );

  // "no ar" = aprovado e dentro do período
  const live = promotions.filter((p) => p.status === "ACTIVE" && p.startsAt <= now && p.endsAt > now);
  const totals = promotions.reduce(
    (acc, p) => ({ impressions: acc.impressions + p.impressions, clicks: acc.clicks + p.clicks }),
    { impressions: 0, clicks: 0 },
  );

  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="Crescer" emoji="📣"
        title="Destaques pagos"
        description="Apareça primeiro para quem está procurando — na página inicial, na sua categoria ou no topo da busca. Pague só pelos dias que quiser."
        actions={
          <ButtonLink href="/painel/destaques/novo" variant="coral" size="lg">
            <Plus className="size-4" /> Novo destaque
          </ButtonLink>
        }
      />
      {sp.pago === "1" && (
        <SavedToast message="Pagamento confirmado! Seu destaque foi enviado para análise e entra no ar na data escolhida." />
      )}

      <section className="grid gap-3">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Onde você pode aparecer</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {adProducts.map((a, i) => {
            const Icon = ICONS[a.type] ?? Sparkles;
            return (
              <Link
                key={a.id}
                href={`/painel/destaques/novo?tipo=${a.type}`}
                className="group grid content-start gap-3 rounded-2xl border border-line bg-white p-5 transition-all duration-200 hover:border-coral/40 hover:shadow-mat"
              >
                <span className="grid size-10 place-items-center rounded-full bg-coral-soft text-coral transition-colors group-hover:bg-coral group-hover:text-white">
                  <Icon className="size-5" />
                </span>
                <div>
                  <p className="text-[15.5px] font-semibold text-ink">{a.name}</p>
                  <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-fg-2">{a.description}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-end justify-between gap-2 border-t border-line pt-3">
                  <span className="whitespace-nowrap">
                    <b className="text-xl font-bold tracking-tight text-ink">{money(a.pricePerDay)}</b>
                    <span className="text-xs text-fg-2">/dia</span>
                  </span>
                  <span
                    className={
                      slots[i] > 0
                        ? "rounded-full bg-mint-soft px-2 py-0.5 text-[11.5px] font-semibold text-[#2e7d4f]"
                        : "rounded-full bg-[#FFF5D9] px-2 py-0.5 text-[11.5px] font-semibold text-[#946200]"
                    }
                  >
                    {slots[i] > 0 ? `${slots[i]}/${a.maxActive} vagas hoje` : "Lotado hoje"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Seus destaques</h2>
          {promotions.length > 0 && (
            <p className="text-[12.5px] text-fg-2">
              {live.length} no ar · {number(totals.impressions)} visualizações · {number(totals.clicks)} cliques no total
            </p>
          )}
        </div>
        {promotions.length === 0 ? (
          <EmptyState
            icon={<Megaphone />}
            title="Você ainda não fez nenhum destaque"
            description="Um banner na página inicial custa a partir de poucos reais por dia e é a primeira coisa que todo mundo vê."
            action={
              <ButtonLink href="/painel/destaques/novo?tipo=HOME_HERO" size="lg">
                Criar meu primeiro destaque <ArrowRight className="size-4" />
              </ButtonLink>
            }
          />
        ) : (
          <ul className="grid gap-3">
            {promotions.map((p) => {
              const status = p.status as PromotionStatus;
              const scheduled = status === "ACTIVE" && p.startsAt > now;
              const pendingTx = p.transactions[0];
              const ctr = p.impressions ? p.clicks / p.impressions : 0;
              return (
                <li
                  key={p.id}
                  className="grid gap-4 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[160px_1fr_auto] sm:items-center"
                >
                  <div
                    className="relative grid aspect-[16/9] place-items-center overflow-hidden rounded-xl px-3 text-center sm:aspect-[16/10]"
                    style={{ background: p.bgColor, color: readableOn(p.bgColor) === "#0B0B0B" ? "#1A1A1A" : "#FFFFFF" }}
                  >
                    <span className="absolute -right-6 -top-8 size-20 rounded-full bg-white/15" aria-hidden />
                    {p.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-70" />
                    )}
                    <span className="relative line-clamp-3 text-[15px] font-extrabold leading-tight tracking-tight">
                      {p.title}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={scheduled ? "lavender" : STATUS_TONE[status] ?? "neutral"}>
                        {scheduled ? "Agendado" : PROMOTION_STATUS_LABEL[status] ?? p.status}
                      </Badge>
                      <span className="text-[12.5px] text-fg-2">{p.adProduct.name}</span>
                    </div>
                    <p className="mt-1.5 truncate font-semibold text-ink">{p.title}</p>
                    <p className="text-[12.5px] text-fg-2">
                      {date(p.startsAt, SHORT)} – {date(new Date(p.endsAt.getTime() - 1), SHORT)} · {p.days} dias · {money(p.amount)}
                    </p>
                    {status === "REJECTED" && p.rejectReason && (
                      <p className="mt-1 text-[12.5px] text-danger">Motivo: {p.rejectReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {status === "PENDING_PAYMENT" ? (
                      <>
                        <ActionButton
                          action={cancelPromotion.bind(null, p.id)}
                          confirm="Cancelar este destaque? O código PIX deixa de valer."
                          variant="ghost"
                        >
                          <X className="size-3.5" /> Cancelar
                        </ActionButton>
                        {pendingTx && (
                          <ButtonLink href={`/painel/pagamento/${pendingTx.id}`} variant="coral" size="sm">
                            <QrCode className="size-3.5" /> Pagar agora
                          </ButtonLink>
                        )}
                      </>
                    ) : (
                      <dl className="grid w-full grid-cols-3 divide-x divide-line rounded-xl border border-line text-center sm:w-auto">
                        <Metric label="Vistas" value={number(p.impressions)} />
                        <Metric label="Cliques" value={number(p.clicks)} />
                        <Metric label="CTR" value={percent(ctr)} />
                      </dl>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-2">
      <dt className="text-[11.5px] font-medium text-fg-2">{label}</dt>
      <dd className="text-lg font-bold tracking-tight text-ink tabular-nums">{value}</dd>
    </div>
  );
}
