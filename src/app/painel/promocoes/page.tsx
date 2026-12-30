import type { Metadata } from "next";
import Link from "next/link";
import { Bike, CalendarDays, Check, ChevronRight, ImagePlus, Plus, TriangleAlert } from "lucide-react";
import { glue } from "@/components/site/store/deal-view";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { DealShare } from "@/components/painel/deal-share";
import { dealOf } from "@/components/painel/deal-values";
import { NO_FEE, dealClosed, dealDelivery, dealSavedText, dealState, joining, taking, type DealPlace } from "@/components/painel/deal-utils";
import { SavedToast } from "@/components/painel/limit-meter";
import { BigHeader, SURFACE, SectionHead } from "@/components/painel/surface";
import { buttonClass } from "@/components/ui/button";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { parsePayments } from "@/lib/cart";
import { MAX_DEALS, dealHasItems, dealNames, dealReach, dealRule, dealTile, dealWhen, parseDeal, type Deal, type DealOffer } from "@/lib/deal";
import { getDealItems } from "@/lib/deal-items";
import { dealReadEnabled } from "@/lib/deal-read/enabled";
import { dealItemNames, dealShareText } from "@/lib/deal-share";
import { getDealSuggestions, type DealSuggestion } from "@/lib/deal-suggest";
import { money, number } from "@/lib/format";
import { kitUrl } from "@/lib/promo-kit";
import { bagWhere } from "@/lib/queries/app-orders";
import { getDealResults, type DealResult } from "@/lib/queries/deal-results";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { storeKindOf, type StoreKind } from "@/lib/verticals";
import { setDealActive } from "./actions";

export const metadata: Metadata = { title: "Promoção do dia" };

const ORDER: Record<DealPlace, number> = { LIVE: 0, NEXT: 1, PAUSED: 2, OVER: 3 };

export default async function PromocoesPage({ searchParams }: PageProps<"/painel/promocoes">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [deals, items, onSale, results, ideas] = await Promise.all([
    db.storeDeal.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }),
    getDealItems(store.id),
    // o que o cliente pode pôr na sacola agora (a mesma conta de usableDeals)
    db.product.findMany({ where: { storeId: store.id, available: true, ...bagWhere }, select: { id: true, section: true, priceType: true, measure: true, monthly: true } }),
    getDealResults(store.id),
    getDealSuggestions(store.id),
  ]);
  const now = new Date();
  const tz = storeZone(store.state);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const url = kitUrl(siteUrl(), store.slug);
  const names = dealNames(items);
  const accepted = parsePayments(store.payments);
  const { idle } = dealDelivery(store);
  const rows = deals
    .map((d) => {
      const deal = parseDeal(d);
      const closed = dealClosed(deal, store.openingHours);
      // o que impede a promoção de aparecer, mesmo ligada
      const problem =
        joining(deal, items).length === 0
          ? "Nenhum item participa. Edite e escolha de novo."
          : deal.discountType === "BUY" && taking(deal, items).length === 0
            ? "O que o cliente leva não está mais à venda. Edite e escolha de novo."
            : deal.discountType === "DELIVERY" && idle
              ? NO_FEE[idle]
              : !dealReach(deal, { ...store, payments: accepted })
                ? "Sua loja não oferece mais o pagamento ou a entrega que ela pede. Edite a promoção."
                : closed?.all
                  ? closed.text
                  : d.active && !dealHasItems(deal, onSale)
                    ? "Os itens desta promoção estão esgotados ou fora de venda. Ela volta a aparecer quando voltarem."
                    : null;
      const state = dealState(deal, d.active, now, tz, store.openingHours);
      return {
        deal,
        active: d.active,
        // no dia e na hora dela, mas o cliente não vê: não diz "No ar"
        state: problem && state.key === "LIVE" ? { key: "NEXT" as const, label: "Não aparece agora" } : state,
        result: results.get(d.id) ?? null,
        message: glue(dealShareText(deal, store.name, url, { kind, items: dealItemNames(deal, items), names })),
        problem,
        rule: dealRule(deal, kind, names),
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
        <Invite reads={dealReadEnabled()} kind={kind} />
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.deal.id} className="min-w-0">
              <DealCard {...r} kind={kind} offline={store.status !== "ACTIVE"} />
            </li>
          ))}
        </ul>
      )}
      <Ideas list={ideas} kind={kind} />
    </div>
  );
}

