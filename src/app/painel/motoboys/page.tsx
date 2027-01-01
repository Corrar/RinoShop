import type { Metadata } from "next";
import Link from "next/link";
import { Bike, CalendarDays, CircleHelp, FileText, Megaphone, Plus } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { ownCases } from "@/lib/courier/cases";
import { pastDeals, storeEntry, storeJobs, storeRiders, storeToday, type StoreDay } from "@/lib/courier/queries-store";
import { DOOR_TEXT, PERSON_TEXT, SEAL_TEXT } from "@/lib/courier/rules";
import { nearDays } from "@/lib/courier/week";
import { siteUrl } from "@/lib/site";
import { momentText } from "@/components/motoboy/text";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { BeforeHiring } from "@/components/painel/courier/before-hiring";
import { DayCard } from "@/components/painel/courier/day-card";
import { dayCard } from "@/components/painel/courier/day-data";
import { AppealBox, CaseBox, EmailCode, EntryForm } from "@/components/painel/courier/entry";
import { JobRow } from "@/components/painel/courier/job-parts";
import { LiveRefresh } from "@/components/painel/courier/live";
import { RiderRow } from "@/components/painel/courier/rider-row";
import { ShareText } from "@/components/painel/courier/share-buttons";
import { Empty, nb, Notice, pillInk, RiderPhoto } from "@/components/painel/courier/ui";
import { BigHeader, Segmented } from "@/components/painel/surface";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Motoboys", robots: { index: false } };

const TABS = ["hoje", "vagas", "motoboys"] as const;
type Tab = (typeof TABS)[number];
const H2 = "px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink";
const page = "grid grid-cols-[minmax(0,1fr)] gap-6";

export default async function PainelMotoboysPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, store } = await requireMerchant();
  const { aba, dia } = await props.searchParams;
  const now = new Date();
  const tz = storeZone(store.state);
  const [entry, today] = await Promise.all([storeEntry(store.id, now), storeToday(store.id, now)]);
  const running = today.today.length + today.pending.length + today.next.length;
  const inviteText = `Oi! Estou usando o Vitraa para combinar os dias de entrega. Faz seu cadastro, é de graça: ${siteUrl()}/motoboys?loja=${store.slug}. Assim outras lojas da cidade também podem te chamar.`;

  // quem nunca entrou e não tem nada combinado vê só a porta de entrada
  if (entry.state !== "ALLOWED" && !running) return <Entry entry={entry} city={store.city} inviteText={inviteText} />;

  const tab: Tab = TABS.find((t) => t === aba) ?? "hoje";
  const [jobs, cases] = await Promise.all([storeJobs(store.id, now), entry.canHire ? [] : ownCases({ userId: user.id, side: "STORE" })]);
  const arrived = today.today.filter((d) => d.stage === "ARRIVED").length;
  const waiting = jobs.open.reduce((n, j) => n + j.candidates, 0) + jobs.invites.filter((i) => i.state === "ANSWER").length;
  const href = (t: Tab) => (t === "hoje" ? "/painel/motoboys" : `/painel/motoboys?aba=${t}`);
  return (
    <div className={page}>
      {tab !== "motoboys" && <LiveRefresh />}
      <BigHeader eyebrow="Loja" title="Motoboys">
        {entry.canHire && (
          <Link href="/painel/motoboys/nova" className={cn(pillInk, "h-12! shrink-0 px-5! text-[15px]!")}>
            <Plus className="size-[18px]" /> Chamar motoboy
          </Link>
        )}
      </BigHeader>
      <Segmented
        label="Área de motoboys"
        className="sm:w-[420px]"
        fill
        items={[
          { label: "Hoje", href: href("hoje"), active: tab === "hoje", count: arrived || undefined, alert: true },
          { label: "Vagas", href: href("vagas"), active: tab === "vagas", count: waiting || undefined, alert: true },
          { label: "Motoboys", href: href("motoboys"), active: tab === "motoboys" },
        ]}
      />
      {entry.message && (
        <div className="grid gap-3">
          <Notice>{entry.message}{running > 0 && " O que já está combinado continua valendo."}</Notice>
          {cases.map((c) => <CaseBox key={c.id} c={c} due={c.defenseDue && momentText(c.defenseDue, now.toISOString(), tz)} />)}
          {entry.message === "Sua loja está pausada na rede de motoboys." && !cases.some((c) => !c.closed) && <AppealBox />}
        </div>
      )}
      {tab === "hoje" && <Today today={today} canHire={entry.canHire} storeId={store.id} now={now} tz={tz} />}
      {tab === "vagas" && <Jobs jobs={jobs} canHire={entry.canHire} now={now} tz={tz} />}
      {tab === "motoboys" && <Riders storeId={store.id} now={now} tz={tz} inviteText={inviteText} day={dia === "hoje" || dia === "amanha" ? dia : null} />}
      {tab === "motoboys" && <BeforeHiring closed />}
    </div>
  );
}

/* ---------- entrada ---------- */

