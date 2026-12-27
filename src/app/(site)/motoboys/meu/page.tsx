import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, ChevronRight, FileSignature, IdCard } from "lucide-react";
import { DayCard } from "@/components/motoboy/day-card";
import { Learn } from "@/components/motoboy/learn";
import { DealRow, InviteCard, JobRow } from "@/components/motoboy/lists";
import { Live } from "@/components/motoboy/live";
import { Missing } from "@/components/motoboy/missing";
import { AbsenceAnswer, AskPerson, Available, Contest, Defense, PixForm } from "@/components/motoboy/profile-panel";
import { PushCard } from "@/components/motoboy/push-card";
import { asksHim, momentText } from "@/components/motoboy/text";
import { card, Empty, GroupLabel, inkButton, Note, page, PageHead, ScamNote, Tag, upper } from "@/components/motoboy/ui";
import { GlassTabs } from "@/components/ui/glass";
import { wakeCheck } from "@/lib/courier/auto-check/run";
import { ownCases } from "@/lib/courier/cases";
import { network, requireCourierUser } from "@/lib/courier/gate";
import { courierDeals, courierProfileView, courierToday, jobsForCourier, type CourierProfilePage } from "@/lib/courier/queries-courier";
import { ANSWER_BY, dayText, SEAL_TEXT } from "@/lib/courier/rules";
import { localDayKey } from "@/lib/dates";
import { pushPublicKey } from "@/lib/push";
import { SERVED_CITIES, servedCityBySlug } from "@/lib/served-cities";
import { storeZone, type StoreZone } from "@/lib/store-zone";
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
  const [view, deals, today, net, ownCase] = await Promise.all([courierProfileView(profile.id, at), courierDeals(profile.id, at), courierToday(profile.id, at), network(), caseOf(user.id, now, home)]);
  if (!view) redirect("/motoboys");
  await wakeCheck(profile);
  const zone = new Map([...deals.booked, ...deals.waiting, ...deals.past].map((d) => [d.id, d.terms.tz]));
  const s = view.situation;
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

      {!s.canAccept && <Situation on={net.mode !== "OFF"} view={view} tab={tab} caseInfo={inSituation ? ownCase : null} />}

      {/* a loja disse que não era ele, ou a pausa já acabou: enquanto o caso está aberto, ele ainda conta o seu lado */}
      {tab === "perfil" && !inSituation && ownCase.id && (
        <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
          <div>
            <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">Relato sobre você</h2>
            <p className="mt-1 text-[13.5px] leading-snug text-fg">{ownCase.said ? "Você já contou o seu lado. Dá para acrescentar" : "Uma pessoa do Vitraa vai olhar. Dá para responder"}{ownCase.due && ` até ${ownCase.due}`}.</p>
          </div>
          <Defense caseId={ownCase.id} said={ownCase.said} />
        </section>
      )}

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

type CaseInfo = { id: string | null; due: string | null; said: boolean; appeal: string | null };
/** O caso aberto contra ele (pausa) e o pedido de nova análise, só com o que ele pode saber */
async function caseOf(userId: string, now: string, tz: StoreZone): Promise<CaseInfo> {
  const all = await ownCases({ userId, side: "COURIER" });
  const open = all.find((c) => c.canDefend) ?? null;
  const appeal = all.find((c) => c.appeal) ?? null;
  return {
    id: open?.id ?? null, due: open?.defenseDue && open.defenseDue > now ? momentText(open.defenseDue, now, tz) : null, said: Boolean(open?.said),
    appeal: appeal ? (appeal.closed ? `Nova análise respondida${appeal.resolution ? `: ${appeal.resolution}` : "."}` : "Seu pedido de nova análise foi enviado. A resposta sai em até 5 dias úteis.") : null,
  };
}