/** Loja sem promoção: o caminho mais curto é a arte que ela já tem */
function Invite({ reads, kind }: { /** a leitura da arte está ligada */ reads: boolean; kind: StoreKind }) {
  const pairs = kind !== "service";
  return (
    <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] items-center gap-6 overflow-hidden px-6 py-8 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-10 sm:px-9")}>
      <div className="max-sm:order-2 max-sm:text-center">
        <h2 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[26px]">{reads ? "Envie a arte, o app preenche" : "Encha o dia mais fraco"}</h2>
        <p className="mt-2 text-[15px] leading-snug text-fg-2 max-sm:mx-auto max-sm:max-w-[320px]">
          {reads ? "Não tem arte? Escreva numa frase. Você confere tudo antes de publicar." : pairs ? "Ex.: toda segunda, leve 2 e ganhe R$ 5 OFF." : "Ex.: toda terça, 10% OFF em um serviço."}
        </p>
        <Link href="/painel/promocoes/novo" className={buttonClass("ink", "lg", "mt-5 max-sm:w-full")}>
          {reads ? <ImagePlus className="size-[18px]" /> : <Plus className="size-[18px]" />} {reads ? "Enviar a arte" : "Criar promoção"}
        </Link>
      </div>
      {/* a arte vira os campos: diz o que acontece sem precisar explicar */}
      <div aria-hidden className="flex items-center justify-center gap-4 max-sm:order-1">
        <span className="grid h-[132px] w-[104px] shrink-0 -rotate-6 content-center justify-items-center gap-1 rounded-[16px] bg-coral px-2 text-center text-white shadow-pop">
          <span className="text-[12px] font-semibold leading-tight">Toda {pairs ? "segunda" : "terça"}</span>
          <b className="text-[27px] font-extrabold leading-none tracking-[-0.03em]">{pairs ? "R$ 5" : "10%"}</b>
          <b className="text-[17px] font-extrabold leading-none">OFF</b>
          <span className="mt-1 text-[11px] font-medium leading-tight">{pairs ? "levando 2" : "em cortes"}</span>
        </span>
        <span className="grid gap-1.5">
          {[pairs ? "Segunda" : "Terça", pairs ? "2 itens" : "Cortes", pairs ? "R$ 5 OFF" : "10% OFF"].map((t) => (
            <span key={t} className="flex h-9 items-center gap-2 rounded-full bg-sunken pl-2.5 pr-3.5 text-[13.5px] font-semibold text-ink">
              <Check className="size-4 text-mint-deep" strokeWidth={2.6} /> {t}
            </span>
          ))}
        </span>
      </div>
    </section>
  );
}

/** A oferta em duas linhas, no lugar da arte */
function OfferTile({ d, kind, off, className }: { d: DealOffer; kind: StoreKind; off?: boolean; className?: string }) {
  const { big, small } = dealTile(d, kind);
  return (
    <span aria-hidden className={cn("grid content-center justify-items-center gap-1 text-center", off ? "bg-sunken text-fg-2" : "bg-coral-soft text-coral-deep", className)}>
      {d.discountType === "DELIVERY" ? <Bike className="size-7" strokeWidth={1.8} /> : <b className={cn("whitespace-nowrap font-extrabold leading-none tracking-[-0.03em]", big.length > 9 ? "text-[13px]" : big.length > 5 ? "text-[16px]" : "text-[20px]")}>{big}</b>}
      <span className="text-[11.5px] font-semibold leading-tight">{d.discountType === "DELIVERY" ? "Grátis" : small}</span>
    </span>
  );
}

