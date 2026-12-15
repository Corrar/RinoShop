import type { Metadata } from "next";
import { ChevronDown, Clock3, Monitor, Server } from "lucide-react";
import { getErrorLog } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/auth";
import { ActionButton } from "@/components/admin/action-form";
import { Emoji } from "@/components/brand/emoji";
import { Mascot } from "@/components/brand/mascot";
import { pill } from "@/components/site/bits";
import { errorCall, errorHeadline, explainError, type ErrorCause } from "@/lib/error-explain";
import { number, relative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { clearErrors, resolveError } from "./actions";

export const metadata: Metadata = { title: "Erros" };

type Row = Awaited<ReturnType<typeof getErrorLog>>["rows"][number];
type Group = { cause: ErrorCause; rows: Row[]; total: number; lastAt: Date };

/** junta erros diferentes que têm a mesma causa (ex.: 7 consultas que estouraram a fila do banco) */
function groupByCause(rows: Row[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const cause = explainError(r.message);
    const g = map.get(cause.key) ?? { cause, rows: [], total: 0, lastAt: r.lastAt };
    g.rows.push(r);
    g.total += r.count;
    if (r.lastAt > g.lastAt) g.lastAt = r.lastAt;
    map.set(cause.key, g);
  }
  return [...map.values()].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
}

const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

export default async function ErrorsPage() {
  await requireAdmin();
  const { rows, last24, occurrences } = await getErrorLog();
  const groups = groupByCause(rows);
  const server = rows.filter((r) => r.source === "SERVER").reduce((s, r) => s + r.count, 0);
  const browser = occurrences - server;

  return (
    <div className="mx-auto grid w-full max-w-[1000px] grid-cols-[minmax(0,1fr)] gap-6 pb-10">
      <header className="rise pt-2 text-center md:pt-6">
        <h1 className="mx-auto max-w-[15ch] text-[34px] font-bold leading-[1.02] tracking-[-0.05em] text-muted md:max-w-[18ch] md:text-[52px]">
          {rows.length ? (
            <>
              <span className="text-ink">{plural(occurrences, "falha", "falhas")}</span>, {plural(groups.length, "causa", "causas")}.
            </>
          ) : (
            <>
              Tudo <span className="text-ink">calmo</span> por aqui.
            </>
          )}
        </h1>
        <p className="mx-auto mt-3 max-w-[48ch] text-[14px] text-fg-2 md:text-[15px]">
          {rows.length ? (
            <>
              Erros parecidos ficam juntos, com a causa explicada.{" "}
              {last24 > 0 ? (
                <>
                  <b className="font-semibold text-ink">{plural(last24, "tipo", "tipos")}</b> apareceram nas últimas 24 horas.
                </>
              ) : (
                "Nada novo nas últimas 24 horas."
              )}
            </>
          ) : (
            "Nenhuma falha no servidor nem nas telas. Quando algo quebrar, aparece aqui explicado."
          )}
        </p>
        {rows.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 md:mt-7">
            <span className={cn(pill(), "h-10 cursor-default pl-3.5 pr-4 font-medium text-ink")}>
              <Server className="size-[18px] text-coral" aria-hidden />
              Servidor <b className="tabular-nums">{number(server)}</b>
            </span>
            <span className={cn(pill(), "h-10 cursor-default pl-3.5 pr-4 font-medium text-ink")}>
              <Monitor className="size-[18px] text-coral" aria-hidden />
              Navegador <b className="tabular-nums">{number(browser)}</b>
            </span>
            <ActionButton
              action={clearErrors}
              fields={{}}
              variant="ink"
              size="md"
              className="rounded-full"
              confirm="Apagar todos os registros?"
              confirmLabel="Apagar"
            >
              Limpar tudo
            </ActionButton>
          </div>
        )}
      </header>

      {groups.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {groups.map((g) => (
            <CauseCard key={g.cause.key} group={g} />
          ))}
        </ul>
      ) : (
        <Calm />
      )}
    </div>
  );
}

