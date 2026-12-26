import { Heart, MapPin, MessageCircle, Phone, Star, TicketPercent } from "lucide-react";
import { VerifiedBadge } from "@/components/brand/verified-badge";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { LiveDot } from "@/components/ui/badge";
import { closedByHours, openState, unknownHours } from "@/lib/hours";
import { storeZone } from "@/lib/store-zone";
import { deliveryTimeText, feeRangeText, storeFeeRange } from "@/lib/delivery-text";
import { deliveryLabel, pickupLabel, type StoreKind } from "@/lib/verticals";
import { cn, splitForBadge } from "@/lib/utils";

export type PreviewStore = {
  name: string;
  /** serviço troca as palavras de entrega e retirada */
  kind: StoreKind;
  tagline: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  brandColor: string;
  categoryName: string;
  categoryIcon: string;
  neighborhood: string;
  /** cidade da loja (padrão: a primeira do app) */
  city?: string;
  /** UF da loja (decide o fuso do "aberta agora") */
  state?: string;
  openingHours: string;
  ratingAvg: number;
  ratingCount: number;
  priceLevel: number;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryFee: number | null;
  /** taxas por bairro (mudam a taxa que o cliente vê na lista) */
  deliveryZones?: unknown;
  deliveryZonesOnly?: boolean;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  tags: string[];
  verified?: boolean;
  /** benefício do melhor cupom ativo (ex.: "10% OFF"), para o selo verde */
  couponLabel?: string | null;
};

/** aberta agora? Sem horário informado ela não aparece como fechada: recebe pedidos assim mesmo */
function hoursNow(s: PreviewStore) {
  const { open, label } = openState(s.openingHours, undefined, storeZone(s.state));
  return { open, openLabel: label };
}

const timeText = (s: PreviewStore) => (s.deliveryAvailable ? deliveryTimeText(s.deliveryTimeMin, s.deliveryTimeMax) : null);

/** "Grátis" (verde) / "R$ 5,00" / "R$ 4,00 a R$ 7,00" / "Só retirada" — como na linha de loja do app */
function FeeText({ store }: { store: PreviewStore }) {
  if (!store.deliveryAvailable) {
    return <span>{store.pickupAvailable ? (store.kind === "service" ? pickupLabel(store.kind) : "Só retirada") : "Sem entrega"}</span>;
  }
  const range = storeFeeRange(store);
  if (range.max === 0) return <span className="font-medium text-mint-deep">Grátis</span>;
  if (range.max == null) return <span>Faz entrega</span>;
  return <span>{feeRangeText(range)}</span>;
}

function Dot() {
  return <span className="text-fg-3">•</span>;
}

function RatingLine({ store }: { store: PreviewStore }) {
  return (
    <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-fg-2">
      {store.ratingCount > 0 ? (
        <span className="inline-flex items-center gap-1 font-semibold text-rating">
          <Star className="size-3.5 fill-current" />
          {store.ratingAvg.toFixed(1).replace(".", ",")}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 font-semibold text-coral">Novidade</span>
      )}
      <Dot />
      <span className="truncate">{store.categoryName}</span>
      <Dot />
      <span className="truncate">{store.neighborhood || "Centro"}</span>
    </p>
  );
}

function CouponPill({ label }: { label: string }) {
  return (
    <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md bg-mint-soft px-2 py-1 text-[12.5px] font-medium text-mint-deep">
      <TicketPercent className="size-3.5" />
      Cupom de {label} disponível
    </span>
  );
}