/** Promoções prontas: o toque abre o formulário preenchido, e quem publica é a loja */
function Ideas({ list, kind }: { list: DealSuggestion[]; kind: StoreKind }) {
  if (!list.length) return null;
  return (
    <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-2 px-2 pb-2 pt-5 sm:px-3 sm:pb-3 sm:pt-6")}>
      <div className="px-3">
        <SectionHead title="Ideias para a sua loja" caption="Toque para conferir. Dá para trocar o dia." />
      </div>
      <ul className="grid grid-cols-[minmax(0,1fr)]">
        {list.map((s) => {
          const { fill: f } = s;
          return (
            <li key={s.key} className="border-t border-line first:border-t-0">
              <Link href={`/painel/promocoes/novo?s=${s.key}`} className="flex items-center gap-3.5 rounded-[20px] px-3 py-3.5 transition-colors hover:bg-hover active:bg-hover">
                <OfferTile d={dealOf(f)} kind={kind} className="size-[68px] shrink-0 self-start rounded-[18px]" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <b className="text-[16px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{glue(s.title)}</b>
                  <span className="text-balance text-[14px] leading-snug text-fg">{glue(s.rule)}</span>
                  <span className="text-pretty text-[13px] leading-snug text-fg-2">{glue(s.reason)}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Acima de mil reais os centavos só ocupam lugar: no celular estreito o valor sairia cortado */
const sum = (cents: number) => (cents >= 100_000 ? money(Math.round(cents / 100) * 100).replace(/,00$/, "") : money(cents));

/** O que a promoção já trouxe */
function Result({ r }: { r: DealResult }) {
  const cells = [
    [r.orders === 1 ? "Pedido" : "Pedidos", number(r.orders)],
    ["Vendido", sum(r.sold)],
    ["Desconto", sum(r.given)],
  ];
  return (
    <dl aria-label="Resultado" className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] rounded-[16px] bg-sunken/70 py-2.5">
      {cells.map(([label, value], i) => (
        <div key={label} className={cn("grid min-w-0 gap-0.5 px-3", i > 0 && "border-l border-line-2")}>
          <dt className="text-[12px] leading-tight text-fg-2">{label}</dt>
          <dd className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type CardProps = { deal: Deal; active: boolean; state: ReturnType<typeof dealState>; result: DealResult | null; problem: string | null; /** a regra, com o nome dos itens */ rule: string; /** pronta para mandar aos clientes */ message: string; kind: StoreKind; offline: boolean };

function DealCard({ deal: d, active, state, result, problem, rule, message, kind, offline }: CardProps) {
  const off = state.key === "PAUSED" || state.key === "OVER";
  const tile = <OfferTile d={d} kind={kind} off={off} className="size-full" />;
  return (
    <article className={cn(SURFACE, "flex h-full flex-col p-4")}>
      <Link href={`/painel/promocoes/${d.id}`} className="flex min-w-0 items-start gap-3.5">
        {/* a arte tem texto: cabe inteira, sem cortar */}
        <span className={cn("relative h-[104px] w-[95px] shrink-0 overflow-hidden rounded-[16px] bg-sunken", off && "[&_img]:opacity-60 [&_img]:grayscale")}>
          {d.imageUrl ? <UploadedImage src={d.imageUrl} alt="" sizes="95px" className="object-contain" fallback={tile} /> : tile}
        </span>
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1 pt-0.5">
          <span className={cn("flex items-center gap-1.5 text-[13px] font-semibold leading-tight", state.key === "LIVE" ? "text-mint-deep" : "text-fg-2")}>
            {state.key === "LIVE" && <i className="size-1.5 shrink-0 rounded-full bg-mint" aria-hidden />}
            {state.label}
          </span>
          <b className="line-clamp-2 text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{d.title}</b>
          {/* o valor vem no fim da frase: com 2 linhas ele sumia no compre e leve */}
          <span className="line-clamp-4 text-pretty text-[14px] leading-snug text-fg">{glue(rule)}</span>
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
      {result && <Result r={result} />}
      <div className="mt-auto pt-3">
        <div className="flex items-center gap-2 border-t border-line pt-2.5">
          {state.key !== "OVER" && <AvailabilityToggle available={active} action={setDealActive.bind(null, d.id)} name={d.title} onLabel="Ligada" offLabel="Pausada" compact className="hit-y relative" />}
          {/* celular estreito: não cabe ao lado dos dois botões, e a falta da faixa de números já diz isso */}
          <span className={cn("min-w-0 flex-1 whitespace-nowrap text-[13px] leading-tight text-fg-2", !off && "max-[399.98px]:invisible")}>{result ? null : "Sem pedidos"}</span>
          {!off && !problem && <DealShare id={d.id} title={d.title} message={message} art={Boolean(d.imageUrl)} offline={offline} />}
          <Link href={`/painel/promocoes/${d.id}`} aria-label={`Editar ${d.title}`} className="inline-flex h-11 shrink-0 items-center rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised">
            Editar
          </Link>
        </div>
      </div>
    </article>
  );
}
