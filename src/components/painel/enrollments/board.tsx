"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, ChevronRight, GraduationCap, Search, SlidersHorizontal } from "lucide-react";
import { GlassTabs } from "@/components/ui/glass";
import type { BoardEnrollment, StoreLesson } from "@/lib/enrollments";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { raiseEnrollments } from "../enrollments-alert";
import { EnrollmentCard, EnrollmentLine, type CardContext } from "./card";
import { alreadyEnrolling, deskTab, inTab, queuePlaces, startTab, studentGroups, trialOver, type DeskTab } from "./desk";
import { LessonDesk } from "./lessons";

const TABS: { key: DeskTab; label: string; empty: string }[] = [
  { key: "novas", label: "Novas", empty: "Nenhum pedido esperando sua resposta." },
  { key: "espera", label: "Espera", empty: "Ninguém na lista de espera." },
  { key: "alunos", label: "Alunos", empty: "Nenhum aluno confirmado ainda." },
  { key: "experimentais", label: "Experimentais", empty: "Ninguém fazendo aulas experimentais." },
];
/** com mais alunos que isto, a busca aparece */
const SEARCH_FROM = 8;

/**
 * Matrículas da escola (dono e atendente). A lista vem sempre do servidor: OrderAlert, que roda em volta desta
 * página, a atualiza quando chega ou muda um pedido.
 */
