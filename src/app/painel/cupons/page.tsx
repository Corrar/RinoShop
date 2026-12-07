import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Clock, Pencil, Plus, RotateCcw } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { date, money, number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { StubValue, couponTone, endsSoon, expiresLabel } from "@/components/site/coupon-stub";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { FilterChips } from "@/components/painel/filter-chips";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { COUPON_STATUS, COUPON_TEMPLATES, couponStatus, type CouponStatus } from "@/components/painel/coupon-utils";
import { getCouponCopies } from "@/lib/queries/merchant";
import { toggleCouponActive } from "./actions";

export const metadata: Metadata = { title: "Cupons" };

const SAVED: Record<string, string> = {
  novo: "Cupom criado! Ele já aparece na aba Cupons do app.",
  editado: "Cupom atualizado.",
  removido: "Cupom excluído.",
};

const ORDER = { ATIVO: 0, AGENDADO: 1, PAUSADO: 2, ESGOTADO: 3, EXPIRADO: 4 } as const;

const FILTERS: { key: string; emoji: string; label: string; test: (s: CouponStatus) => boolean }[] = [
  { key: "todos", emoji: "🎟️", label: "Todos", test: () => true },
  { key: "ativos", emoji: "✅", label: "No ar", test: (s) => s === "ATIVO" },
  { key: "agendados", emoji: "📅", label: "Agendados", test: (s) => s === "AGENDADO" },
  { key: "pausados", emoji: "⏳", label: "Pausados", test: (s) => s === "PAUSADO" },
  { key: "encerrados", emoji: "📜", label: "Encerrados", test: (s) => s === "EXPIRADO" || s === "ESGOTADO" },
];

type Row = Awaited<ReturnType<typeof db.coupon.findMany>>[number] & { status: CouponStatus; copies: number };

export default async function CuponsPage({ searchParams }: PageProps<"/painel/cupons">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [coupons, copies, limits] = await Promise.all([
    db.coupon.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }),
    getCouponCopies(store.id),
    getStoreLimits(store.id),
  ]);
  const now = new Date();
  const rows: Row[] = coupons
    .map((c) => ({ ...c, status: couponStatus(c, now), copies: copies.get(c.id) ?? 0 }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const live = coupons.filter((c) => c.active && (!c.endsAt || c.endsAt >= now)).length;
  const reached = limits.maxCoupons != null && live >= limits.maxCoupons;

  const filterKey = FILTERS.some((f) => f.key === sp.filtro) ? String(sp.filtro) : "todos";
  const filter = FILTERS.find((f) => f.key === filterKey)!;
  const shown = rows.filter((r) => filter.test(r.status));
  const href = (k: string) => (k === "todos" ? "/painel/cupons" : `/painel/cupons?filtro=${k}`);

  const totalCopies = rows.reduce((s, r) => s + r.copies, 0);
  const top = rows.reduce<Row | null>((best, r) => (r.copies > (best?.copies ?? 0) ? r : best), null);
  const onAir = rows.filter((r) => r.status === "ATIVO").length;
  const nextEnd = rows
    .filter((r) => r.status === "ATIVO" && r.endsAt)
    .sort((a, b) => a.endsAt!.getTime() - b.endsAt!.getTime())[0];
  const codes = new Set(rows.map((r) => r.code));
  const ideas = COUPON_TEMPLATES.filter((t) => !codes.has(t.coupon.code));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        eyebrow="Promoções"
        emoji="🎟️"
        title="Cupons"
        description="Cupons aparecem na sua página e na aba Cupons do app — onde a cidade procura desconto."
        actions={
          <ButtonLink href="/painel/cupons/novo" size="lg">
            <Plus className="size-4" /> Novo cupom
          </ButtonLink>
        }
      />
      <SavedToast message={SAVED[String(sp.salvo)]} />
      {limits.maxCoupons != null && <LimitMeter used={live} max={limits.maxCoupons} noun="cupons ativos" />}
      {reached && (
        <p className="-mt-2 text-[13px] text-fg-3">
          Você ainda pode criar cupons, mas eles ficam pausados até liberar uma vaga.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyCoupons />
      ) : (
        <>
          {/* números rápidos */}
          <section aria-label="Resumo dos cupons" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat emoji="🎟️" value={number(onAir)} label={onAir === 1 ? "cupom no ar" : "cupons no ar"} />
            <Stat emoji="📋" value={number(totalCopies)} label={totalCopies === 1 ? "cópia no app" : "cópias no app"} />
            {top ? (
              <Stat
                emoji="🔥"
                value={top.code}
                label={`mais copiado · ${number(top.copies)} ${top.copies === 1 ? "cópia" : "cópias"}`}
                className="col-span-2 lg:col-span-1"
                mono
              />
            ) : (
              <Stat
                emoji="⏳"
                value={nextEnd ? nextEnd.code : "—"}
                label={nextEnd ? `acaba primeiro · ${expiresLabel(nextEnd.endsAt).toLowerCase()}` : "nenhum cupom com data de fim"}
                className="col-span-2 lg:col-span-1"
                mono
              />
            )}
          </section>

          <FilterChips
            label="Filtrar cupons"
            items={FILTERS.map((f) => ({
              key: f.key,
              emoji: f.emoji,
              label: f.label,
              count: rows.filter((r) => f.test(r.status)).length,
              href: href(f.key),
              active: f.key === filterKey,
            }))}
          />

          {shown.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-white px-6 py-10 text-center">
              <Emoji char="🔍" className="text-[44px]" />
              <p className="mt-1 text-[16px] font-semibold text-ink">Nenhum cupom aqui</p>
              <p className="max-w-sm text-[13.5px] text-fg-2">Tente outro filtro ou crie um cupom novo.</p>
              <ButtonLink href="/painel/cupons" variant="outline" className="mt-2">
                Ver todos
              </ButtonLink>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.map((c) => (
                <li key={c.id}>
                  <CouponRow c={c} />
                </li>
              ))}
            </ul>
          )}

          {ideas.length > 0 && filterKey === "todos" && (
            <section aria-labelledby="ideias" className="mt-2">
              <h2 id="ideias" className="flex items-center gap-2 text-[17px] font-bold text-ink">
                <Emoji char="✨" className="text-[20px]" /> Ideias para o próximo cupom
              </h2>
              <p className="mt-0.5 text-[13px] text-fg-2">Modelos prontos — é só ajustar e publicar.</p>
              <Templates items={ideas} className="mt-3" />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Stat({
  emoji,
  value,
  label,
  className,
  mono,
}: {
  emoji: string;
  value: string;
  label: string;
  className?: string;
  mono?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl border border-line bg-white p-3.5", className)}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken">
        <Emoji char={emoji} className="text-[24px]" />
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className={cn("truncate font-extrabold text-ink", mono ? "text-[16px] tracking-wide" : "text-[20px] tabular-nums")}>
          {value}
        </b>
        <span className="truncate text-[12.5px] text-fg-2">{label}</span>
      </span>
    </div>
  );
}

/** Tíquete do painel: o mesmo visual da aba Cupons do app, com status e controles */
function CouponRow({ c }: { c: Row }) {
  const st = COUPON_STATUS[c.status];
  const ended = c.status === "EXPIRADO" || c.status === "ESGOTADO";
  const dim = ended || c.status === "PAUSADO";
  const tone = couponTone(c.discountType);
  const soon = c.status === "ATIVO" && endsSoon(c.endsAt);
  const when =
    c.status === "AGENDADO"
      ? `Começa em ${date(c.startsAt, { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" })}`
      : c.status === "EXPIRADO" && c.endsAt
        ? `Terminou em ${date(c.endsAt, { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" })}`
        : expiresLabel(c.endsAt);
  const notch = "absolute left-[calc(92px-7px)] size-[14px] rounded-full border border-line bg-sunken";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border bg-white transition-shadow hover:shadow-mat",
        dim ? "border-dashed border-line-2" : "border-line",
      )}
    >
      <Link href={`/painel/cupons/${c.id}`} className="relative flex" aria-label={`Editar cupom ${c.code}`}>
        {/* canhoto */}
        <div
          className={cn(
            "flex w-[92px] shrink-0 flex-col items-center justify-center gap-1.5 px-2 py-3",
            dim ? "bg-sunken text-fg-3" : [tone.bg, tone.text],
          )}
        >
          <Emoji
            char={tone.emoji}
            className={cn("text-[34px] drop-shadow-[0_6px_6px_rgb(0_0_0/.14)]", dim && "opacity-60 grayscale")}
          />
          <StubValue type={c.discountType} value={c.discountValue} />
        </div>
        <i aria-hidden className={cn(notch, "-top-[7px] [clip-path:inset(50%_0_0_0)]")} />
        <i aria-hidden className={cn(notch, "-bottom-[7px] [clip-path:inset(0_0_50%_0)]")} />
        <i aria-hidden className="my-3 border-l border-dashed border-line-2" />

        <div className="min-w-0 flex-1 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate rounded-md border border-dashed border-line-2 bg-sunken px-2 py-0.5 text-[12.5px] font-bold tracking-wide text-ink">
              {c.code}
            </span>
            <Badge tone={st.tone}>{st.label}</Badge>
          </div>
          <p className={cn("mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug", dim ? "text-fg-2" : "text-ink")}>
            {c.title}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
            <span className={cn("inline-flex items-center gap-1", soon && "font-medium text-coral")}>
              <Clock className="size-3.5" />
              {when}
            </span>
            <span aria-hidden className="text-fg-3">•</span>
            <span>{c.minOrder ? `Mín. ${money(c.minOrder)}` : "Sem mínimo"}</span>
            {c.maxUses != null && (
              <>
                <span aria-hidden className="text-fg-3">•</span>
                <span>
                  {number(c.uses)}/{number(c.maxUses)} usados
                </span>
              </>
            )}
          </p>
        </div>
      </Link>

      <div className="flex items-center gap-2 border-t border-line py-1.5 pl-2.5 pr-3">
        {ended ? (
          <Link
            href={`/painel/cupons/${c.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-coral transition-colors hover:bg-coral-soft"
          >
            <RotateCcw className="size-3.5" /> Renovar
          </Link>
        ) : (
          <AvailabilityToggle
            available={c.active}
            action={toggleCouponActive.bind(null, c.id)}
            name={`Cupom ${c.code}`}
            onLabel="Ligado"
            offLabel="Pausado"
          />
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-[12.5px] text-fg-2">
          <Emoji char="📋" className="text-[15px]" />
          <b className="font-semibold tabular-nums text-ink">{number(c.copies)}</b>
          <span className="max-sm:hidden">{c.copies === 1 ? "cópia" : "cópias"}</span>
        </span>
        <Link
          href={`/painel/cupons/${c.id}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-coral transition-colors hover:bg-coral-soft"
        >
          <Pencil className="size-3.5" /> Editar
        </Link>
      </div>
    </article>
  );
}

function Templates({ items, className }: { items: typeof COUPON_TEMPLATES; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}>
      {items.map((t) => (
        <li key={t.key}>
          <Link
            href={`/painel/cupons/novo?modelo=${t.key}`}
            className="group flex h-full flex-col rounded-2xl border border-line bg-white p-3.5 transition-[box-shadow,border-color] hover:border-coral/40 hover:shadow-mat"
          >
            <span className="grid size-12 place-items-center rounded-full bg-sunken transition-transform duration-300 ease-spring group-hover:scale-110">
              <Emoji char={t.emoji} className="text-[28px]" />
            </span>
            <b className="mt-2.5 text-[14.5px] font-semibold leading-tight text-ink">{t.label}</b>
            <span className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{t.hint}</span>
            <span className="mt-auto inline-flex items-center gap-0.5 pt-2.5 text-[13px] font-semibold text-coral">
              Usar modelo <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyCoupons() {
  return (
    <section className="overflow-hidden rounded-3xl border border-line bg-white">
      <div
        className="relative isolate flex flex-col items-start gap-1 overflow-hidden px-5 py-6 text-white sm:px-8 sm:py-8"
        style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
      >
        <span
          aria-hidden
          className="absolute inset-0 -z-10 opacity-50"
          style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
        />
        <span
          aria-hidden
          className="absolute -right-8 top-1/2 -z-10 grid aspect-square h-[120%] -translate-y-1/2 place-items-center rounded-full bg-white sm:right-8 sm:h-[86%]"
        >
          <span className="relative -translate-x-3 sm:translate-x-0">
            <Emoji char="🎟️" className="rotate-[-10deg] text-[64px] drop-shadow-[0_12px_14px_rgb(0_0_0/.25)] sm:text-[84px]" />
            <Emoji char="✨" className="absolute -right-3 -top-3 text-[26px]" />
          </span>
        </span>
        <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-white/85">Primeiro cupom</p>
        <h2 className="max-w-[60%] text-[22px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:max-w-md sm:text-[28px]">
          Cupom traz cliente novo
        </h2>
        <p className="max-w-[60%] text-[13px] leading-snug text-white/90 sm:max-w-md sm:text-[14.5px]">
          Ele aparece na aba Cupons do app, onde a cidade procura desconto.
        </p>
      </div>
      <div className="p-4 sm:p-6">
        <h3 className="text-[15px] font-semibold text-ink">Comece com um modelo</h3>
        <Templates items={COUPON_TEMPLATES} className="mt-3" />
        <div className="mt-4 flex justify-center">
          <ButtonLink href="/painel/cupons/novo" variant="outline" size="lg">
            <Plus className="size-4" /> Criar do zero
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