function Entry({ entry, city, inviteText }: { entry: Awaited<ReturnType<typeof storeEntry>>; city: string; inviteText: string }) {
  const closed = entry.message?.includes("ainda não abriu");
  // rede desligada, cidade fechada ou falta algo no cadastro da loja: o pedido não passaria
  const blocked = entry.state === "NONE" && entry.message !== "Peça primeiro a entrada da loja na rede de motoboys." ? entry.message : null;
  return (
    <div className={cn(page, "mx-auto w-full max-w-[640px] gap-4!")}>
      <BigHeader eyebrow="Loja" title="Motoboys" description={entry.state === "ASKED" || blocked ? undefined : "Deixe sua loja pronta para chamar motoboy."} />
      {entry.state === "ASKED" ? (
        <>
          <Empty icon={<Bike />} title="Pedido enviado. A gente avisa quando liberar." text="Enquanto isso, convide quem já entrega para você." >
            <ShareText text={inviteText} label="Convidar no WhatsApp" />
          </Empty>
          <BeforeHiring closed />
        </>
      ) : blocked ? (
        <Empty icon={<Bike />} title={closed ? `A rede ainda não abriu em ${city}.` : blocked} text={closed ? "Quando abrir, este espaço aparece aqui para você pedir a entrada." : undefined}>
          {blocked.includes("Minha loja") && <Link href="/painel/loja" className={pillInk}>Abrir Minha loja</Link>}
        </Empty>
      ) : (
        <>
          <BeforeHiring />
          {!entry.emailConfirmed && <EmailCode />}
          <EntryForm signerName={entry.signerName} emailConfirmed={entry.emailConfirmed} />
        </>
      )}
    </div>
  );
}

/* ---------- Hoje ---------- */

