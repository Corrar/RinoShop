import type { Metadata } from "next";
import Link from "next/link";
import { CalendarOff, ChevronRight } from "lucide-react";
import { RulesPanel } from "@/components/painel/lessons/rules-form";
import { WeeklyBoard } from "@/components/painel/lessons/weekly-board";
import { BigHeader } from "@/components/painel/surface";
import { requireMerchant } from "@/lib/auth";
import { lessonSchool } from "@/lib/queries/lesson-school";
import { sectionHref } from "@/lib/store-sections";

export const metadata: Metadata = { title: "Regras das aulas" };

const H2 = "text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink";

/** Os limites da escola, o que o app faz sozinho e os horários que se repetem toda semana. Só o dono */
export default async function AulasPage() {
  const { store } = await requireMerchant();
  const school = await lessonSchool(store);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow="Escola" title="Regras das aulas" />
      {!school.agendaOn && (
        <Link href={sectionHref("servico")} className="group -mt-2 flex min-h-[56px] items-center gap-3 rounded-[20px] bg-card px-4 py-2.5 ring-1 ring-line hover:ring-ink">
          <CalendarOff className="size-5 shrink-0 text-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-[14px] leading-snug text-fg">
            <b className="font-semibold text-ink">Ligue o horário marcado</b> para o app achar os horários livres.
          </span>
          <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
        </Link>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 lg:gap-6">
        <RulesPanel initial={school.rules} />
        <div id="ocupado" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] content-start gap-3">
          <div>
            <h2 className={H2}>Ocupado toda semana</h2>
            <p className="mt-1 text-[14px] leading-snug text-fg-2">Aulas e compromissos que o app não conhece.</p>
          </div>
          <WeeklyBoard school={school} />
        </div>
      </div>
    </div>
  );
}
