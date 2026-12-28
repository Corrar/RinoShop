import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bell, FileSignature } from "lucide-react";
import { OpenRiderApp } from "@/components/motoboy-app/shell/open-app-link";
import { DayCard } from "@/components/motoboy/day-card";
import { DealRow, InviteCard, JobRow } from "@/components/motoboy/lists";
import { Live } from "@/components/motoboy/live";
import { OpenCase, Profile, Situation } from "@/components/motoboy/profile-parts";
import { Verification } from "@/components/motoboy/verification";
import { checkCard, checkState } from "@/components/motoboy/verification-rules";
import { PushCard } from "@/components/motoboy/push-card";
import { asksHim } from "@/components/motoboy/text";
import { Empty, GroupLabel, page, PageHead, ScamNote, Tag } from "@/components/motoboy/ui";
import { GlassTabs } from "@/components/ui/glass";
import { wakeCheck } from "@/lib/courier/auto-check/run";
import { network, requireCourierUser } from "@/lib/courier/gate";
import { ownCaseInfo } from "@/lib/courier/own-case";
import { courierDeals, courierProfileView, courierToday, jobsForCourier } from "@/lib/courier/queries-courier";
import { pushPublicKey } from "@/lib/push";
import { SERVED_CITIES, servedCityBySlug } from "@/lib/served-cities";
import { storeZone } from "@/lib/store-zone";
import { mapsLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Motoboy", robots: { index: false, follow: false } };
// quem espera a conferência automática pode retomá-la daqui, depois da resposta
export const maxDuration = 300;

const TABS = ["vagas", "combinados", "perfil"] as const;
type Tab = (typeof TABS)[number];

const ufOf = (city: string) => SERVED_CITIES.find((c) => c.name === city)?.uf ?? "SP";
const list = (names: string[]) => new Intl.ListFormat("pt-BR").format(names);

/** A casa do motoboy: Vagas, Combinados e Perfil, com o dia de hoje em cima */
export default async function CourierMinePage({ searchParams }: { searchParams: Promise<{ aba?: string | string[] }> }) {
  const { user, profile } = await requireCourierUser("/motoboys/meu");
  if (!profile) redirect("/motoboys");
  const { aba } = await searchParams;
  const tab: Tab = TABS.find((t) => t === aba) ?? "vagas";
  const at = new Date();
  const now = at.toISOString();
  const home = storeZone(servedCityBySlug(profile.citySlug)?.uf);
  const [view, deals, today, net, ownCase] = await Promise.all([courierProfileView(profile.id, at), courierDeals(profile.id, at), courierToday(profile.id, at), network(), ownCaseInfo(user.id, now, home)]);
  if (!view) redirect("/motoboys");
  await wakeCheck(profile);
  const zone = new Map([...deals.booked, ...deals.waiting, ...deals.past].map((d) => [d.id, d.terms.tz]));
  const s = view.situation;
  const check = checkCard(view);
  const invites = deals.waiting.filter((d) => d.state === "ANSWER");
  // o que espera um toque dele, em número: convite para hoje pode valer 30 minutos
  const toAnswer = invites.length + deals.booked.filter((d) => asksHim(d.next)).length;
  const inProfile = (view.changeAnswer ? 1 : 0) + view.absences.filter((a) => a.canAnswer).length + (ownCase.id && !ownCase.said ? 1 : 0);
  // pausado ou fora da rede, a situação lá em cima já mostra o caso
  const inSituation = ["PAUSED", "REJECTED", "REMOVED"].includes(s.key);

  return (
    <div className={page}>
      <Live />
      <PageHead title={view.name ? `Oi, ${view.name}` : "Motoboy"} sub={[view.city, view.alsoServes.length ? `também atende ${list(view.alsoServes)}` : ""].filter(Boolean).join(", ")} aside={s.canAccept && <Tag tone="good" className="mt-1">{s.title}</Tag>} />
      <OpenRiderApp />
      <GlassTabs
        value={tab}
        label="Motoboy"
        size="sm"
        fill
        items={[
          { key: "vagas", label: "Vagas", href: "/motoboys/meu" },
          { key: "combinados", label: "Combinados", href: "/motoboys/meu?aba=combinados", count: toAnswer, alert: true },
          { key: "perfil", label: "Perfil", href: "/motoboys/meu?aba=perfil", count: inProfile, alert: true },
        ]}
      />

      <Verification card={check} at="site" on={net.mode !== "OFF"} now={now} />
      {!s.canAccept && !checkState(check) && <Situation on={net.mode !== "OFF"} view={view} answers={tab === "perfil"} caseInfo={inSituation ? ownCase : null} />}

      {/* a loja disse que não era ele, ou a pausa já acabou: enquanto o caso está aberto, ele ainda conta o seu lado */}
      {tab === "perfil" && !inSituation && ownCase.id && <OpenCase caseInfo={ownCase} />}

      {tab === "vagas" && invites.map((d) => <InviteCard key={d.id} deal={d} now={now} />)}

      {tab !== "perfil" &&
        today.map((d) => (
          <DayCard
            key={d.id}
            day={d}
            terms={null}
            tz={zone.get(d.dealId) ?? home}
            now={now}
            dealHref={`/motoboys/combinado/${d.dealId}`}
            place={{ storeName: d.storeName, slug: d.slug, phone: d.phone, mapHref: d.address ? mapsLink(d.address, d.city, ufOf(d.city)) : null }}
          />
        ))}

      {tab === "vagas" && <Jobs shown={invites.map((d) => d.id)} profileId={profile.id} at={at} off={net.mode !== "ON"} sees={["APPROVED", "PENDING", "CNH_EXPIRED"].includes(s.key)} unfinished={s.key === "DRAFT" || s.key === "FIX"} pushKey={await pushPublicKey()} />}
      {tab === "combinados" && <Deals deals={{ ...deals, booked: deals.booked.filter((d) => !today.some((t) => t.id === d.next?.id)) }} now={now} today={today.length > 0} />}
      {tab === "perfil" && <Profile view={view} tz={home} on={net.mode !== "OFF"} />}
    </div>
  );
}

/** `shown`: propostas que já estão no cartão de cima. `sees`: a situação dele deixa ver vagas. Pausado ou fora da rede, a lista vazia não pode parecer falta de vaga */
async function Jobs({ shown, profileId, at, off, sees, unfinished, pushKey }: { shown: string[]; profileId: string; at: Date; off: boolean; sees: boolean; unfinished: boolean; pushKey: string | null }) {
  if (!sees && !off) return unfinished ? <Empty icon={<Bell />} title="As vagas aparecem aqui quando você mandar o cadastro." /> : null;
  const { cities, jobs: all } = await jobsForCourier(profileId, at);
  const jobs = all.filter((j) => !j.deal || !shown.includes(j.deal.id));
  return (
    <>
      <PushCard pushKey={pushKey} />
      {jobs.length > 0 ? (
        <>
          <GroupLabel>{jobs.length === 1 ? "1 vaga aberta" : `${jobs.length} vagas abertas`}</GroupLabel>
          <div className="stagger grid grid-cols-[minmax(0,1fr)] gap-3">
            {jobs.map((j) => (
              <JobRow key={j.code} job={j} now={at.toISOString()} />
            ))}
          </div>
        </>
      ) : all.length > 0 ? null : (
        <Empty icon={<Bell />} title={off ? "As vagas ainda não abriram. O que você já combinou continua em Combinados." : `Nenhuma vaga aberta em ${list(cities)} agora. Ligue os avisos e a gente te chama.`} />
      )}
      <ScamNote />
    </>
  );
}

/** `today`: o dia de hoje já está no cartão de cima, e não se repete na lista */
function Deals({ deals, now, today }: { deals: Awaited<ReturnType<typeof courierDeals>>; now: string; today: boolean }) {
  const groups = [
    { title: "Esperando resposta", rows: deals.waiting },
    { title: "Marcados e a acertar", rows: deals.booked },
    { title: "Já passaram", rows: deals.past },
  ].filter((g) => g.rows.length);
  if (!groups.length) return today ? null : <Empty icon={<FileSignature />} title="Seus combinados aparecem aqui, com a cópia do contrato." />;
  return groups.map((g) => (
    <section key={g.title} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <GroupLabel>{g.title}</GroupLabel>
      <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]">
        {g.rows.map((d) => (
          <DealRow key={d.id} deal={d} now={now} />
        ))}
      </div>
    </section>
  ));
}
