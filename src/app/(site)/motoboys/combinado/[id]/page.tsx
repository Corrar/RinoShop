import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, FileText } from "lucide-react";
import { DayCard, type DayPlace } from "@/components/motoboy/day-card";
import { AnswerDeal, DealMore, ReviewDeal, UndoDeal, WithdrawDeal } from "@/components/motoboy/deal-actions";
import { Learn } from "@/components/motoboy/learn";
import { Live } from "@/components/motoboy/live";
import { DEAL_TAG, dealOver, exampleToHim, keepMoney, momentText, notHim } from "@/components/motoboy/text";
import { card, GroupLabel, inkButton, JobFacts, Note, page, PageHead, ShopFacts, Tag, upper } from "@/components/motoboy/ui";
import { ownCases } from "@/lib/courier/cases";
import { requireDealParty } from "@/lib/courier/gate";
import { courierContract, courierDealView } from "@/lib/courier/queries-courier";
import { db } from "@/lib/db";
import { mapsLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Combinado", robots: { index: false, follow: false } };

/** Um combinado do motoboy: o passo de agora, o que foi combinado, a loja e a avaliação. Abre com a rede desligada */
export default async function CourierDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, side, deal: party } = await requireDealParty(id, `/motoboys/combinado/${encodeURIComponent(id)}`);
  if (side !== "COURIER" || !party.profileId) notFound();
  const at = new Date();
  const v = await courierDealView(id, party.profileId, at);
  if (!v) notFound();
  const { deal, days, store, review } = v;
  const now = at.toISOString();
  const { tz } = deal.terms;
  // na proposta a moto já está escolhida
  const terms = { ...deal.terms, bike: deal.terms.bike === "STORE" ? ("STORE" as const) : ("COURIER" as const) };
  const [contract, muted, defend] = await Promise.all([
    deal.state === "ANSWER" ? courierContract(id, party.profileId) : null,
    store && party.storeId ? db.courierMute.count({ where: { storeId: party.storeId, profileId: party.profileId, by: "COURIER" } }) : null,
    // o Perfil só pergunta o lado dele quando há caso para responder; sem isso, fica o "Tive um problema" do pé
    notHim(days) && ownCases({ userId: user.id, side: "COURIER" }).then((all) => all.some((c) => c.canDefend)),
  ]);
  const closed = deal.state === "CLOSED" || deal.state === "DONE";
  const place: DayPlace = { storeName: deal.storeName, slug: store?.slug ?? null, phone: store?.phone ?? null, mapHref: closed && store ? mapsLink(store.address, store.city, store.uf) : null, gone: !store };
  const over = dealOver(deal, days);
  // desmarcado antes de fechar não tem dia nem contrato para mostrar; com algo a receber, o dia continua aqui
  const shown = closed ? days : days.filter((d) => d.pay && !d.pay.receivedAt);
  // com o dia na tela, a etiqueta é a dele: duas ao mesmo tempo confundem
  const tag = shown.length ? null : DEAL_TAG[deal.state];
  const started = days.find((d) => d.arrivedAt || d.doorOkAt);

  return (
    <div className={page}>
      <Live />
      <PageHead
        back={{ href: "/motoboys/meu?aba=combinados", label: "Combinados" }}
        title={deal.storeName}
        sub={upper(deal.summary.when)}
        aside={tag && <Tag tone={tag.tone} className="mt-1">{tag.label}</Tag>}
      />

      {deal.state === "ANSWER" && contract && (
        <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3.5`}>
          <div>
            <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">
              {v.again ? "Seus dados foram corrigidos. Confira e aceite de novo." : deal.kind === "INVITE" ? `${deal.storeName} quer você ${terms.days.length > 1 ? "nestes dias" : "neste dia"}` : "Leia de novo e responda"}
            </h2>
            <p className="mt-1 text-[14px] font-semibold text-ink">{keepMoney(deal.summary.pay)}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{exampleToHim(deal.example)}</p>
          </div>
          <AnswerDeal key={deal.version} deal={deal} contract={contract} askSafety={v.askSafety} until={momentText(deal.expiresAt, now, tz)} />
        </section>
      )}
      {deal.state === "ANSWER" && !contract && <Note>Não deu para abrir o contrato deste convite agora. Tente de novo mais tarde.</Note>}

      {deal.state === "WAITING" && (
        <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
          <div>
            <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">Falta a loja confirmar</h2>
            <p className="mt-1 text-[13px] leading-snug text-fg-2">
              {deal.countered ? `Você propôs ${deal.summary.pay}. ` : ""}Se ela não responder até {momentText(deal.expiresAt, now, tz)}, a proposta vence sozinha.
            </p>
          </div>
          {deal.canWithdraw && <WithdrawDeal dealId={deal.id} />}
        </section>
      )}

      {over && <Note tone="plain">{over}</Note>}
      {defend && (
        <Link href="/motoboys/meu?aba=perfil" className={inkButton}>
          Contar o meu lado
        </Link>
      )}
      {deal.undoUntil && <UndoDeal dealId={deal.id} until={momentText(deal.undoUntil, now, tz).replace(/^\S+ (às|à) /, "")} />}

      {shown.map((d) => (
        <DayCard key={d.id} day={d} place={place} terms={terms} tz={tz} now={now} />
      ))}

      <ReviewDeal dealId={deal.id} review={review} storeName={deal.storeName} until={review.until && momentText(review.until, now, tz).replace(/ (às|à) .*/, "")} />
      {v.notice && (
        <Note>
          {v.notice}
        </Note>
      )}

      <GroupLabel>{closed || deal.state === "CANCELLED" ? "O combinado" : "A proposta"}</GroupLabel>
      <section className={card}>
        <JobFacts view={deal} />
        {closed && (
          <Link href={`/motoboys/combinado/${deal.id}/contrato`} className="-mx-3.5 -mb-3.5 mt-3.5 flex min-h-[52px] items-center gap-3 border-t border-line px-3.5 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60 sm:-mx-5 sm:-mb-5 sm:mt-5 sm:px-5">
            <FileText className="size-[18px] text-fg-2" aria-hidden />
            <span className="flex-1">Contrato nº {deal.number}</span>
            <ChevronRight className="size-[18px] text-fg-3" aria-hidden />
          </Link>
        )}
      </section>

      {store && (
        <>
          <div className="flex items-center justify-between gap-3 pr-1">
            <GroupLabel>A loja</GroupLabel>
            <Learn title="De onde vêm estes números" className="hit relative text-[13px] font-semibold text-fg-2 underline decoration-line-2 underline-offset-[5px] hover:text-ink">
              <p>São só contagens do que aconteceu com os motoboys da rede: dias trabalhados, pagamentos que eles confirmaram e respostas depois do trabalho.</p>
              <p>Não é nota nem recomendação do Vitraa. Quem contrata e paga é a loja.</p>
            </Learn>
          </div>
          <section className={card}>
            <ShopFacts store={store} />
          </section>
        </>
      )}

      <DealMore dealId={deal.id} dayId={started?.id} storeName={deal.storeName} muted={muted === null ? null : muted > 0} />
    </div>
  );
}
