import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JobOffer } from "@/components/motoboy/job-offer";
import { Learn } from "@/components/motoboy/learn";
import { type Place, PLACES } from "@/lib/courier/places";
import { ReportJob } from "@/components/motoboy/report-job";
import { exampleToHim, keepMoney, momentText } from "@/components/motoboy/text";
import { card, GroupLabel, inkButton, JobFacts, Note, PageHead, pageIn, ScamNote, ShopFacts, Tag, upper } from "@/components/motoboy/ui";
import { getCurrentUser } from "@/lib/auth";
import { jobByCode } from "@/lib/courier/queries-courier";

/** uma leitura só para a prévia e a tela */
export const loadJob = cache(async (code: string) => {
  const user = await getCurrentUser();
  return { user, job: await jobByCode(code, user && { userId: user.id }, new Date()) };
});

/** Uma vaga: quem chama, quando, quanto e com que moto. Aceitar é uma proposta; quem fecha é a loja. `at`: no site ou no app; muda só para onde os links levam */
export async function JobScreen({ code, at }: { code: string; at: Place }) {
  const to = PLACES[at];
  const { user, job } = await loadJob(code);
  if (!job) notFound();
  const now = new Date().toISOString();
  const { me, terms: t } = job;
  const open = job.state === "OPEN";
  const signup = !me;
  const free = job.days.filter((d) => d.free).length;

  return (
    <div className={pageIn(at)}>
      <PageHead
        back={me || at === "app" ? to.jobs : undefined}
        title={job.storeName}
        sub={`${job.city}/${job.uf}`}
        aside={!open ? <Tag className="mt-1">Encerrada</Tag> : job.kind === "URGENT" ? <Tag tone="bad" className="mt-1">Para agora</Tag> : <Tag tone="good" className="mt-1">Vaga aberta</Tag>}
      />

      {!open && !me?.deal && (
        <section className={`${card} grid gap-3`}>
          <p className="text-[15px] font-semibold leading-snug text-ink">Esta vaga já foi preenchida. Veja outras.</p>
          <Link href={me || at === "app" ? to.jobs.href : "/motoboys"} className={inkButton}>
            Ver outras vagas
          </Link>
        </section>
      )}

      <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-4`}>
        <div>
          <p className="text-[24px] font-bold leading-[1.1] tracking-[-0.035em] text-ink sm:text-[30px]">{keepMoney(job.summary.pay)}</p>
          <p className="mt-1.5 text-[14.5px] font-semibold leading-snug text-ink">{upper(job.summary.when)}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{exampleToHim(job.example)}</p>
        </div>

        {me?.deal ? (
          <Link href={to.deal(me.deal.id)} className={`${inkButton} min-h-12! w-full`}>
            {me.deal.state === "CLOSED" || me.deal.state === "DONE" ? "Ver meu combinado" : "Ver minha candidatura"}
          </Link>
        ) : !open ? null : signup ? (
          <div className="grid gap-2">
            <Link href={user ? to.signup : `/entrar?next=${encodeURIComponent(to.job(job.code))}`} className={`${inkButton} min-h-12! w-full text-[15px]!`}>
              {user ? "Quero me cadastrar" : "Entrar para me candidatar"}
            </Link>
            <p className="text-center text-[12.5px] leading-snug text-fg-2">{user ? "Para aceitar vagas, faça o cadastro. É grátis." : "Sem conta? Crie na próxima tela, de graça."}</p>
          </div>
        ) : me.canApply ? (
          <JobOffer code={job.code} urgent={job.kind === "URGENT"} days={job.days} pay={t.pay} anyBike={t.bike === "ANY"} storeName={job.storeName} at={at} />
        ) : (
          <div className="grid gap-2.5">
            <Note>{me.message}</Note>
            <Link href={to.profile} className={inkButton}>
              Ver meu perfil
            </Link>
          </div>
        )}
        {open && !me?.deal && (
          <p className="-mt-1 text-center text-[12.5px] text-fg-2">
            Vale até {momentText(job.until, now, t.tz)}
            {job.days.length > 1 && free < job.days.length ? `. ${free === 1 ? "Falta 1 dia" : `Faltam ${free} dias`}` : ""}
          </p>
        )}
      </section>

      <GroupLabel>Como é o trabalho</GroupLabel>
      <section className={card}>
        <JobFacts view={job} when={false} />
      </section>

      {job.store && (
        <>
          <GroupLabel>A loja</GroupLabel>
          <section className={card}>
            <ShopFacts store={job.store} />
          </section>
        </>
      )}

      {signup && (
        <section className={`${card} py-1.5!`}>
          <Learn title="Como funciona" label="Como funciona?">
            <p>O Vitraa só aproxima você da loja. Quem contrata e paga é a loja. O cadastro é grátis.</p>
            <p>Você lê o contrato antes de aceitar, e combina o dia, o valor e a moto. O telefone da loja aparece depois do contrato fechado.</p>
          </Learn>
        </section>
      )}
      <ScamNote />
      {me && open && <ReportJob code={job.code} />}
    </div>
  );
}
