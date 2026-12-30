import type { ReactNode } from "react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { dayTitle } from "@/lib/calendar-grid";
import type { Sheet, SheetView } from "@/lib/clients/report-data";
import { shortDay } from "@/lib/clients/report-text";
import { bmiChange, bmiText, delta, num } from "@/lib/nutrition/format";
import { cn } from "@/lib/utils";
import { Gauge } from "./gauge";
import { WeightChart } from "./weight-chart";

/**
 * A folha solta-se do lugar fixo do `print-poster` para quebrar de página, e a margem fica com o papel:
 * assim a segunda folha também tem respiro em cima.
 */
const PAPER = `
@page { size: A4; margin: 11mm 14mm; }
@media print {
  /* com o tema escuro, o papel em volta da folha sairia preto */
  html { color-scheme: light !important; }
  html, body { background: white !important; }
  .report-sheet.print-poster { position: static; --color-card: white; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}`;

const longDay = (day: string) => new Date(day).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const years = (age: number) => `${age} ${age === 1 ? "ano" : "anos"}`;
const unique = <T,>(list: T[]) => [...new Set(list)];

const METHOD = { BIO: "bioimpedância", JP3: "três dobras (Pollock)" } as const;
function fatMethodText(history: SheetView[]): string | null {
  const used = history.flatMap((v) => (v.fatMethod ? [{ day: v.day, name: METHOD[v.fatMethod] }] : []));
  if (!used.length) return null;
  const names = unique(used.map((u) => u.name));
  if (names.length === 1) return `% de gordura por ${names[0]}.`;
  return `% de gordura por ${names.map((n) => `${n} em ${used.filter((u) => u.name === n).map((u) => shortDay(u.day)).join(" e ")}`).join(", e por ")}.`;
}

function Page({ first, children }: { first?: boolean; children: ReactNode }) {
  return (
    <section
      data-page
      className={cn("rounded-[24px] bg-card px-5 py-6 shadow-float sm:rounded-[28px] sm:p-10 print:rounded-none print:p-0 print:shadow-none", !first && "break-before-page")}
    >
      {children}
    </section>
  );
}

function Block({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 break-inside-avoid", className)}>
      <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
      {children}
    </div>
  );
}

function Big({ label, value, unit, change }: { label: string; value: string; unit: string; change: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-fg-2">{label}</dt>
      <dd className="mt-1">
        <span className="whitespace-nowrap text-[34px] font-bold leading-none tracking-[-0.04em] text-ink tabular-nums sm:text-[38px]">
          {value}
          {unit && <small className="ml-1 text-[15px] font-semibold tracking-normal text-fg-2">{unit}</small>}
        </span>
        {change && <span className="mt-1.5 block text-[12.5px] leading-tight text-fg-2 tabular-nums">{change}</span>}
      </dd>
    </div>
  );
}

function Numbers({ now, before }: { now: SheetView; before: SheetView | undefined }) {
  const since = (d: string | null) => (d && before ? `${d} desde ${shortDay(before.day)}` : null);
  return (
    <dl className="mt-7 grid print:mt-5 grid-cols-2 gap-x-4 gap-y-6 sm:flex sm:justify-between">
      <Big label="Peso" value={num(now.weightKg, 1)} unit="kg" change={since(delta(now.weightKg, before?.weightKg, "kg"))} />
      <Big label="IMC" value={bmiText(now)} unit="" change={since(bmiChange(now, before))} />
      {now.fatPct !== null && (
        // aparelho e dobras dão números diferentes para a mesma pessoa: não se comparam
        <Big label="% de gordura" value={num(now.fatPct, 1)} unit="%" change={before && before.fatMethod === now.fatMethod ? since(delta(now.fatPct, before.fatPct, "pontos")) : null} />
      )}
      {now.waistCm !== null && <Big label="Cintura" value={num(now.waistCm, 1)} unit="cm" change={since(delta(now.waistCm, before?.waistCm, "cm"))} />}
    </dl>
  );
}