async function Today({ today, canHire, storeId, now, tz }: { today: Awaited<ReturnType<typeof storeToday>>; canHire: boolean; storeId: string; now: Date; tz: StoreZone }) {
  const all = [...today.today, ...today.pending, ...today.next];
  const past = await pastDeals(storeId, [...new Set(all.map((d) => d.dealId))], now);
  const card = (d: StoreDay) => (
    <DayCard key={d.id} compact terms={d.terms} d={dayCard(d, { dealId: d.dealId, profileId: d.profileId, name: d.courierName, photo: d.photo, phone: d.phone }, now, tz)} />
  );
  return (
    <>
      {all.length === 0 && (
        <Empty icon={<CalendarDays />} title="Ninguém combinado para hoje" text="Seus combinados aparecem aqui, com a cópia do contrato.">
          {canHire && <Link href="/painel/motoboys?aba=motoboys" className="inline-flex min-h-11 items-center justify-center text-[14px] font-semibold text-ink underline underline-offset-2">Ver os motoboys da cidade</Link>}
        </Empty>
      )}
      {today.today.length > 0 && <Section title="Hoje">{today.today.map(card)}</Section>}
      {today.pending.length > 0 && <Section title="Para resolver">{today.pending.map(card)}</Section>}
      {today.next.length > 0 && <Section title="Próximos dias">{today.next.map(card)}</Section>}
      {past.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="anteriores">
          <h2 id="anteriores" className={H2}>Combinados anteriores</h2>
          <ul className="divide-y divide-line rounded-[24px] bg-card px-4 shadow-float">
            {past.map((p) => (
              <li key={p.id}>
                <Link href={`/painel/motoboys/combinado/${p.id}`} className="flex min-h-14 items-center gap-3 py-2.5">
                  <RiderPhoto name={p.name} photo={p.photo} size={36} />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[14.5px] font-semibold text-ink">{p.name}</b>
                    <span className="block text-[12.5px] leading-snug text-fg-2 first-letter:uppercase">{p.when}</span>
                  </span>
                  <FileText className="size-4 shrink-0 text-fg-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 className={H2}>{title}</h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:items-start">{children}</div>
    </section>
  );
}

/* ---------- Vagas ---------- */

function Jobs({ jobs, canHire, now, tz }: { jobs: Awaited<ReturnType<typeof storeJobs>>; canHire: boolean; now: Date; tz: StoreZone }) {
  const left = (iso: string) => momentText(iso, now.toISOString(), tz);
  const list = "grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2";
  return (
    <>
      {jobs.open.length + jobs.invites.length === 0 && (
        <Empty icon={<Megaphone />} title="Nenhuma vaga aberta" text={canHire ? "Publique uma vaga e escolha entre os candidatos, ou convide alguém da lista." : undefined} />
      )}
      {jobs.invites.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="convites">
          <h2 id="convites" className={H2}>Convites</h2>
          <ul className={list}>
            {jobs.invites.map((i) => (
              <li key={i.id}>
                <Link href={`/painel/motoboys/combinado/${i.id}`} className="grid gap-1 rounded-[24px] bg-card p-4 shadow-float transition-colors hover:bg-hover">
                  <span className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-ink">{i.courierName}</b>
                    <Badge tone={i.state === "ANSWER" ? "amber" : "neutral"}>{i.state === "ANSWER" ? (i.countered ? "Propôs outro valor" : "Falta você assinar") : `Falta ${i.courierName} responder`}</Badge>
                  </span>
                  <span className="text-[13.5px] leading-snug text-fg-2">{i.summary.when.charAt(0).toUpperCase() + i.summary.when.slice(1)}</span>
                  <span className="text-[13px] text-fg-2">{nb(i.summary.pay)} · vale até {left(i.expiresAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {jobs.open.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="abertas">
          <h2 id="abertas" className={H2}>Vagas abertas</h2>
          <ul className={list}>{jobs.open.map((j) => <JobRow key={j.id} job={j} left={j.state === "OPEN" ? left(j.until) : null} />)}</ul>
        </section>
      )}
      {jobs.ended.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby="encerradas">
          <h2 id="encerradas" className={H2}>Encerradas</h2>
          <ul className={list}>{jobs.ended.map((j) => <JobRow key={j.id} job={j} left={null} />)}</ul>
        </section>
      )}
    </>
  );
}

/* ---------- Motoboys ---------- */

const GROUP = { WORKED: "Já trabalharam com você", CITY: (city: string) => `Em ${city}`, ALSO: (city: string) => `Também atendem ${city}` };

async function Riders({ storeId, now, tz, inviteText, day }: { storeId: string; now: Date; tz: StoreZone; inviteText: string; day: "hoje" | "amanha" | null }) {
  const list = await storeRiders(storeId, now);
  // o motivo já está no aviso do topo
  if (list.message) return <Empty icon={<Bike />} title="A lista abre quando a loja puder chamar" />;
  const invite = <ShareText text={inviteText} label="Convidar quem já entrega" quiet={list.groups.length > 0} />;
  if (!list.groups.length) return <Empty icon={<Bike />} title={`Ainda não tem motoboy conferido em ${list.city}.`} text="Convide quem já entrega para você.">{invite}</Empty>;
  const near = nearDays(now, tz);
  // o filtro só aparece quando alguém marcou os dias
  const days = list.groups.some((g) => g.riders.some((r) => r.week.length)) && ([[null, "Qualquer dia"], ["hoje", "Hoje"], ["amanha", "Amanhã"]] as const).map(([key, label]) => ({ label, href: `/painel/motoboys?aba=motoboys${key ? `&dia=${key}` : ""}`, active: key === (day ?? null) }));
  const groups = days && day ? list.groups.map((g) => ({ ...g, riders: g.riders.filter((r) => r.week.some((c) => near[day].includes(c))) })).filter((g) => g.riders.length) : list.groups;
  return (
    <>
      <details className="group -mb-3 px-1">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13.5px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <CircleHelp className="size-4 text-fg-3" aria-hidden /> Entenda a lista
        </summary>
        <div className="grid gap-2 pb-3 text-[13.5px] leading-snug text-fg-2">
          <p><b className="font-semibold text-ink">A ordem:</b> primeiro quem já trabalhou com você, depois quem é da cidade, depois quem também atende aqui. Dentro de cada grupo a ordem muda todo dia. Ninguém paga para aparecer antes.</p>
          <p><b className="font-semibold text-ink">Conferido:</b> foi comparado com o documento. <b className="font-semibold text-ink">Declarado:</b> ele contou, e ninguém olhou. <b className="font-semibold text-ink">Falta:</b> ele não tem. <b className="font-semibold text-ink">Não informou:</b> ele não sabe dizer. Você decide se chama assim mesmo.</p>
          <p><b className="font-semibold text-ink">EAR:</b> a CNH permite trabalhar com a moto. <b className="font-semibold text-ink">Placa vermelha:</b> moto registrada para trabalho. <b className="font-semibold text-ink">Vistoria:</b> inspeção do Detran.</p>
          <p><b className="font-semibold text-ink">Documentos conferidos em:</b> {SEAL_TEXT} {PERSON_TEXT} {DOOR_TEXT}</p>
        </div>
      </details>
      {days && (
        <div className="grid gap-2">
          <p className="px-1 text-[13.5px] font-semibold text-ink">Quem costuma trabalhar</p>
          <Segmented label="Quem costuma trabalhar" className="sm:w-[420px]" fill items={days} />
          {day && <p className="px-1 text-[13px] leading-snug text-fg-2">{groups.length ? "Só quem marcou esse dia. Confirme com a pessoa: o convite é que fecha." : "Ninguém marcou esse dia. Em Qualquer dia pode ter quem trabalhe e não marcou."}</p>}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.key} className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby={`grupo-${g.key}`}>
          <h2 id={`grupo-${g.key}`} className={H2}>{g.key === "WORKED" ? GROUP.WORKED : GROUP[g.key](list.city)}</h2>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
            {g.riders.map((r) => <RiderRow key={r.id} rider={r} tz={tz} href={`/painel/motoboys/${r.id}`} />)}
          </ul>
        </section>
      ))}
      {invite}
    </>
  );
}
