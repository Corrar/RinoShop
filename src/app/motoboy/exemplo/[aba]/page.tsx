import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Motorbike } from "lucide-react";
import { RiderDeliveries } from "@/components/motoboy-app/deliveries/rider-deliveries";
import { EarningsScreen } from "@/components/motoboy-app/earnings/screen";
import { ExampleView } from "@/components/motoboy-app/example-view";
import { EmergencyButton } from "@/components/motoboy-app/help/emergency";
import { JobsScreen } from "@/components/motoboy-app/jobs/screen";
import { AppRows } from "@/components/motoboy-app/profile/app-rows";
import { list, Row } from "@/components/motoboy-app/profile/rows";
import { NetworkProfile } from "@/components/motoboy-app/profile/network-profile";
import { EXAMPLE } from "@/components/motoboy-app/shell/tabs";
import { requireAdmin } from "@/lib/auth";
import { EXAMPLE_STATES, exampleBoard, exampleEarnings, exampleJobs, exampleProfile } from "@/lib/courier/example";
import { DEFAULT_ZONE } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Exemplo" };

/** O dono vê o app do motoboy: as telas de verdade com dados inventados. Não abre a conta de ninguém */
export default async function RiderExamplePage({ params, searchParams }: PageProps<"/motoboy/exemplo/[aba]">) {
  await requireAdmin();
  const { aba } = await params;
  const now = new Date();
  if (aba === "entregas") {
    const { tela } = await searchParams;
    const state = EXAMPLE_STATES.find(([key]) => key === tela)?.[0] ?? "novo";
    return (
      <ExampleView home states={EXAMPLE_STATES.map(([key, label]) => ({ label, href: `${EXAMPLE}/entregas?tela=${key}`, on: key === state }))}>
        <RiderDeliveries key={state} example board={exampleBoard(state, now)} ways={false} pushKey={null} openId={null} />
      </ExampleView>
    );
  }
  if (aba === "ganhos")
    return (
      <ExampleView>
        <EarningsScreen view={exampleEarnings(now)} network cashCents={0} />
      </ExampleView>
    );
  if (aba === "trabalhos")
    return (
      <ExampleView>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <JobsScreen {...exampleJobs(now)} />
        </div>
      </ExampleView>
    );
  if (aba === "perfil")
    return (
      <ExampleView>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h1 className="px-1 text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink">Perfil</h1>
          <NetworkProfile view={exampleProfile(now)} account="Motoboy Exemplo" phone={null} bikeColor="preta" emergency="SAVED" pausedUntil={null} caseInfo={{ id: null, due: null, said: false, appeal: null }} on tz={DEFAULT_ZONE} now={now.toISOString()} />
          <div className={list}>
            <Row href="/motoboy/moto" icon={<Motorbike />} title="Minha moto" hint="Km, troca de óleo e gasolina por km" />
          </div>
          <EmergencyButton className="bg-card! shadow-float" />
          <AppRows supportPhone="" supportEmail="" />
        </div>
      </ExampleView>
    );
  notFound();
}
