import type { Metadata } from "next";
import { ReportDoor } from "@/components/report/report-door";
import { ReportGone } from "@/components/report/report-gone";
import { peekReport } from "@/lib/clients/report";

// título neutro: ele aparece no histórico, na prévia do WhatsApp e no nome do PDF
export const metadata: Metadata = {
  title: "Relatório",
  description: "Abra para ver.",
  openGraph: { title: "Relatório", description: "Abra para ver." },
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};

/**
 * Fora do (site): sem o menu do app, sem a marca que deixa a página guardada no aparelho.
 * O HTML desta página nunca leva dado do paciente: só diz se o link vale.
 */
export default async function PatientReportPage({ params, searchParams }: PageProps<"/relatorio/[id]">) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  const link = typeof t === "string" ? await peekReport(id, t) : null;
  return (
    <main className="grid min-h-dvh grid-cols-[minmax(0,1fr)] content-center bg-bg px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] sm:px-6">
      {link ? <ReportDoor id={id} token={t as string} asksBirth={link.asksBirth} /> : <ReportGone />}
    </main>
  );
}