export function EnrollmentsBoard({
  enrollments,
  lessons,
  classes,
  rules = null,
  slug,
  storeName,
  origin,
  tz,
  renderedAt,
  openId = null,
  canDelete = false,
  hasCourse,
}: {
  enrollments: BoardEnrollment[];
  /** relógio do servidor: "há 3 min" sai igual no HTML e no navegador */
  renderedAt: number;
  /** matrícula a destacar (veio do toque no aviso) */
  openId?: string | null;
  slug: string;
  /** false = ainda não cadastrou curso (null = quem está vendo não cadastra) */
  hasCourse: boolean | null;
  lessons: StoreLesson[];
  /** regras das aulas em uma linha, com o atalho (null = quem está vendo não muda) */
  rules?: string | null;
  tz: StoreZone;
} & Pick<CardContext, "classes" | "storeName" | "origin"> & { canDelete?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [now, setNow] = useState(renderedAt);
  // guardado aqui porque o endereço é limpo logo depois de abrir
  const [target, setTarget] = useState(openId);
  const [tab, setTab] = useState<DeskTab>(() => startTab(enrollments, openId));
  const isClosed = (id: string | null) => enrollments.some((e) => e.id === id && deskTab(e) === "encerradas");
  const [showClosed, setShowClosed] = useState(() => isClosed(openId));
  const [q, setQ] = useState("");
  if (openId && openId !== target) {
    setTarget(openId);
    setTab(startTab(enrollments, openId));
    if (isClosed(openId)) setShowClosed(true);
  }

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  // o que esta tela mostrou não toca de novo nas outras
  useEffect(() => raiseEnrollments(slug, enrollments), [slug, enrollments]);
  // recarregar não destaca de novo
  useEffect(() => {
    if (openId) router.replace(pathname, { scroll: false });
  }, [openId, pathname, router]);

  const shortcut = rules !== null && (
    <Link href="/painel/aulas" className="group flex min-h-[52px] items-center gap-3 rounded-[20px] bg-card px-4 py-2 ring-1 ring-line transition-shadow hover:ring-ink">
      <SlidersHorizontal className="size-[18px] shrink-0 text-ink" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[14px] text-fg-2">
        <b className="font-semibold text-ink">Regras das aulas</b> {rules}
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3 group-hover:text-ink" aria-hidden />
    </Link>
  );
  if (!enrollments.length)
    return (
      <div className="grid w-full max-w-[720px] grid-cols-[minmax(0,1fr)] gap-3">
        <Empty hasCourse={hasCourse} missing={target !== null} />
        {shortcut}
      </div>
    );

  const of = (t: DeskTab | "encerradas") => enrollments.filter((e) => inTab(e, t));
  const places = queuePlaces(enrollments);
  const shown = of(tab);
  const closed = of("encerradas");
  const ctx: CardContext = {
    now,
    tz,
    storeName,
    origin,
    canDelete,
    classes,
    slug,
    lessons,
    enrolling: new Set(enrollments.filter((e) => trialOver(e) && alreadyEnrolling(e, enrollments)).map((e) => e.id)),
    // chamada da espera vira pedido novo: a tela vai com ela, para confirmar
    onCalled: (id) => {
      setTarget(id);
      setTab("novas");
    },
  };
  const groups = tab === "alunos" ? studentGroups(shown, shown.length > SEARCH_FROM ? q : "", classes) : [];
  // terminou as experimentais: primeiro, porque é a hora do convite
  const over = tab === "experimentais" ? shown.filter(trialOver).sort((a, b) => Number(ctx.enrolling.has(a.id)) - Number(ctx.enrolling.has(b.id))) : [];
  const trials = tab === "experimentais";

  return (
    <div className="grid w-full max-w-[720px] grid-cols-[minmax(0,1fr)] gap-3">
      <GlassTabs label="Situação" kind="tabs" value={tab} onSelect={(k) => setTab(k as DeskTab)} items={TABS.map((t) => ({ key: t.key, label: t.label, count: of(t.key).length, alert: t.key === "novas" }))} />
      {shortcut}
      {target && !enrollments.some((e) => e.id === target) && (
        <p role="status" className="rounded-[20px] bg-card px-4 py-3.5 text-[14.5px] leading-snug text-fg ring-1 ring-line">
          O pedido do aviso não está mais na lista.
        </p>
      )}
      {(tab === "alunos" || trials) && <LessonDesk key={tab} lessons={lessons.filter((l) => (l.kind === "TRIAL") === trials)} now={new Date(now)} tz={tz} />}
      {!shown.length && <p className="rounded-[20px] bg-card px-5 py-8 text-center text-[14.5px] text-fg-2 ring-1 ring-line">{TABS.find((t) => t.key === tab)!.empty}</p>}
      {tab === "alunos" ? (
        <>
          {shown.length > SEARCH_FROM && (
            <div className="relative" role="search">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar aluno"
                aria-label="Buscar aluno"
                className="h-12 w-full rounded-full bg-card pl-11 pr-4 text-[15px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
              />
            </div>
          )}
          {shown.length > 0 && !groups.length && <p className="px-1 py-4 text-center text-[14.5px] text-fg-2">Nenhum aluno com “{q.trim()}”.</p>}
          {groups.map((g) => (
            <section key={g.key} aria-label={`${g.title} ${g.when}`} className="rounded-[20px] bg-card px-4 pb-1 pt-4 ring-1 ring-line sm:px-5">
              <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">
                {g.title} <span className="text-[14px] font-medium tabular-nums text-fg-3">{g.seats || g.items.length}</span>
              </h2>
              {g.when && <p className="text-[13px] leading-snug text-fg-2">{g.when}</p>}
              <ul className="mt-1 divide-y divide-line">
                {g.items.map((e) => (
                  <EnrollmentLine key={e.id} e={e} ctx={ctx} highlight={e.id === target} />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <>
          {over.length > 0 && (
            <h2 className="mt-1 px-1 text-[16px] font-semibold tracking-[-0.01em] text-ink">
              Terminaram as experimentais <span className="text-[14px] font-medium tabular-nums text-fg-3">{over.length}</span>
            </h2>
          )}
          {over.map((e) => (
            <EnrollmentCard key={e.id} e={e} ctx={ctx} highlight={e.id === target} />
          ))}
          {over.length > 0 && over.length < shown.length && <h2 className="mt-1 px-1 text-[16px] font-semibold tracking-[-0.01em] text-ink">Em andamento</h2>}
          {shown
            .filter((e) => !over.includes(e))
            .map((e) => (
              <EnrollmentCard key={e.id} e={e} ctx={ctx} highlight={e.id === target} place={places.get(e.id)} />
            ))}
        </>
      )}

      {closed.length > 0 && (
        <section className="mt-2 rounded-[20px] bg-card px-4 ring-1 ring-line sm:px-5">
          <h2>
            <button type="button" aria-expanded={showClosed} onClick={() => setShowClosed((v) => !v)} className="flex min-h-[52px] w-full items-center gap-2 text-left text-[15px] font-semibold text-ink">
              Encerradas <span className="text-[14px] font-medium tabular-nums text-fg-3">{closed.length}</span>
              <ChevronDown className={cn("ml-auto size-[18px] text-fg-3 transition-transform", showClosed && "rotate-180")} aria-hidden />
            </button>
          </h2>
          {showClosed && (
            <ul className="divide-y divide-line border-t border-line pb-1">
              {closed.map((e) => (
                <EnrollmentLine key={e.id} e={e} ctx={ctx} highlight={e.id === target} closed />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Empty({ hasCourse, missing }: { hasCourse: boolean | null; missing: boolean }) {
  return (
    <section className="grid max-w-[720px] justify-items-center gap-1.5 rounded-[20px] bg-card px-6 py-12 text-center ring-1 ring-line">
      <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
        <GraduationCap className="size-5" aria-hidden />
      </span>
      <h2 className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">{missing ? "Este pedido não está mais na lista" : "Nenhuma matrícula ainda"}</h2>
      <p className="max-w-[400px] text-[14.5px] leading-relaxed text-fg-2">
        {hasCourse === false ? "Cadastre um curso com valor por mês. Os pedidos de matrícula chegam aqui." : "Quando alguém pedir matrícula ou aula experimental na sua página, aparece aqui."}
      </p>
      {hasCourse !== null && (
        <Link href={hasCourse ? "/painel/produtos" : "/painel/produtos/novo"} className="mt-3 inline-flex h-12 items-center rounded-full border-[1.5px] border-ink px-6 text-[15px] font-semibold text-ink transition-colors hover:bg-sunken/60">
          {hasCourse ? "Ver meus cursos" : "Cadastrar curso"}
        </Link>
      )}
    </section>
  );
}