/** Por que ainda não dá para aceitar trabalho, e o que fazer */
function Situation({ on, view, tab, caseInfo: c }: { on: boolean; view: CourierProfilePage; tab: Tab; caseInfo: CaseInfo | null }) {
  const s = view.situation;
  const fix = on && (s.key === "DRAFT" || s.key === "FIX" || s.key === "CNH_EXPIRED");
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div>
        <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink">{s.title}</h2>
        <p className="mt-1 text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">{s.text}</p>
        {c?.due && (
          <p className="mt-1.5 text-[13.5px] font-semibold text-ink">
            {c.said ? `Você já contou o seu lado. Dá para acrescentar até ${c.due}.` : `Você tem até ${c.due}.`}
          </p>
        )}
        {s.key === "PENDING" && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">Enquanto isso, você já vê as vagas.</p>}
        {s.key === "PAUSED" && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">Durante a pausa não dá para fechar trabalho novo. O que já está marcado você pode desmarcar sem registro.</p>}
      </div>
      {fix && (
        <Link href="/motoboys/cadastro" className={inkButton}>
          {s.key === "DRAFT" ? "Continuar meu cadastro" : s.answered ? "Enviar meu cadastro" : s.key === "FIX" ? "Corrigir agora" : "Mandar a CNH nova"}
        </Link>
      )}
      {on && s.key === "FIX" && !s.answered && view.canAskPerson && <AskPerson />}
      {c?.id && (tab === "perfil" ? <Defense caseId={c.id} said={c.said} /> : <Link href="/motoboys/meu?aba=perfil" className={inkButton}>Contar o meu lado</Link>)}
      {(s.key === "REJECTED" || s.key === "REMOVED") && (c?.appeal ? <Note tone="plain">{c.appeal}</Note> : <Contest />)}
    </section>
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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** `on`: com a rede desligada, documento e dado novo não são recebidos: os atalhos para isso somem */
function Profile({ view: v, tz, on }: { view: CourierProfilePage; tz: StoreZone; on: boolean }) {
  const day = (iso: string) => dayText(localDayKey(new Date(iso), tz));
  const r = v.record;
  const done = [r.days ? `${plural(r.days, "dia", "dias")} em ${plural(r.stores, "loja", "lojas")}` : "Nenhum dia trabalhado ainda", r.reviewed ? `em ${r.again} de ${r.reviewed} combinados, a loja chamaria de novo` : ""].filter(Boolean).join("; ");
  const groups = (["CHECKED", "DECLARED"] as const).map((state) => ({ state, items: v.items.filter((i) => i.state === state) })).filter((g) => g.items.length);
  return (
    <>
      {v.changeAnswer && (
        <section className={`${card} grid gap-3`}>
          <Note>{v.changeAnswer}</Note>
          {on && (
            <Link href="/motoboys/cadastro" className={inkButton}>
              Mandar de novo
            </Link>
          )}
          {on && v.canAskPerson && <AskPerson />}
        </section>
      )}
      {v.checking && <Note tone="plain">{v.situation.soon ? "Estamos conferindo o que você mandou. Costuma levar poucos minutos." : `Uma pessoa do Vitraa vai conferir o que você mandou, ${ANSWER_BY}.`} Você continua na rede enquanto isso.</Note>}

      <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
        <div className="flex items-center gap-3">
          <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-sunken text-[22px] font-bold text-fg-2">
            {v.photo ? (
              // foto fechada: a rota confere quem está logado, e o otimizador de imagens não tem a sessão
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.photo} alt="" width={64} height={64} className="size-full object-cover" />
            ) : (
              <span aria-hidden>{v.name.trim()[0]?.toUpperCase() ?? "?"}</span>
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold tracking-[-0.02em] text-ink">{v.name}</h2>
            <p className="text-[13px] leading-snug text-fg-2">{upper(done)}.</p>
          </div>
        </div>
        {v.situation.key === "APPROVED" && (
          <div className="border-t border-line pt-1">
            <Available on={v.available} />
          </div>
        )}
        {v.missingText && (
          <p className="rounded-[16px] bg-sunken/70 px-3 py-2.5 text-[13px] leading-snug text-fg">
            <Missing text={v.missingText} /> A loja vê isso antes de te chamar. Você pode trabalhar assim mesmo.
          </p>
        )}
      </section>

      <PixForm set={v.pixSet} changed={v.pixChangedAt && day(v.pixChangedAt)} />

      <section className="overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]">
        {on && ["APPROVED", "CNH_EXPIRED"].includes(v.situation.key) && (
          <Link href="/motoboys/cadastro" className="flex min-h-[56px] items-center gap-3 border-b border-line px-3.5 py-2.5 transition-colors hover:bg-sunken/60 sm:px-5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
              <IdCard className="size-[17px]" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block text-[14px] font-semibold text-ink sm:text-[15px]">CNH, foto, moto e cidades</b>
              <span className="mt-0.5 block text-[12.5px] text-fg-2">
                {v.cnhExpires ? `CNH até ${dayText(v.cnhExpires)}` : "Atualize quando mudar"}
                {v.hasBike ? `. ${v.bikeModel}, ${v.plate}` : ". Moto da loja"}
              </span>
            </span>
            <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          </Link>
        )}
        <div className="px-3.5 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold text-ink sm:text-[15px]">O que a loja vê</h2>
            <Learn title="Conferido ou declarado" className="hit relative text-[13px] font-semibold text-fg-2 underline decoration-line-2 underline-offset-[5px] hover:text-ink">
              <p>
                <b className="font-semibold text-ink">Conferido:</b> foi comparado com o seu documento naquela data. {SEAL_TEXT}
              </p>
              <p>
                <b className="font-semibold text-ink">Declarado:</b> você contou, e a loja lê assim.
              </p>
              <p>Isso não é promessa de como a pessoa vai trabalhar.</p>
            </Learn>
          </div>
          <dl className="mt-1.5 grid gap-1 text-[13px] leading-snug">
            {groups.map((g) => (
              <div key={g.state} className="flex gap-2">
                <dt className="w-[78px] shrink-0 text-fg-2">{g.state === "CHECKED" ? "Conferido" : "Declarado"}</dt>
                <dd className="min-w-0 text-ink">{upper(g.items.map((i) => i.label).join(", "))}</dd>
              </div>
            ))}
          </dl>
          {v.checkedAt && <p className="mt-1.5 text-[12.5px] text-fg-2">Documentos conferidos em {day(v.checkedAt)}.</p>}
        </div>
      </section>

      {v.absences.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <GroupLabel>Meus registros</GroupLabel>
          <ul className={`${card} divide-y divide-line py-1!`}>
            {v.absences.map((a) => (
              <li key={a.dayId} className="py-3 text-[13px] leading-snug">
                <p className="text-fg">
                  <b className="font-semibold text-ink">{a.storeName}</b> marcou que você não apareceu. {upper(a.when)}.
                </p>
                {a.canAnswer ? (
                  <>
                    <p className="mt-0.5 text-fg-2">Responda até {momentText(a.answerUntil, new Date().toISOString(), tz)}.</p>
                    <AbsenceAnswer dayId={a.dayId} />
                  </>
                ) : (
                  <p className="mt-0.5 text-fg-2">{a.reply === "CAME" ? "Você respondeu: fui sim. As lojas não veem este registro." : a.reply === "PROBLEM" ? "Você respondeu: tive um problema. As lojas não veem este registro." : "Sem resposta sua. Conta por 12 meses."}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
