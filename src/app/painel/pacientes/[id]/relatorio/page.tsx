import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { ActiveLink, ReportMaker } from "@/components/report/report-maker";
import { BackLink } from "@/components/ui/back-link";
import { ButtonLink } from "@/components/ui/button";
import { requireClients } from "@/lib/clients/gate";
import { latestReport, reportData, type ReportRefusal, type ReportStatus } from "@/lib/clients/report";
import { localDayKey } from "@/lib/dates";
import { storeZone, type StoreZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Relatório" };

const FIX: Partial<Record<ReportRefusal["reason"], { label: string; href: (id: string) => string }>> = {
  council: { label: "Preencher", href: () => "/painel/pacientes/comecar" },
  empty: { label: "Avaliar", href: (id) => `/painel/pacientes/${id}/avaliar` },
};

const dayText = (d: Date, tz: StoreZone) => localDayKey(d, tz).split("-").slice(1).reverse().join("/");
/** O texto sai pronto daqui, no relógio da loja */
function statusText(r: ReportStatus, tz: StoreZone): string {
  const until = r.expiresAt ? `Vale até ${dayText(r.expiresAt, tz)}.` : "";
  return `${r.openedAt ? `Aberto em ${dayText(r.openedAt, tz)}.` : "Ainda não foi aberto."} ${until}`;
}

export default async function ClientReportPage({ params }: PageProps<"/painel/pacientes/[id]/relatorio">) {
  const [{ store }, { id }] = await Promise.all([requireClients(), params]);
  const [draft, last] = await Promise.all([reportData(store.id, id), latestReport(store.id, id)]);
  if (!draft.ok && draft.reason === "gone") notFound();
  const link = last?.live ? { id: last.id, text: statusText(last, storeZone(store.state)) } : null;
  const fix = draft.ok ? undefined : FIX[draft.reason];
  return (
    <div className="mx-auto grid w-full max-w-[794px] grid-cols-[minmax(0,1fr)] gap-5">
      <header className="flex items-center gap-1.5">
        <BackLink href={`/painel/pacientes/${id}`} exact aria-label="Voltar para a ficha" className="-ml-2.5 grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-hover">
          <ArrowLeft className="size-5" aria-hidden />
        </BackLink>
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">Relatório</h1>
      </header>
      {draft.ok ? (
        <ReportMaker clientId={id} sheet={draft.sheet} conduct={draft.conduct} plan={draft.plan} link={link} />
      ) : (
        <div className="grid justify-items-start gap-4 rounded-[22px] bg-card p-5 shadow-float">
          <p className="text-[15px] leading-snug text-fg">{draft.error}</p>
          {fix && (
            <ButtonLink href={fix.href(id)} variant="ink" size="lg">
              {fix.label}
            </ButtonLink>
          )}
          {link && <ActiveLink clientId={id} link={link} className="border-t border-line pt-3" />}
        </div>
      )}
    </div>
  );
}
