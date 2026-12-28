import type { Metadata } from "next";
import Link from "next/link";
import { BadgePercent, CalendarDays, Plus, TriangleAlert } from "lucide-react";
import { glue } from "@/components/site/store/deal-view";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { dealClosed, dealSavedText, dealState, joining, type DealPlace } from "@/components/painel/deal-utils";
import { SavedToast } from "@/components/painel/limit-meter";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { buttonClass } from "@/components/ui/button";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { MAX_DEALS, dealRule, dealWhen, parseDeal, type Deal } from "@/lib/deal";
import { getDealItems } from "@/lib/deal-items";
import { number } from "@/lib/format";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { setDealActive } from "./actions";

export const metadata: Metadata = { title: "Promoção do dia" };

const ORDER: Record<DealPlace, number> = { LIVE: 0, NEXT: 1, PAUSED: 2, OVER: 3 };

export default async function PromocoesPage({ searchParams }: PageProps<"/painel/promocoes">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [deals, items, used] = await Promise.all([
    db.storeDeal.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }),
    getDealItems(store.id),
    db.order.groupBy({ by: ["dealId"], where: { storeId: store.id, dealId: { not: null }, status: { not: "CANCELLED" } }, _count: { _all: true } }),
  ]);
  const now = new Date();
  const tz = storeZone(store.state);
  const orders = new Map(used.map((u) => [u.dealId, u._count._all]));
  const rows = deals
    .map((d) => {
      const deal = parseDeal(d);
      const closed = dealClosed(deal, store.openingHours);
      return {
        deal,
        active: d.active,
        state: dealState(deal, d.active, now, tz, store.openingHours),
        orders: orders.get(d.id) ?? 0,
        // o que impede a promoção de aparecer, mesmo ligada
        problem: joining(deal, items).length === 0 ? "Nenhum item participa. Edite e escolha de novo." : closed?.all ? closed.text : null,
      };
    })
    .sort((a, b) => ORDER[a.state.key] - ORDER[b.state.key]);
  const full = rows.length >= MAX_DEALS;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader eyebrow="Promoções" title="Promoção do dia" description="O desconto entra sozinho na sacola, nos dias que você escolher.">
        {rows.length > 0 && !full && (
          <Link href="/painel/promocoes/novo" className={buttonClass("ink", "lg", "w-full sm:w-auto")}>
            <Plus className="size-[18px]" /> Criar promoção
          </Link>
        )}
      </BigHeader>
      <SavedToast message={dealSavedText(sp.salvo)} />
      {full && <p className="px-1 text-[13.5px] text-fg-2">Você já tem {MAX_DEALS} promoções. Apague uma antiga para criar outra.</p>}
      {rows.length === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-10 text-center")}>
          <span className="grid size-14 place-items-center rounded-full bg-coral-soft text-coral">
            <BadgePercent className="size-7" strokeWidth={1.8} aria-hidden />
          </span>
          <h2 className="mt-3 text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">Encha o dia mais fraco</h2>
          <p className="max-w-[300px] text-[15px] leading-snug text-fg-2">Ex.: toda segunda, leve 2 pizzas e ganhe R$ 5 OFF.</p>
          <Link href="/painel/promocoes/novo" className={buttonClass("ink", "lg", "mt-4")}>
            <Plus className="size-[18px]" /> Criar promoção
          </Link>
        </section>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.deal.id} className="min-w-0">
              <DealCard {...r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DealCard({ deal: d, active, state, orders, problem }: { deal: Deal; active: boolean; state: ReturnType<typeof dealState>; orders: number; problem: string | null }) {
  const off = state.key === "PAUSED" || state.key === "OVER";
  const icon = <BadgePercent className="absolute inset-0 m-auto size-8 text-fg-3" strokeWidth={1.6} aria-hidden />;
  return (
    <article className={cn(SURFACE, "flex h-full flex-col p-4")}>
      <Link href={`/painel/promocoes/${d.id}`} className="flex min-w-0 items-start gap-3.5">
        {/* a arte tem texto: cabe inteira, sem cortar */}
        <span className={cn("relative h-[104px] w-[95px] shrink-0 overflow-hidden rounded-[16px] bg-sunken", off && "[&_img]:opacity-60 [&_img]:grayscale")}>
          {d.imageUrl ? <UploadedImage src={d.imageUrl} alt="" sizes="95px" className="object-contain" fallback={icon} /> : icon}
        </span>
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1 pt-0.5">
          <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold leading-tight", state.key === "LIVE" ? "text-mint-deep" : "text-fg-2")}>
            {state.key === "LIVE" && <i className="size-1.5 shrink-0 rounded-full bg-mint" aria-hidden />}
            {state.label}
          </span>
          <b className="line-clamp-2 text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{d.title}</b>
          <span className="line-clamp-2 text-[14px] leading-snug text-fg">{glue(dealRule(d))}</span>
          <span className="flex items-start gap-1.5 text-[13px] leading-snug text-fg-2">
            <CalendarDays className="mt-px size-3.5 shrink-0" aria-hidden />
            {dealWhen(d)}
          </span>
        </span>
      </Link>
      {problem && state.key !== "OVER" && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-[14px] bg-amber-soft px-3 py-2.5 text-[13px] leading-snug text-amber-deep">
          <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
          {problem}
        </p>
      )}
      <div className="mt-auto pt-3">
        <div className="flex items-center gap-2 border-t border-line pt-2.5">
          {state.key !== "OVER" && <AvailabilityToggle available={active} action={setDealActive.bind(null, d.id)} name={d.title} onLabel="Ligada" offLabel="Pausada" compact className="hit-y relative" />}
          <span className="min-w-0 flex-1 truncate text-[13px] text-fg-2">{orders === 0 ? "Nenhum pedido ainda" : `${number(orders)} ${orders === 1 ? "pedido" : "pedidos"}`}</span>
          <Link href={`/painel/promocoes/${d.id}`} aria-label={`Editar ${d.title}`} className="inline-flex h-11 shrink-0 items-center rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised">
            Editar
          </Link>
        </div>
      </div>
    </article>
  );
}
