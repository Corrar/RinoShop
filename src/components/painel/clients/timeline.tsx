import Link from "next/link";
import { ChevronDown, FileText, Pencil, Ruler, Utensils } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { whenText } from "@/lib/clients/forms";
import type { ClientData, RecordOf } from "@/lib/clients/types";
import { localDayKey } from "@/lib/dates";
import { assess, foldsStale, type AssessmentView } from "@/lib/nutrition/calc";
import { bmiText, cm, kg, pct } from "@/lib/nutrition/format";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

export type ReportRow = { id: string; createdAt: Date; openedAt: Date | null };
type Entry = { key: string; day: string; at: number; icon: ReactNode; title: string; sub: string; voided?: boolean; body?: ReactNode };

/** quantos aparecem antes do "Ver mais antigos" */
const FIRST = 10;

const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function Timeline({ clientId, who, assessments, plans, reports, today, tz }: {
  clientId: string;
  who: ClientData;
  assessments: RecordOf<"NUTRI">[];
  plans: RecordOf<"PLAN">[];
  reports: ReportRow[];
  today: string;
  tz: StoreZone;
}) {
  const base = `/painel/pacientes/${clientId}`;
  const entries: Entry[] = [
    ...assessments.map((r): Entry => {
      const v = assess(r.data, r.day, who);
      return {
        key: r.id,
        day: r.day,
        at: r.createdAt.getTime(),
        icon: <Ruler />,
        title: "Avaliação",
        sub: `${kg(v.weightKg)} · IMC ${bmiText(v)}`,
        voided: r.data.voidedAt !== null,
        body: (
          <>
            <Measures view={v} />
            {foldsStale(r.data.fat, who.sex) && <Text label="Gordura" text="O sexo na ficha mudou. Meça as dobras de novo." />}
            {r.data.conduct && <Text label="Conduta" text={r.data.conduct} />}
            <EditLink href={`${base}/avaliar?corrigir=${r.id}`} />
          </>
        ),
      };
    }),
    ...plans.map(
      (r): Entry => ({
        key: r.id,
        day: r.day,
        at: r.createdAt.getTime(),
        icon: <Utensils />,
        title: "Plano alimentar",
        sub: r.data.meals.length === 1 ? "1 refeição" : `${r.data.meals.length} refeições`,
        voided: r.data.voidedAt !== null,
        body: (
          <>
            {r.data.meals.map((m, i) => (
              <Text key={i} label={[m.time, m.name].filter(Boolean).join(" · ")} text={[m.text, m.swap && `Pode trocar por: ${m.swap}`].filter(Boolean).join("\n")} />
            ))}
            {r.data.notes && <Text label="Orientações" text={r.data.notes} />}
            <EditLink href={`${base}/plano?corrigir=${r.id}`} />
          </>
        ),
      }),
    ),
    ...reports.map(
      (r): Entry => ({
        key: r.id,
        day: localDayKey(r.createdAt, tz),
        at: r.createdAt.getTime(),
        icon: <FileText />,
        title: "Relatório",
        sub: r.openedAt ? "Aberto pelo paciente" : "Não aberto",
      }),
    ),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at);

  const older = entries.slice(FIRST);
  return (
    <>
      <List entries={entries.slice(0, FIRST)} today={today} />
      {older.length > 0 && (
        <details className="group/more border-t border-line">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center text-[14px] font-semibold text-ink group-open/more:hidden [&::-webkit-details-marker]:hidden">Ver mais antigos ({older.length})</summary>
          <List entries={older} today={today} />
        </details>
      )}
    </>
  );
}

function List({ entries, today }: { entries: Entry[]; today: string }) {
  return (
    <ol className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.key}>
          {e.body ? (
            <details className="group">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Head entry={e} today={today} more />
              </summary>
              <div className="grid gap-3 pb-4 pl-[68px] pr-5">{e.body}</div>
            </details>
          ) : (
            <Head entry={e} today={today} />
          )}
        </li>
      ))}
    </ol>
  );
}

function Head({ entry: e, today, more }: { entry: Entry; today: string; more?: boolean }) {
  return (
    <span className="flex min-h-16 items-center gap-3 px-5 py-2.5">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[17px]", e.voided && "text-fg-3")} aria-hidden>
        {e.icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <b className={cn("text-[15px] font-semibold", e.voided ? "text-fg-2" : "text-ink")}>{e.title}</b>
          {e.voided && <Badge>Anulada</Badge>}
        </span>
        <span className={cn("block truncate text-[13.5px] tabular-nums text-fg-2", e.voided && "line-through")}>{e.sub}</span>
      </span>
      <span className="shrink-0 text-[13px] tabular-nums text-fg-2">{upper(whenText(e.day, today))}</span>
      {more ? <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden /> : <span className="w-4" />}
    </span>
  );
}

function Measures({ view: v }: { view: AssessmentView }) {
  const all = [
    { label: "Altura", text: cm(v.heightCm) },
    ...(v.fatPct === null ? [] : [{ label: "Gordura", text: pct(v.fatPct) }]),
    ...(v.waistCm === null ? [] : [{ label: "Cintura", text: cm(v.waistCm) }]),
    ...(v.hipCm === null ? [] : [{ label: "Quadril", text: cm(v.hipCm) }]),
    ...v.measures.map((m) => ({ label: m.label, text: cm(m.cm) })),
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13.5px] sm:grid-cols-3">
      {all.map((m) => (
        <div key={m.label} className="flex items-baseline justify-between gap-2">
          <dt className="text-fg-2">{m.label}</dt>
          <dd className="font-semibold tabular-nums text-ink">{m.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Text({ label, text }: { label: string; text: string }) {
  return (
    <div className="min-w-0 text-[14px] leading-snug">
      <p className="text-[13px] font-medium text-fg-2">{label}</p>
      {text && <p className="mt-0.5 whitespace-pre-wrap break-words text-ink">{text}</p>}
    </div>
  );
}

const EditLink = ({ href }: { href: string }) => (
  <Link href={href} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-full px-2 text-[14px] font-semibold text-ink hover:bg-hover">
    <Pencil className="size-3.5" aria-hidden />
    Corrigir
  </Link>
);
