import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight, Moon } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Peek, TagPill } from "@/app/(site)/perfil/parts";
import type { StoreCardData } from "@/lib/queries/public";

/* ==========================================================================
   "Aberto agora" sem resultado porque tudo está fechado: em vez de um vazio
   genérico, um quadro de horários — quem abre primeiro, quando e o atalho
   para ver as lojas assim mesmo. Estilo dos cartões do perfil (fivebot).
   ========================================================================== */

type Slot = { day: string; time: string; rank: number } | null;

/** "Abre amanhã às 08:00" → { day: "amanhã", time: "08:00" } (hoje < amanhã < outros dias) */
function slotOf(label: string): Slot {
  const m = label.match(/^Abre (.+) às (\d{2}:\d{2})$/);
  if (!m) return null;
  const day = m[1];
  return { day, time: m[2], rank: day === "hoje" ? 0 : day === "amanhã" ? 1 : 2 };
}

export function ClosedNowCard({
  stores,
  heading,
  seeAllHref,
  clearHref,
}: {
  /** lojas que apareceriam sem o filtro "Aberto agora" (todas fechadas) */
  stores: StoreCardData[];
  /** "lojas de moda e roupas" ou "lojas com esses filtros" */
  heading: string;
  seeAllHref: string;
  /** outros filtros além de "Aberto agora": oferece limpar tudo */
  clearHref?: string;
}) {
  const rows = stores
    .map((s) => ({ s, slot: slotOf(s.openLabel) }))
    .sort((a, b) => {
      if (!a.slot || !b.slot) return a.slot ? -1 : b.slot ? 1 : 0;
      return a.slot.rank - b.slot.rank || a.slot.time.localeCompare(b.slot.time);
    });
  const shown = rows.slice(0, 4);
  const first = rows[0]?.slot ? rows[0] : null;
  const n = stores.length;

  return (
    <section className="rise relative mt-5 max-w-[780px] overflow-hidden rounded-[26px] bg-card px-5 pb-6 pt-6 shadow-float sm:px-7 sm:pb-7 sm:pt-7">
      <div aria-hidden className="dots pointer-events-none absolute inset-x-0 top-0 h-28 opacity-60 [mask-image:linear-gradient(#000,transparent)]" />

      <div className="relative">
        <TagPill size="sm" className="gap-1.5">
          <Moon className="size-3.5" strokeWidth={2.2} />
          Fechadas agora
        </TagPill>
        <h3 className="mt-3 max-w-[520px] text-balance text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-ink sm:text-[26px]">
          {n === 1 ? `A ${heading.replace(/^lojas/, "loja")} está fechada agora` : `As ${n} ${heading} estão fechadas agora`}
        </h3>
        <p className="mt-1.5 max-w-[460px] text-pretty text-[14px] leading-snug text-fg-2">
          {first?.slot ? (
            <>
              A primeira abre <b className="font-semibold text-ink">{first.slot.day} às {first.slot.time}</b>. Dá para ver o catálogo e guardar
              itens na sacola enquanto isso.
            </>
          ) : (
            "Dá para ver o catálogo e guardar itens na sacola enquanto isso."
          )}
        </p>
      </div>

      {/* quadro de horários */}
      <ol className="relative mt-5 divide-y divide-line rounded-[20px] bg-sunken/70 px-3.5 sm:mr-[120px] sm:px-4">
        {shown.map(({ s, slot }, i) => (
          <li key={s.id} className="rise" style={{ "--d": i + 1 } as CSSProperties}>
            <Link href={`/loja/${s.slug}`} className="group flex items-center gap-3 py-3">
              <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={36} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink group-hover:underline">{s.name}</span>
                <span className="block truncate text-[12.5px] text-fg-2">{s.neighborhood}</span>
              </span>
              {slot ? (
                <TagPill size="sm" muted={i > 0} className="tabular-nums">
                  {slot.day} · {slot.time}
                </TagPill>
              ) : (
                <TagPill size="sm" muted>
                  sem horário
                </TagPill>
              )}
            </Link>
          </li>
        ))}
        {n > shown.length && (
          <li className="py-2.5 text-[12.5px] font-medium text-fg-2">
            + {n - shown.length} {n - shown.length === 1 ? "loja" : "lojas"}
          </li>
        )}
      </ol>

      <div className="relative mt-5 grid gap-2.5 sm:mr-[120px] sm:flex sm:flex-wrap">
        <Link
          href={seeAllHref}
          scroll={false}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-white transition-transform active:scale-[.97]"
        >
          {n === 1 ? "Ver a loja" : `Ver as ${n} lojas`}
          <ArrowRight className="size-4" />
        </Link>
        {clearHref && (
          <Link
            href={clearHref}
            scroll={false}
            className="inline-flex h-12 items-center justify-center rounded-full bg-sunken px-6 text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]"
          >
            Limpar filtros
          </Link>
        )}
      </div>

      <Peek className="max-sm:hidden" />
    </section>
  );
}