type Row = { label: string; cells: (string | null)[] };
function rowsOf(history: SheetView[]): Row[] {
  const row = (label: string, pick: (v: SheetView) => number | null | undefined): Row => ({ label, cells: history.map((v) => pick(v) ?? null).map((n) => (n === null ? null : num(n, 1))) });
  const main: Row[] = [row("Peso (kg)", (v) => v.weightKg), { label: "IMC", cells: history.map(bmiText) }, row("Gordura (%)", (v) => v.fatPct), row("Cintura (cm)", (v) => v.waistCm)];
  const more = [
    row("Quadril (cm)", (v) => v.hipCm),
    row("Massa magra (kg)", (v) => v.leanKg),
    ...unique(history.flatMap((v) => v.measures.map((m) => m.label))).map((label) => row(`${label} (cm)`, (v) => v.measures.find((m) => m.label === label)?.cm)),
  ];
  // na primeira avaliação, os quatro números grandes já disseram o principal
  return [...(history.length > 1 ? main : []), ...more].filter((r) => r.cells.some((c) => c !== null));
}

function Table({ history, rows }: { history: SheetView[]; rows: Row[] }) {
  const last = history.length - 1;
  return (
    <table className="mt-3 w-full text-[13px] tabular-nums">
      <thead>
        <tr className="text-fg-2">
          <th scope="col" className="pb-1.5 text-left font-normal">
            <span className="sr-only">Medida</span>
          </th>
          {history.map((v, i) => (
            <th key={i} scope="col" className={cn("pb-1.5 pl-2 text-right text-[12px] font-normal", i === last && "font-semibold text-ink")}>
              {shortDay(v.day)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-line">
            <th scope="row" className="py-[5px] print:py-[2px] text-left font-normal text-fg-2">
              {r.label}
            </th>
            {r.cells.map((c, i) => (
              <td key={i} className={cn("py-[5px] print:py-[2px] pl-2 text-right text-fg", i === last && "font-semibold text-ink")}>
                {c ?? <span className="sr-only">não medido</span>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NextVisit({ next, className }: { next: NonNullable<Sheet["next"]>; className?: string }) {
  return (
    <Block title="Próximo retorno" className={className}>
      <p className="mt-1 text-[20px] font-bold leading-snug tracking-[-0.02em] text-ink">
        {dayTitle(next.day)}
        {next.time && `, às\u00a0${next.time}`}
      </p>
    </Block>
  );
}

function Plan({ sheet, plan }: { sheet: Sheet; plan: NonNullable<Sheet["plan"]> }) {
  return (
    <Page>
      <p className="text-[13px] text-fg-2">
        <b className="font-semibold text-ink">{sheet.pro.name}</b> · Nutricionista · {sheet.pro.council}
      </p>
      <h2 className="mt-6 text-[30px] font-bold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[38px]">Plano alimentar</h2>
      <p className="mt-2 text-[14px] text-fg-2">
        {sheet.patient.name} · {longDay(plan.day)}
      </p>
      {plan.meals.length > 0 && (
        <ol className="mt-6">
          {plan.meals.map((m, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-1 break-inside-avoid border-t border-line-2 py-4 sm:grid-cols-[64px_minmax(0,1fr)]">
              <p className="text-[15px] font-semibold text-fg-2 tabular-nums">{m.time}</p>
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h3 className="text-[16px] font-semibold leading-snug text-ink">{m.name}</h3>
                {m.text && <p className="mt-1 whitespace-pre-line text-[14.5px] leading-relaxed text-fg">{m.text}</p>}
                {m.swap && (
                  <p className="mt-2 whitespace-pre-line text-[13.5px] leading-relaxed text-fg-2">
                    <b className="font-semibold text-fg">Pode trocar por</b> {m.swap}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {plan.notes && (
        <Block title="Orientações" className="mt-2 border-t border-line-2 pt-4">
          <p className="mt-1.5 whitespace-pre-line text-[14.5px] leading-relaxed text-fg [overflow-wrap:anywhere]">{plan.notes}</p>
        </Block>
      )}
    </Page>
  );
}

/** A mesma folha na prévia da profissional, na página do paciente e no papel. Sempre clara: é um papel */
export function ReportSheet({ sheet }: { sheet: Sheet }) {
  const { store, pro, patient, history, weights, note, plan, next } = sheet;
  const now = history[history.length - 1];
  const gauges = now.readings.flatMap((r) => (r.band === null ? [] : [{ ...r, band: r.band }]));
  const rows = rowsOf(history);
  const compared = history.length > 1;
  const about = [now.age !== null && years(now.age), `${num(now.heightCm / 100, 2)} m`, `Avaliação ${sheet.number}`, longDay(now.day)].filter(Boolean);
  const method = [fatMethodText(history), gauges.length > 0 && `Faixas: ${unique(gauges.map((g) => g.source)).join("; ")}.`].filter(Boolean);

  return (
    <article className="report-sheet theme-light print-poster grid grid-cols-[minmax(0,1fr)] gap-4">
      <style>{PAPER}</style>
      <Page first>
        <header className="flex items-center gap-3">
          <StoreLogo name={store.name} logoUrl={store.logo} color={store.color} size={46} />
          <div className="min-w-0 leading-tight">
            <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{pro.name}</p>
            <p className="mt-0.5 text-[13px] text-fg-2">Nutricionista · {pro.council}</p>
          </div>
        </header>

        <div className="mt-8 print:mt-5">
          <svg aria-hidden width="36" height="4" className="block">
            <rect width="36" height="4" rx="2" fill={store.color} />
          </svg>
          <h2 className="mt-4 text-balance text-[32px] font-bold leading-[1.04] tracking-[-0.035em] text-ink [overflow-wrap:anywhere] sm:text-[42px]">{patient.name}</h2>
          <p className="mt-2.5 text-[14px] leading-snug text-fg-2">{about.join(" · ")}</p>
        </div>

        <Numbers now={now} before={history[history.length - 2]} />

        <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-6 print:mt-5 print:gap-4">
          {gauges.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 border-t border-line-2 pt-5 sm:grid-cols-2 print:gap-y-3 print:pt-4">
              {gauges.map((r) => (
                <Gauge key={r.key} reading={r} />
              ))}
            </div>
          )}

          {(compared || rows.length > 0 || next) && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 border-t border-line-2 pt-5 sm:grid-cols-2 print:pt-4">
              {compared && (
                // no papel o retorno ocupa o espaço embaixo do gráfico; no celular vem depois da tabela
                <div className="contents sm:flex sm:min-w-0 sm:flex-col sm:gap-6">
                  <Block title="Peso no tempo">
                    <WeightChart points={weights} accent={store.color} />
                  </Block>
                  {next && <NextVisit next={next} className="order-last" />}
                </div>
              )}
              {rows.length > 0 && (
                <Block title={compared ? "Últimas avaliações" : "Outras medidas"}>
                  <Table history={history} rows={rows} />
                </Block>
              )}
              {!compared && next && <NextVisit next={next} />}
            </div>
          )}

          {note && (
            <div className="border-t border-line-2 pt-5 print:pt-4">
              <h3 className="break-after-avoid text-[13px] font-semibold text-ink">Recado</h3>
              <p className="mt-2 whitespace-pre-line text-[16px] leading-relaxed text-ink [overflow-wrap:anywhere] print:text-[14.5px] print:leading-normal">{note}</p>
            </div>
          )}
        </div>

        <footer className="mt-7 break-before-avoid break-inside-avoid border-t border-line-2 pt-3 print:mt-4 text-[11.5px] leading-snug text-fg-2">
          {method.length > 0 && <p>{method.join(" ")}</p>}
          <p className={cn(method.length > 0 && "mt-1")}>Quem avalia estes números é a profissional que assina este relatório.</p>
        </footer>
      </Page>
      {plan && <Plan sheet={sheet} plan={plan} />}
    </article>
  );
}
