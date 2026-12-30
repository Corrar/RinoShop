import type { Metadata } from "next";
import { Motorbike } from "lucide-react";
import { list, Row } from "@/components/motoboy-app/profile/rows";
import { EmergencyButton } from "@/components/motoboy-app/help/emergency";
import { AppRows } from "@/components/motoboy-app/profile/app-rows";
import { FixedProfile } from "@/components/motoboy-app/profile/fixed-profile";
import { NetworkProfile } from "@/components/motoboy-app/profile/network-profile";
import { WorkStores } from "@/components/motoboy-app/profile/stores";
import { Live } from "@/components/motoboy/live";
import { PushCard } from "@/components/motoboy/push-card";
import { ScrollToHash } from "@/components/site/scroll-to-hash";
import { requireRider } from "@/lib/courier/app-access";
import { wakeCheck } from "@/lib/courier/auto-check/run";
import { network } from "@/lib/courier/gate";
import { ownCaseInfo } from "@/lib/courier/own-case";
import { courierProfileView } from "@/lib/courier/queries-courier";
import { db } from "@/lib/db";
import { pushPublicKey } from "@/lib/push";
import { servedCityBySlug } from "@/lib/served-cities";
import { getSettings } from "@/lib/settings";
import { storeZone } from "@/lib/store-zone";

export const metadata: Metadata = { title: "Perfil" };
// como em /motoboys/meu: quem espera a conferência automática pode retomá-la daqui, depois da resposta
export const maxDuration = 300;

export default async function RiderProfilePage() {
  const { user, profile, jobs } = await requireRider("/motoboy/perfil");
  const at = new Date();
  const now = at.toISOString();
  const tz = storeZone(servedCityBySlug(profile?.citySlug ?? "")?.uf);
  const [view, caseInfo, net, settings, pushKey, ends] = await Promise.all([
    profile && courierProfileView(profile.id, at),
    profile && ownCaseInfo(user.id, now, tz),
    network(),
    getSettings(),
    pushPublicKey(),
    db.storeStaff.findMany({ where: { id: { in: jobs.map((j) => j.staffId) } }, select: { id: true, endsAt: true } }),
  ]);
  await wakeCheck(profile);
  const stores = jobs.map((j) => ({ ...j.store, endsAt: ends.find((e) => e.id === j.staffId)?.endsAt?.toISOString() ?? null }));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div>
        <h1 className="px-1 text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink">Perfil</h1>
        {/* os avisos e os combinados trazem direto para cá */}
        <ScrollToHash id="relato" />
        <ScrollToHash id="faltas" />
      </div>
      {profile && view && caseInfo ? (
        <>
          <Live />
          <NetworkProfile
            view={view}
            account={user.name}
            phone={profile.phone}
            bikeColor={profile.bikeColor}
            emergency={profile.emergencySealed ? "SAVED" : profile.insurance === null ? "NOT_ASKED" : "NONE"}
            pausedUntil={profile.statusUntil?.toISOString() ?? null}
            caseInfo={caseInfo}
            on={net.mode !== "OFF"}
            tz={tz}
            now={now}
          />
          {stores.length > 0 && <WorkStores stores={stores} now={now} />}
          <PushCard pushKey={pushKey} always />
        </>
      ) : (
        <>
          <FixedProfile name={user.name} stores={stores} now={now} invite={net.mode !== "OFF"} />
          <PushCard pushKey={pushKey} always text="Entrega nova e recado da loja, na hora." done="Pronto. A gente avisa quando tiver entrega." />
        </>
      )}
      <div className={list}>
        <Row href="/motoboy/moto" icon={<Motorbike />} title="Minha moto" hint="Km, troca de óleo e gasolina por km" />
      </div>
      <EmergencyButton className="bg-card! shadow-float" />
      <AppRows supportPhone={settings.supportPhone} supportEmail={settings.supportEmail} />
    </div>
  );
}
