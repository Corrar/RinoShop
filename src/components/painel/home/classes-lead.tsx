import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { enrollPanelUrl } from "@/lib/enrollment";
import { elapsedText, number } from "@/lib/format";
import { seatsOpen, type ClassesLeadData } from "@/lib/home/classes-lead";
import type { HomeCtx } from "@/lib/home/types";
import { DayTile, LEAD_CARD, LeadPart, LeadRow, LeadStepCard, NameTile, TimeTile } from "./lead-parts";

/** Aulas de hoje (ou a próxima), alunos esperando resposta e as vagas para divulgar */
export function ClassesLead({ data: d }: { data: ClassesLeadData; ctx: HomeCtx }) {
  if (d.step) return <LeadStepCard {...d.step} />;
  const rows = (list: ClassesLeadData["lessons"]) => list.map((l) => <LeadRow key={l.key} href={l.href} tile={d.today ? <TimeTile time={l.time} /> : <DayTile day={l.day} />} name={l.title} note={l.note} />);
  return (
    <div className={LEAD_CARD}>
      {d.lessons.length > 0 && (
        <LeadPart id="aulas" title={d.today ? "Aulas de hoje" : "Próxima aula"} rest={d.more.length > 0 ? { label: d.more.length === 1 ? "Mais 1 aula" : `Mais ${d.more.length} aulas`, rows: rows(d.more) } : null}>
          {rows(d.lessons)}
        </LeadPart>
      )}
      {d.asks.length > 0 && (
        <LeadPart id="alunos" title={d.total === 1 ? "1 aluno esperando você" : `${number(d.total)} alunos esperando você`} more={d.total > d.asks.length ? { href: "/painel/pedidos/matriculas", label: "Ver todos" } : null}>
          {d.asks.map((e) => (
            <LeadRow key={e.id} href={enrollPanelUrl(e.id)} tile={<NameTile name={e.name} />} name={e.name} note={e.what} wait={`há ${elapsedText(e.minutes)}`} answer={e.booking ? "Marcar" : "Responder"} />
          ))}
        </LeadPart>
      )}
      {d.seats > 0 && (
        <Link href="/painel/divulgar" className="group -mb-1.5 flex min-h-[52px] items-center gap-3 border-t border-line-2 px-5 text-[14px] transition-colors hover:bg-hover active:bg-hover">
          <span className="min-w-0 flex-1 text-fg-2">{seatsOpen(d.seats)}</span>
          <b className="font-semibold text-ink">Divulgar</b>
          <ChevronRight className="-ml-2 size-4 shrink-0 text-ink" aria-hidden />
        </Link>
      )}
    </div>
  );
}
