import type { Metadata } from "next";
import { IntakeForm } from "@/components/intake/intake-form";
import { IntakeGone } from "@/components/intake/intake-gone";
import { peekIntake } from "@/lib/clients/intake";

// título neutro: ele aparece no histórico e na prévia do WhatsApp
const TITLE = "Adiante seu atendimento";
const DESCRIPTION = "Responda pelo celular, em 1 minuto.";
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION },
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};

/** Fora do (site), como o relatório: sem menu, sem cópia no aparelho, sem medição. O HTML só leva o nome da profissional e, para o responsável, o primeiro nome de quem ele responde */
export default async function PatientIntakePage({ params, searchParams }: PageProps<"/ficha/[id]">) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  const link = typeof t === "string" ? await peekIntake(id, t) : null;
  return (
    <main className="grid min-h-dvh grid-cols-[minmax(0,1fr)] content-center bg-bg px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] sm:px-6">
      {link ? <IntakeForm id={id} token={t as string} pro={link.pro} today={link.today} of={link.of} /> : <IntakeGone />}
    </main>
  );
}
