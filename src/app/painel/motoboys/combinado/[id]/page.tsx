import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarX2, ChevronDown, ChevronRight, FileText, Hourglass, MessageCircle, Scale } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import type { DealView } from "@/lib/courier/deal-view";
import { storeContract, storeDealView, storeEntry } from "@/lib/courier/queries-store";
import { ITEM_LABEL } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import { momentText } from "@/components/motoboy/text";
import { storeZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { Back } from "@/components/painel/courier/back";
import { DayCard } from "@/components/painel/courier/day-card";
import { dateText, dayCard } from "@/components/painel/courier/day-data";
import { ReviewBox, UndoDeal, WithdrawDeal } from "@/components/painel/courier/deal-buttons";
import { DealClosing } from "@/components/painel/courier/deal-closing";
import { DealFacts } from "@/components/painel/courier/deal-facts";
import { LiveRefresh } from "@/components/painel/courier/live";
import { RiderActions } from "@/components/painel/courier/rider-actions";
import { Empty, nb, Notice, pillInk, pillLine, recordText, RiderPhoto } from "@/components/painel/courier/ui";
import { Badge, type BadgeTone } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Combinado" };

/** Proposta que não virou contrato, ou contrato desfeito: uma frase do que houve */
function endedText(state: DealView["state"], name: string): { title: string; text: string } | null {
  switch (state) {
    case "EXPIRED": return { title: "O prazo acabou", text: "Ninguém fechou a tempo. Você pode chamar de novo." };
    case "DECLINED": return { title: "Não deu certo desta vez", text: `Este combinado com ${name} não foi aceito.` };
    case "WITHDRAWN": return { title: "Proposta retirada", text: "Nada foi combinado." };
    case "BUSY": return { title: `${name} fechou outro trabalho`, text: "Ele não está mais livre nesse horário." };
    case "NOT_CHOSEN": return { title: "Vaga encerrada", text: "Este candidato não foi escolhido." };
    case "CANCELLED": return { title: "Combinado desfeito", text: "Todos os dias foram desmarcados." };
    default: return null;
  }
}
const BADGE: Partial<Record<DealView["state"], { text: string; tone: BadgeTone }>> = {
  ANSWER: { text: "Falta você responder", tone: "amber" }, WAITING: { text: "Esperando resposta", tone: "neutral" }, CLOSED: { text: "Contrato fechado", tone: "mint" }, DONE: { text: "Concluído", tone: "neutral" },
};

export default async function CombinadoPage(props: { params: Promise<{ id: string }> }) {
  const { store } = await requireMerchant();
  const { id } = await props.params;
  const now = new Date();
  const tz = storeZone(store.state);
  const [v, contract] = await Promise.all([storeDealView(id, store.id, now), storeContract(id, store.id)]);
  if (!v) notFound();
  const { deal, days, courier } = v;
  const name = deal.courierName;
  const closed = deal.state === "CLOSED" || deal.state === "DONE";
  const ended = endedText(deal.state, name);
  // assinei a versão anterior e ele mudou os itens ou a moto: a loja confere e fecha de novo
  const changed = deal.state === "ANSWER" && deal.version > 1 && !deal.countered && v.signed;
  const wa = whatsappLink(courier?.phone, `Oi, ${name}! Aqui é ${store.name}.`);
  // rede desligada ou loja pausada: contrato novo não fecha, e a tela diz antes do botão
  const entry = deal.state === "ANSWER" ? await storeEntry(store.id, now) : null;
  const badge = BADGE[deal.state];
  return (
    <div className="mx-auto grid w-full max-w-[640px] grid-cols-[minmax(0,1fr)] gap-4">
      {deal.state !== "ANSWER" && <LiveRefresh />}
      <Back href={deal.jobId && deal.state === "ANSWER" && deal.kind !== "INVITE" ? `/painel/motoboys/vaga/${deal.jobId}` : "/painel/motoboys"} label={deal.state === "ANSWER" && deal.kind !== "INVITE" && deal.jobId ? "Vaga" : undefined} />
      <header className="flex items-center gap-3.5 px-1">
        <RiderPhoto name={name} photo={courier?.photo ?? null} size={60} />
        <div className="min-w-0 flex-1">
          {badge && <Badge tone={badge.tone}>{badge.text}</Badge>}
          <h1 className="mt-1 text-balance text-[24px] font-bold leading-[1.1] tracking-[-0.035em] text-ink [overflow-wrap:anywhere]">{deal.state === "ANSWER" ? `Fechar com ${name}` : name}</h1>
          <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{closed ? `Combinado nº ${deal.number}` : courier ? recordText(courier.record) : ""}</p>
        </div>
        {closed && wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Falar com ${name} no WhatsApp`} className={cn(pillLine, "size-11 shrink-0 px-0!")}><MessageCircle className="size-[18px]" /></a>
        )}
      </header>

      {entry?.message && <Notice>{entry.message}</Notice>}
      {entry?.canHire && contract && (
        <>
          {changed && <Notice><b className="font-semibold">Confira de novo.</b> O cadastro, o combinado ou o texto do contrato mudou depois que você assinou.</Notice>}
          {deal.countered && <Notice icon={false}><b className="font-semibold">{name} propôs outro valor:</b> {nb(deal.summary.pay)}.</Notice>}
          <DealClosing
            deal={deal}
            contract={contract}
            missing={v.missing}
            missingText={v.missingText}
            cta={changed ? "Confere, fechar contrato" : deal.countered ? "Aceitar e fechar contrato" : deal.jobId ? "Fechar contrato" : "Assinar e mandar convite"}
          />
          {v.notice && <Notice icon={false}>{v.notice}</Notice>}
          <p className="text-center text-[12.5px] text-fg-3">Vale até {momentText(deal.expiresAt, now.toISOString(), tz)}.</p>
        </>
      )}

      {deal.state === "WAITING" && (
        <>
          <section className="grid justify-items-center gap-1.5 rounded-[24px] bg-card px-5 py-6 text-center shadow-float">
            <Hourglass className="size-7 text-fg-3" aria-hidden />
            <h2 className="text-[17px] font-semibold text-ink">{v.again ? "Voltou para o motoboy aceitar de novo" : `Falta ${name} responder`}</h2>
            <p className="text-[13.5px] leading-snug text-fg-2">{v.again && `Um dado do cadastro de ${name} foi corrigido. `}Ele tem até {momentText(deal.expiresAt, now.toISOString(), tz)}. A gente avisa você.</p>
          </section>
          <section className="rounded-[24px] bg-card p-4 shadow-float"><DealFacts view={deal} /></section>
          {contract && <ContractLink id={deal.id} text={v.signed ? "Ver o contrato que você assinou" : "Ver o contrato"} />}
          {deal.canWithdraw && <WithdrawDeal dealId={deal.id} />}
        </>
      )}

      {ended && (
        <Empty icon={<CalendarX2 />} title={ended.title} text={ended.text}>
          <Link href="/painel/motoboys/nova" className={pillInk}>Chamar motoboy</Link>
        </Empty>
      )}

      {days.length > 0 && (closed || ended) && (
        <section aria-label="Dias combinados" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {days.map((d) => (
            <DayCard
              key={d.id}
              single
              terms={deal.terms as DealTerms}
              d={dayCard(d, { dealId: deal.id, profileId: courier?.id ?? null, name, photo: courier?.photo ?? null, phone: courier?.phone ?? null }, now, tz)}
              pix={v.pix && { ...v.pix, changedAt: v.pix.changedAt && dateText(v.pix.changedAt, tz) }}
            />
          ))}
        </section>
      )}

      {v.review.open && <ReviewBox dealId={deal.id} name={name} />}
      {(v.review.mine || v.review.theirs) && <Answers mine={v.review.mine} theirs={v.review.theirs} name={name} />}

      {closed && (
        <>
          {deal.undoUntil && <UndoDeal dealId={deal.id} until={deal.undoUntil} now={now.toISOString()} />}
          <details className="group rounded-[24px] bg-card shadow-float">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              <span className="flex-1">O que vocês combinaram</span>
              <ChevronDown className="size-5 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="grid gap-3 px-4 pb-4">
              <DealFacts view={deal} />
              {courier?.plate && <p className="border-t border-line pt-3 text-[13.5px] text-fg-2">Moto dele: {[courier.bikeModel, courier.plate].filter(Boolean).join(", placa ")}</p>}
              {v.seenMissing.length > 0 && <p className="text-[13px] leading-snug text-fg-2">Você viu que faltava ou que ele não informou: {v.seenMissing.map((k) => ITEM_LABEL[k].toLowerCase()).join(", ")}.</p>}
            </div>
          </details>
        </>
      )}
      {contract && deal.state !== "ANSWER" && deal.state !== "WAITING" && <ContractLink id={deal.id} text="Contrato" />}
      {closed && v.notice && (
        <details className="group rounded-[20px] bg-amber-soft px-4 text-amber-deep">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-[13.5px] font-semibold [&::-webkit-details-marker]:hidden">
            <Scale className="size-4 shrink-0" aria-hidden /> <span className="flex-1">Vocês trabalham juntos com frequência</span> <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="pb-3.5 text-[13px] leading-snug">{v.notice}</p>
        </details>
      )}
      {closed && courier && <RiderActions name={name} profileId={courier.id} muted={null} />}
    </div>
  );
}

function ContractLink({ id, text }: { id: string; text: string }) {
  return (
    <Link href={`/painel/motoboys/combinado/${id}/contrato`} className="flex min-h-14 items-center gap-3 rounded-[24px] bg-card px-4 text-[15px] font-semibold text-ink shadow-float transition-colors hover:bg-hover">
      <FileText className="size-[18px] text-fg-3" aria-hidden /> <span className="flex-1">{text}</span> <ChevronRight className="size-4 text-fg-3" aria-hidden />
    </Link>
  );
}

type Answer = { asAgreed: boolean; goodWork: boolean; again: boolean };
/** As respostas do motoboy usam outras perguntas: aqui vai a que importa para as duas partes */
function Answers({ mine, theirs, name }: { mine: Answer | null; theirs: Answer | null; name: string }) {
  return (
    <section className="grid gap-1 rounded-[24px] bg-card p-4 text-[14px] leading-snug text-fg-2 shadow-float">
      {mine && <p>Você {mine.again ? <b className="font-semibold text-ink">chamaria {name} de novo</b> : `não chamaria ${name} de novo`}.</p>}
      <p>{theirs ? (theirs.again ? <b className="font-semibold text-ink">{name} trabalharia com você de novo.</b> : `${name} não trabalharia com você de novo.`) : `A resposta de ${name} aparece quando ele responder, ou depois de 7 dias.`}</p>
    </section>
  );
}
