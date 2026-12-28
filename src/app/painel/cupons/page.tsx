import type { Metadata } from "next";
import { isAndroidApp } from "@/lib/app-mode-server";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, BadgePercent, Clock, Copy, Gift, Plus, RotateCcw, Ticket } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { date, money, number } from "@/lib/format";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { StubValue, endsSoon, expiresLabel } from "@/components/site/coupon-stub";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { couponTemplateIcon } from "@/components/painel/coupon-icons";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { COUPON_IDLE, COUPON_STATUS, COUPON_TEMPLATES, couponIsIdle, couponPlace, couponStatus, freeDeliveryIdle, savedText, titleWarning, type CouponIdle, type CouponPlace, type CouponStatus } from "@/components/painel/coupon-utils";
import { TagPill } from "@/app/(site)/perfil/parts";
import { storeHasBagItem } from "@/lib/queries/app-orders";
import { getCouponCopies } from "@/lib/queries/merchant";
import { toggleCouponActive } from "./actions";

export const metadata: Metadata = { title: "Cupons" };

const ORDER = { ATIVO: 0, AGENDADO: 1, PAUSADO: 2, ESGOTADO: 3, EXPIRADO: 4 } as const;

const FILTERS: { key: string; label: string; test: (s: CouponPlace) => boolean }[] = [
  { key: "todos", label: "Todos", test: () => true },
  { key: "ativos", label: "No ar", test: (s) => s === "ATIVO" },
  { key: "fora", label: "Fora do app", test: (s) => s === "FORA" },
  { key: "agendados", label: "Agendados", test: (s) => s === "AGENDADO" },
  { key: "papegos", label: "Pausados", test: (s) => s === "PAUSADO" },
  { key: "encerrados", label: "Encerrados", test: (s) => s === "EXPIRADO" || s === "ESGOTADO" },
];

type Row = Awaited<ReturnType<typeof db.coupon.findMany>>[number] & { status: CouponStatus; place: CouponPlace; copies: number };

