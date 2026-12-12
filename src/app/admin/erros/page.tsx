import type { Metadata } from "next";
import { Bug, Monitor, Server } from "lucide-react";
import { getErrorLog } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Kpi } from "@/components/admin/bits";
import { ActionButton } from "@/components/admin/action-form";
import { number, relative } from "@/lib/format";
import { clearErrors, resolveError } from "./actions";

export const metadata: Metadata = { title: "Erros" };

export default async function ErrorsPage() {
  await requireAdmin();
  const { rows, last24, occurrences } = await getErrorLog();

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Sistema"
        emoji="🩺"
        title="Erros do app"
        description="Falhas no servidor e telas que quebraram no celular de alguém. O mesmo erro aparece uma vez só, com o total de vezes. Também saem nos logs da hospedagem (procure por app_error)."
        actions={
          rows.length ? (
            <ActionButton action={clearErrors} fields={{}} variant="outline" confirm="Apagar todos os registros?" confirmLabel="Apagar">
              Limpar tudo
            </ActionButton>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Tipos de erro" emoji="🧩" value={number(rows.length)} hint="em 30 dias" />
        <Kpi label="Em 24 horas" emoji="⏱️" value={number(last24)} />
        <Kpi label="Ocorrências" emoji="📈" value={number(occurrences)} />
      </div>

      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-[20px] bg-card p-4 shadow-float sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-fg-2">
                    <Badge tone={r.source === "SERVER" ? "danger" : "amber"}>
                      {r.source === "SERVER" ? <Server className="size-3" /> : <Monitor className="size-3" />}
                      {r.source === "SERVER" ? "Servidor" : "Navegador"}
                    </Badge>
                    <span className="font-semibold tabular-nums text-ink">{number(r.count)}×</span>
                    <span>última {relative(r.lastAt)}</span>
                    {r.count > 1 && <span>· primeira {relative(r.firstAt)}</span>}
                  </div>
                  <p className="mt-2 line-clamp-4 whitespace-pre-line break-words font-mono text-[13px] leading-snug text-ink">{r.message}</p>
                  <p className="mt-1 break-all text-[12.5px] text-fg-2">
                    {[r.routeType, r.path || r.routePath].filter(Boolean).join(" · ")}
                    {r.digest && <> · código {r.digest}</>}
                  </p>
                  {r.stack && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[12.5px] font-medium text-fg-2">Detalhes técnicos</summary>
                      <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-sunken p-3 text-[11.5px] leading-relaxed text-fg-2">{r.stack}</pre>
                    </details>
                  )}
                </div>
                <ActionButton action={resolveError} fields={{ id: r.id }} variant="outline">
                  Resolvido
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Bug />} title="Nenhum erro registrado" description="Quando algo falhar no servidor ou numa tela, aparece aqui." />
      )}
    </div>
  );
}
