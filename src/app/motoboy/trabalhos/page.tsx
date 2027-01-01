import type { Metadata } from "next";
import type { CourierProfile } from "@prisma/client";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Live } from "@/components/motoboy/live";
import { Empty, PageHead, textButton } from "@/components/motoboy/ui";
import { riderDays } from "@/components/motoboy-app/jobs/load";
import { JobsScreen } from "@/components/motoboy-app/jobs/screen";
import { requireRider } from "@/lib/courier/app-access";
import { network } from "@/lib/courier/gate";
import { situationOf } from "@/lib/courier/profile";
import { courierDeals, jobsForCourier } from "@/lib/courier/queries-courier";
import { pushPublicKey } from "@/lib/push";

export const metadata: Metadata = { title: "Trabalhos" };

/** Trabalhos: o que espera a resposta dele, a agenda, o que falta acertar, as vagas e o que já passou */
export default async function RiderJobsPage() {
  const { profile } = await requireRider("/motoboy/trabalhos");
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-3">{profile ? <Network profile={profile} /> : <StoreOnly />}</div>;
}

/** Quem entrega só para a loja que o cadastrou: não há combinado nem vaga para mostrar */
function StoreOnly() {
  return (
    <>
      <PageHead title="Trabalhos" />
      <Empty icon={<CalendarDays />} title="Seus dias de trabalho são combinados direto com a loja.">
        <Link href="/motoboys" className={textButton}>
          Conhecer a rede de motoboys
        </Link>
      </Empty>
    </>
  );
}

async function Network({ profile }: { profile: CourierProfile }) {
  const at = new Date();
  const now = at.toISOString();
  const [deals, days, net, s, open] = await Promise.all([courierDeals(profile.id, at), riderDays(profile.id, at), network(), situationOf(profile, at), jobsForCourier(profile.id, at)]);
  const abroad = [profile.citySlug, ...profile.alsoCities].filter((c) => net.cities.includes(c)).length === 0;
  return (
    <>
      <Live />
      <JobsScreen deals={deals} days={days} open={open} s={s} mode={net.mode} abroad={abroad} pushKey={net.mode === "ON" ? await pushPublicKey() : null} now={now} week={profile.week} />
    </>
  );
}