function CauseCard({ group: g }: { group: Group }) {
  const { cause } = g;
  return (
    <li className="rounded-[28px] bg-card p-5 shadow-float sm:p-7">
      <div className="flex items-start gap-3.5 sm:gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sunken sm:size-14">
          <Emoji char={cause.emoji} className="text-[26px] sm:text-[30px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-[21px] font-bold leading-tight tracking-[-0.025em] text-ink sm:text-[24px]">{cause.title}</h2>
            <p className="text-[13px] text-fg-2">
              <b className="font-semibold tabular-nums text-ink">{number(g.total)}×</b> · {relative(g.lastAt)}
            </p>
          </div>
          <p className="mt-1 max-w-[62ch] text-[14px] leading-snug text-fg-2">{cause.text}</p>
        </div>
      </div>

      <p className="mt-4 rounded-2xl bg-sunken px-4 py-3 text-[13.5px] leading-snug text-ink">
        <Emoji char="💡" className="mr-1.5 text-[16px]" />
        {cause.tip}
      </p>

      <ul className="mt-4 divide-y divide-line">
        {g.rows.map((r) => (
          <ErrorRow key={r.id} row={r} />
        ))}
      </ul>

      {g.rows.length > 1 && (
        <div className="mt-4 flex justify-end">
          <ActionButton action={resolveError} fields={{ ids: g.rows.map((r) => r.id).join(",") }} variant="secondary" className="rounded-full">
            Marcar os {g.rows.length} como resolvidos
          </ActionButton>
        </div>
      )}
    </li>
  );
}

function ErrorRow({ row: r }: { row: Row }) {
  const call = errorCall(r.message);
  const route = r.path || r.routePath;
  const Source = r.source === "SERVER" ? Server : Monitor;
  return (
    <li className="py-3 first:pt-1 last:pb-0">
      <div className="flex items-start gap-3">
        <span
          title={r.source === "SERVER" ? "Servidor" : "Navegador"}
          className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-fg-2"
        >
          <Source className="size-4" aria-hidden />
          <span className="sr-only">{r.source === "SERVER" ? "Servidor" : "Navegador"}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words text-[14px] font-medium leading-snug text-ink">
            {call ? <code className="break-all rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[12.5px]">{call}</code> : errorHeadline(r.message)}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fg-2">
            {route && <span className="max-w-full truncate rounded-full bg-sunken px-2 py-0.5 font-mono text-[11.5px] text-ink">{route}</span>}
            <span className="font-semibold tabular-nums text-ink">{number(r.count)}×</span>
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" aria-hidden /> {relative(r.lastAt)}
              {r.count > 1 && <span className="max-sm:hidden">· desde {relative(r.firstAt)}</span>}
            </span>
          </p>
          <details className="group mt-1.5">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-medium text-fg-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              Detalhes técnicos <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <pre className="thin-scrollbar mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-sunken p-3.5 text-[11.5px] leading-relaxed text-fg-2">
              {/* o HTML descarta a quebra de linha inicial do <pre>: sem trim, servidor e navegador divergem */}
              {r.message.trimStart()}
              {r.digest && `\n\ncódigo ${r.digest}`}
              {r.stack && `\n\n${r.stack}`}
            </pre>
          </details>
        </div>
        <ActionButton action={resolveError} fields={{ id: r.id }} variant="outline" size="xs" className="shrink-0 rounded-full">
          Resolvido
        </ActionButton>
      </div>
    </li>
  );
}

function Calm() {
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-card px-6 pb-8 pt-6 text-center shadow-float sm:px-10">
      <Mascot className="mx-auto w-[130px] sm:w-[150px]" title="Mascote do Vitraa" />
      <h2 className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-ink">Nenhum erro registrado</h2>
      <p className="mx-auto mt-1 max-w-[42ch] text-[14px] text-fg-2">
        Falhas no servidor e telas que quebrarem no celular de alguém aparecem aqui, agrupadas pela causa. Também saem nos logs da hospedagem
        (procure por app_error).
      </p>
    </section>
  );
}