/** Linha da loja como aparece na listagem do app (início, busca, categorias) — estilo iFood */
export function StoreListingPreview({ store, className }: { store: PreviewStore; className?: string }) {
  const hours = hoursNow(store);
  const time = timeText(store);
  const name = store.name.trim() || "Nome da sua loja";
  return (
    <article className={cn("rounded-[20px] bg-card shadow-float p-4", className)}>
      <div className="flex items-start gap-3.5">
        <span className="relative shrink-0">
          <StoreLogo name={name} logoUrl={store.logoUrl} color={store.brandColor} size={64} className="ring-1 ring-line" />
          {closedByHours(hours) && <span className="absolute inset-0 rounded-full bg-white/50" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink">
              <span className="line-clamp-2">
                {store.verified ? <NameWithBadge name={name} /> : name}
              </span>
            </h3>
            <Heart className="mt-0.5 size-5 shrink-0 text-fg-3" aria-hidden />
          </div>
          <RatingLine store={store} />
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-fg-2">
            {time ? <span>{time}</span> : <span className={hours.open ? "" : "text-fg-3"}>{hours.openLabel}</span>}
            <Dot />
            <FeeText store={store} />
          </p>
          {store.couponLabel && <CouponPill label={store.couponLabel} />}
        </div>
      </div>
      {store.tagline && (
        <p className="mt-3 line-clamp-2 border-t border-line pt-3 text-[13px] leading-relaxed text-fg-2">{store.tagline}</p>
      )}
    </article>
  );
}

/** Topo da página da loja (/loja/[slug]) */
export function StoreHeaderPreview({ store, className }: { store: PreviewStore; className?: string }) {
  const hours = hoursNow(store);
  const time = timeText(store);
  const name = store.name.trim() || "Nome da sua loja";
  return (
    <article className={cn("overflow-hidden rounded-[20px] bg-card shadow-float", className)}>
      <StoreCover coverUrl={store.coverUrl} color={store.brandColor} className="h-32" />
      <div className="relative px-4 pb-4">
        <StoreLogo
          name={name}
          logoUrl={store.logoUrl}
          color={store.brandColor}
          size={72}
          className="-mt-9 ring-4 ring-white"
        />
        <h3 className="mt-2 flex items-center gap-1.5 text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
          {name}
          {store.verified && <VerifiedBadge className="size-5" />}
        </h3>
        <RatingLine store={store} />
        {store.tagline && <p className="mt-2 text-[13.5px] leading-relaxed text-fg-2">{store.tagline}</p>}

        <div className="mt-3 grid grid-cols-2 divide-x divide-line rounded-xl border border-line text-[12.5px]">
          <div className="grid gap-0.5 px-3 py-2">
            <span className="text-fg-3">{store.deliveryAvailable ? deliveryLabel(store.kind) : pickupLabel(store.kind)}</span>
            <span className="font-semibold text-ink">
              {time ?? (store.deliveryAvailable ? "Consulte" : "Na loja")} <Dot /> <FeeText store={store} />
            </span>
          </div>
          <div className="grid gap-0.5 px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-fg-3">
              <LiveDot color={hours.open ? "var(--color-mint)" : "var(--color-fg-3)"} />
              {hours.open ? "Aberto" : unknownHours(hours) ? "Horário" : "Fechado"}
            </span>
            <span className="truncate font-semibold text-ink">{unknownHours(hours) ? "Não informado" : hours.openLabel}</span>
          </div>
        </div>

        {store.couponLabel && <CouponPill label={store.couponLabel} />}

        {store.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {store.tags.slice(0, 5).map((t) => (
              <span key={t} className="rounded-full border border-line-2 px-2.5 py-0.5 text-[12px] text-fg">
                {t}
              </span>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-center gap-1 text-[12px] text-fg-3">
          <MapPin className="size-3" /> {store.neighborhood || "Centro"}, {store.city || "Rinópolis"}
        </p>
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <span className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-coral text-[13.5px] font-semibold text-white">
            <MessageCircle className="size-4" /> Chamar no WhatsApp
          </span>
          <span className="grid size-10 place-items-center rounded-[10px] border border-line-2 text-coral">
            <Phone className="size-4" />
          </span>
        </div>
      </div>
    </article>
  );
}

/** Nome + selo: a última palavra fica presa ao selo, para ele não cair sozinho na linha de baixo */
function NameWithBadge({ name }: { name: string }) {
  const [head, tail] = splitForBadge(name);
  return (
    <>
      {head && <span>{head.trimEnd()} </span>}
      <span className={tail ? "whitespace-nowrap" : undefined}>
        {tail}
        <VerifiedBadge className="mb-0.5 ml-1 inline size-4" />
      </span>
    </>
  );
}