export default async function CuponsPage({ searchParams }: PageProps<"/painel/cupons">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const [coupons, copies, limits, hasBag] = await Promise.all([
    db.coupon.findMany({ where: { storeId: store.id, userId: null }, orderBy: { createdAt: "desc" } }),
    getCouponCopies(store.id),
    getStoreLimits(store.id),
    storeHasBagItem(store.id),
  ]);
  const now = new Date();
  const tz = storeZone(store.state);
  const idle = freeDeliveryIdle(store);
  const rows: Row[] = coupons
    .map((c) => {
      const status = couponStatus(c, now);
      // sem nada para pôr na sacola, nenhum cupom aparece no app (activeCouponWhere)
      return { ...c, status, place: couponPlace(status, hasBag && !couponIsIdle(c.discountType, idle)), copies: copies.get(c.id) ?? 0 };
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const live = coupons.filter((c) => c.active && (!c.endsAt || c.endsAt >= now)).length;
  const reached = limits.maxCoupons != null && live >= limits.maxCoupons;

  const filterKey = FILTERS.some((f) => f.key === sp.filtro) ? String(sp.filtro) : "todos";
  const filter = FILTERS.find((f) => f.key === filterKey)!;
  const shown = rows.filter((r) => filter.test(r.place));
  const href = (k: string) => (k === "todos" ? "/painel/cupons" : `/painel/cupons?filtro=${k}`);

  const totalCopies = rows.reduce((s, r) => s + r.copies, 0);
  const top = rows.reduce<Row | null>((best, r) => (r.copies > (best?.copies ?? 0) ? r : best), null);
  const hidden = !hasBag && rows.some((r) => r.status === "ATIVO" || r.status === "AGENDADO");
  const onAir = rows.filter((r) => r.place === "ATIVO").length;
  const nextEnd = rows
    .filter((r) => r.place === "ATIVO" && r.endsAt)
    .sort((a, b) => a.endsAt!.getTime() - b.endsAt!.getTime())[0];
  const codes = new Set(rows.map((r) => r.code));
  const ideas = COUPON_TEMPLATES.filter((t) => !codes.has(t.coupon.code) && !couponIsIdle(t.coupon.discountType, idle));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <p className="text-[13.5px] font-medium text-fg-3">Promoções</p>
          <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Cupons</h1>
          <p className="mt-2 text-[15px] leading-snug text-fg-2">
            Eles aparecem na sua página e na aba Cupons do app, onde a Região procura desconto.
          </p>
        </div>
        <Link href="/painel/cupons/novo" className={cn(btn("dark"), "w-full sm:w-auto")}>
          <Plus />
          Novo cupom
        </Link>
      </header>

      <SavedToast message={savedText(sp.salvo)} />
      {limits.maxCoupons != null && (
        <div className="grid gap-2">
          <LimitMeter used={live} max={limits.maxCoupons} noun="cupons ativos" inApp={inApp} />
          {reached && (
            <p className="px-1 text-[13px] text-fg-2">Você ainda pode criar cupons, mas eles ficam pausados até liberar uma vaga.</p>
          )}
        </div>
      )}

      {/* outros jeitos de dar desconto */}
      <div className="grid gap-3 md:grid-cols-2">
        <OtherOffer href="/painel/promocoes" icon={<BadgePercent />} title="Promoção do dia" text="Desconto que entra sozinho na sacola, sem código." />
        <OtherOffer
          href="/painel/cupons/indicacao"
          icon={<Gift />}
          title="Indique um amigo"
          text={store.referralEnabled ? "Ligado: seu cliente e o amigo ganham desconto." : "Seu cliente chama um amigo e os dois ganham desconto."}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyCoupons models={ideas} />
      ) : (
        <>
          {hidden && (
            <Link href="/painel/produtos" className="rounded-[20px] bg-amber-soft p-4 text-[13.5px] leading-snug text-amber-deep">
              Seus cupons não aparecem no app agora: sua loja não tem produto disponível para a sacola. Eles voltam sozinhos quando tiver.{" "}
              <b className="font-semibold underline underline-offset-2">Ver produtos</b>
            </Link>
          )}
          {/* números rápidos */}
          <section
            aria-label="Resumo dos cupons"
            className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float lg:grid-cols-3"
          >
            <Stat label="No ar" value={number(onAir)} />
            <Stat label="Cópias no app" value={number(totalCopies)} />
            {top ? (
              <Stat
                label="Mais copiado"
                value={top.code}
                caption={`${number(top.copies)} ${top.copies === 1 ? "cópia" : "cópias"}`}
                className="col-span-2 lg:col-span-1"
                mono
              />
            ) : (
              <Stat
                label="Acaba primeiro"
                value={nextEnd ? nextEnd.code : "—"}
                caption={nextEnd ? expiresLabel(nextEnd.endsAt, undefined, tz) : "Nenhum cupom com data de fim"}
                className="col-span-2 lg:col-span-1"
                mono
              />
            )}
          </section>

          <nav aria-label="Filtrar cupons" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:px-0">
            {FILTERS.map((f, i) => {
              const count = rows.filter((r) => f.test(r.place)).length;
              const active = f.key === filterKey;
              if (count === 0 && i > 0 && !active) return null;
              return (
                <Link
                  key={f.key}
                  href={href(f.key)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold whitespace-nowrap transition-colors",
                    active ? "bg-ink text-on-ink" : "bg-card text-fg-2 shadow-float hover:text-ink",
                  )}
                >
                  {f.label}
                  <span className={cn("text-[12.5px] tabular-nums", active ? "text-on-ink/60" : "text-fg-3")}>{count}</span>
                </Link>
              );
            })}
          </nav>

          {shown.length === 0 ? (
            <div className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
              <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
                <Ticket className="size-5" />
              </span>
              <p className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">Nenhum cupom aqui</p>
              <p className="max-w-sm text-[14px] text-fg-2">Tente outro filtro ou crie um cupom novo.</p>
              <Link href="/painel/cupons" className={cn(btn("line"), "mt-3")}>
                Ver todos
              </Link>
            </div>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
              {shown.map((c) => (
                <li key={c.id} className="min-w-0">
                  <CouponRow c={c} tz={tz} idle={couponIsIdle(c.discountType, idle)} />
                </li>
              ))}
            </ul>
          )}

          {ideas.length > 0 && filterKey === "todos" && (
            <section aria-labelledby="ideias" className="mt-1 grid gap-3">
              <div className="px-1">
                <h2 id="ideias" className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
                  Ideias para o próximo cupom
                </h2>
                <p className="mt-0.5 text-[14px] text-fg-2">Modelos prontos: é só ajustar e publicar.</p>
              </div>
              <Templates items={ideas} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

const SURFACE = "rounded-[28px] bg-card shadow-float";

function OtherOffer({ href, icon, title, text }: { href: string; icon: ReactNode; title: string; text: string }) {
  return (
    <Link href={href} className={cn(SURFACE, "flex items-center gap-3.5 p-4 transition-shadow hover:shadow-[0_0_0_1px_var(--color-line-2)] sm:p-5")}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink [&_svg]:size-[18px]">{icon}</span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <b className="text-[16px] font-semibold text-ink">{title}</b>
        <span className="mt-0.5 text-[13.5px] text-fg-2">{text}</span>
      </span>
      <ArrowUpRight className="size-5 shrink-0 text-fg-3" />
    </Link>
  );
}

/** Botão em pílula: escuro (principal) ou contornado */
function btn(kind: "dark" | "line") {
  return cn(
    "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[15px] font-semibold transition-[opacity,background-color,transform] active:scale-[.98] sm:px-6 [&_svg]:size-[18px]",
    kind === "dark" ? "bg-ink text-on-ink hover:opacity-90" : "border-[1.5px] border-ink text-ink hover:bg-sunken/60",
  );
}

function Stat({
  label,
  value,
  caption,
  className,
  mono,
}: {
  label: string;
  value: string;
  caption?: string;
  className?: string;
  mono?: boolean;
}) {
  return (
    <div className={cn("min-w-0 bg-card px-4 py-4 sm:px-5", className)}>
      <p className="truncate text-[13px] font-medium text-fg-2">{label}</p>
      <p
        className={cn(
          "mt-1.5 truncate font-bold leading-none text-ink",
          mono ? "text-[22px] tracking-[0.02em] sm:text-[24px]" : "text-[28px] tracking-[-0.03em] tabular-nums sm:text-[30px]",
        )}
      >
        {value}
      </p>
      {caption && <p className="mt-1.5 truncate text-[12.5px] text-fg-3">{caption}</p>}
    </div>
  );
}

/** Tíquete do painel: canhoto com o valor, código, status e controles */
function CouponRow({ c, tz, idle }: { c: Row; tz: StoreZone; idle: CouponIdle | null }) {
  const st = COUPON_STATUS[c.status];
  const ended = c.status === "EXPIRADO" || c.status === "ESGOTADO";
  const dim = ended || c.status === "PAUSADO";
  const soon = c.status === "ATIVO" && endsSoon(c.endsAt);
  // o que atrapalha o cupom no ar: não vale para ninguém, ou o título promete outra coisa
  const problem = ended ? null : idle ? COUPON_IDLE[idle].row : titleWarning(c.title, c);
  const when =
    c.status === "AGENDADO"
      ? `Começa em ${date(c.startsAt, { day: "2-digit", month: "short", timeZone: tz })}`
      : c.status === "EXPIRADO" && c.endsAt
        ? `Terminou em ${date(c.endsAt, { day: "2-digit", month: "short", timeZone: tz })}`
        : expiresLabel(c.endsAt, undefined, tz);
  const notch = "absolute left-[calc(96px-8px)] size-4 rounded-full bg-bg";

  return (
    <article className={cn(SURFACE, "overflow-hidden")}>
      <Link href={`/painel/cupons/${c.id}`} className="relative flex" aria-label={`Editar cupom ${c.code}`}>
        {/* canhoto */}
        <div
          className={cn(
            "flex w-24 shrink-0 flex-col items-center justify-center px-2 py-4",
            dim ? "bg-sunken text-fg-3" : "bg-ink text-on-ink",
          )}
        >
          <StubValue type={c.discountType} value={c.discountValue} />
        </div>
        <i aria-hidden className={cn(notch, "-top-2")} />
        <i aria-hidden className={cn(notch, "-bottom-2")} />

        <div className="min-w-0 flex-1 py-3.5 pl-4 pr-4">
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "truncate rounded-full border-[1.5px] border-dashed px-2.5 py-0.5 text-[12.5px] font-bold tracking-[0.04em]",
                dim ? "border-line-2 text-fg-2" : "border-ink text-ink",
              )}
            >
              {c.code}
            </span>
            <StatusPill place={c.place} label={c.place === "FORA" ? "Fora do app" : st.label} />
          </div>
          <p className={cn("mt-2 line-clamp-2 text-[15px] font-semibold leading-snug tracking-[-0.01em]", dim ? "text-fg-2" : "text-ink")}>
            {c.title}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-fg-2">
            <span className={cn("inline-flex items-center gap-1", soon && "font-semibold text-coral")}>
              <Clock className="size-3.5" />
              {when}
            </span>
            <span aria-hidden className="text-fg-3">·</span>
            <span>{c.minOrder ? `Mín. ${money(c.minOrder)}` : "Sem mínimo"}</span>
            {c.firstOrderOnly && (
              <>
                <span aria-hidden className="text-fg-3">·</span>
                <span className="font-medium text-ink">Só 1º pedido</span>
              </>
            )}
            {c.maxUses != null && (
              <>
                <span aria-hidden className="text-fg-3">·</span>
                <span>
                  {number(c.uses)}/{number(c.maxUses)} usados
                </span>
              </>
            )}
          </p>
        </div>
      </Link>

      {problem && (
        <Link href={`/painel/cupons/${c.id}`} className="block border-t border-line bg-amber-soft px-4 py-2.5 text-[13px] font-medium leading-snug text-amber-deep">
          {problem} <span className="font-semibold underline underline-offset-2">Corrigir</span>
        </Link>
      )}

      <div className="flex items-center gap-2 border-t border-line py-2 pl-3 pr-3">
        {ended ? (
          <Link
            href={`/painel/cupons/${c.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13.5px] font-semibold text-ink transition-colors hover:bg-hover"
          >
            <RotateCcw className="size-4" /> Renovar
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
        <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-fg-2" title="Cópias no app">
          <Copy className="size-3.5" />
          <b className="font-semibold tabular-nums text-ink">{number(c.copies)}</b>
          <span className="max-sm:hidden">{c.copies === 1 ? "cópia" : "cópias"}</span>
        </span>
        <Link
          href={`/painel/cupons/${c.id}`}
          className="inline-flex h-8 items-center rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
        >
          Editar
        </Link>
      </div>
    </article>
  );
}

function StatusPill({ place, label }: { place: CouponPlace; label: string }) {
  if (place === "ATIVO")
    return (
      <TagPill size="sm" className="gap-1.5">
        <i className="size-1.5 rounded-full bg-mint" aria-hidden />
        No ar
      </TagPill>
    );
  return (
    <TagPill size="sm" muted={place !== "AGENDADO"}>
      {label}
    </TagPill>
  );
}

function Templates({ items, className }: { items: typeof COUPON_TEMPLATES; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 lg:grid-cols-4", className)}>
      {items.map((t) => {
        const Icon = couponTemplateIcon(t.key);
        return (
          <li key={t.key}>
            <Link
              href={`/painel/cupons/novo?modelo=${t.key}`}
              className="group flex h-full min-h-[136px] flex-col rounded-[24px] bg-card p-4 shadow-float transition-[box-shadow,transform] duration-200 ease-spring hover:shadow-mat active:scale-[.98] sm:p-5"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="grid size-10 place-items-center rounded-full border-[1.5px] border-ink text-ink">
                  <Icon className="size-[18px]" />
                </span>
                <ArrowUpRight className="size-[18px] text-fg-3 transition-colors group-hover:text-ink" />
              </span>
              <b className="mt-auto pt-5 text-[16px] font-semibold leading-tight tracking-[-0.01em] text-ink">{t.label}</b>
              <span className="mt-0.5 text-[13px] leading-snug text-fg-2">{t.hint}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function EmptyCoupons({ models }: { models: typeof COUPON_TEMPLATES }) {
  return (
    <section className="grid gap-6">
      <div className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-6 pt-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]" />
        <p className="text-[13px] font-semibold text-[#ff8a70]">Primeiro cupom</p>
        <h2 className="mt-1 text-[26px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[32px]">Cupom traz cliente novo</h2>
        <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/65">
          Ele aparece na aba Cupons do app, onde a Região procura desconto. Leva menos de um minuto.
        </p>
        <Link
          href="/painel/cupons/novo"
          className="mt-5 inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-white px-6 text-[15px] font-semibold text-ink transition-transform active:scale-[.98] sm:w-auto"
        >
          <Plus className="size-[18px]" /> Criar do zero
        </Link>
      </div>
      <div className="grid gap-3">
        <div className="px-1">
          <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Ou comece com um modelo</h3>
          <p className="mt-0.5 text-[14px] text-fg-2">Cupons que já funcionam: é só ajustar e publicar.</p>
        </div>
        <Templates items={models} />
      </div>
    </section>
  );
}
