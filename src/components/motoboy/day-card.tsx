"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, MapPin } from "lucide-react";
import {
  agreeBikeAction, agreeSettlementAction, arriveAction, askReplaceAction, endDayAction, goingAction, noShowAction, receivedAction, unpaidAction,
} from "@/app/(site)/motoboys/actions";
import { WhatsAppIcon } from "@/components/site/icons";
import type { DayView } from "@/lib/courier/deal-view";
import { reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import type { StoreZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { BikeSheet, CancelSheet, SettleSheet } from "./day-sheets";
import { ActSheet, MainButton } from "./sheets";
import { accountText, dayIsNear, keepMoney, momentText, openOrdersText, stageTag, trailOf, untilHour } from "./text";
import { card, inkButton, Note, softButton, Tag, textButton, upper } from "./ui";
import { useAct } from "./use-act";

export type DayPlace = { storeName: string; slug: string | null; phone: string | null; mapHref: string | null; /** a loja saiu do Vitraa: ninguém responde do outro lado */ gone?: boolean; /** no app: horário e endereço embaixo do título, enquanto o trabalho não começou */ where?: string };

/**
 * Um dia de trabalho, do "Você vai?" até o "Recebi", sempre com um botão principal: o do passo de agora.
 * `terms` nulo: cartão da primeira tela, que manda para o combinado na hora da conta. `now` vem do servidor.
 */
export function DayCard({ day: d, place, terms, tz, now, dealHref, ordersHref, heading: Title = "h3" }: { day: DayView; place: DayPlace; terms: DealTerms | null; tz: StoreZone; now: string; dealHref?: string; /** onde ficam as entregas dele; sem isto, a tela da loja (/equipe) */ ordersHref?: string; /** h2 quando o cartão está direto na tela, sem o título de um grupo por cima */ heading?: "h2" | "h3" }) {
  const { busy, act } = useAct();
  const [sheet, setSheet] = useState<"cancel" | "settle" | "end" | "replace" | "unpaid" | "got" | "bike-OUT" | "bike-BACK" | null>(null);
  // a janela com campos nasce de novo a cada abertura, e só nela: a lista que se atualiza sozinha não apaga o que foi digitado
  const [turn, setTurn] = useState(0);
  const show = (which: typeof sheet) => {
    setTurn((n) => n + 1);
    setSheet(which);
  };
  const close = () => setSheet(null);
  const again = () => (close(), act(async () => ({ ok: true })));
  const { storeName } = place;
  const tag = stageTag(d);
  const s = d.settle;
  const when = upper(momentText(d.start, now, tz));
  const trail = trailOf(d, storeName, now, tz);
  const main = (label: string, fn: () => void) => (
    <button type="button" disabled={busy} onClick={fn} className={`${inkButton} w-full`}>
      {label}
    </button>
  );
  const two = (a: ReactNode, b: ReactNode) => <div className="grid grid-cols-2 gap-2 [&>*]:px-2">{[a, b]}</div>;
  const soft = (label: string, fn: () => void, key?: string) => (
    <button key={key} type="button" disabled={busy} onClick={fn} className={softButton}>
      {label}
    </button>
  );
  const ink = (label: string, fn: () => void) => (
    <button key="ink" type="button" disabled={busy} onClick={fn} className={inkButton}>
      {label}
    </button>
  );
  const toDeal = (label: string) => (
    <Link href={dealHref ?? "#"} className={`${inkButton} w-full`}>
      {label}
    </Link>
  );

  const soon = dayIsNear(d, now);
  const dueDay = d.pay && momentText(d.pay.dueAt, now, tz).replace(/ (às|à) .*/, "");
  /** falta receber: o acerto fechado, ou o que o contrato manda pagar por desmarcar em cima da hora */
  const payStep = () => {
    const cents = d.pay ? reais(d.pay.cents) : "";
    const ask = () => setSheet("got");
    const got = main("Recebi", ask);
    if (d.unpaid)
      return {
        title: `Você avisou que não recebeu ${cents}`,
        text: place.gone
          ? "Esta loja saiu do Vitraa. Guarde o contrato e as mensagens. Você pode procurar o Juizado ou a Justiça do Trabalho."
          : d.unpaid.reply === "PAID"
            ? "A loja diz que já pagou. Confira no banco."
            : d.unpaid.reply === "DISAGREE"
              ? "A loja não concorda. Conversem e guardem as mensagens. Cada um pode procurar a Justiça."
              : "A loja tem 3 dias para responder. Sem resposta, ela não abre vaga nem convite.",
        body: d.can.received ? got : null,
      };
    const both = d.can.unpaid ? two(ink("Recebi", ask), soft("Ainda não recebi", () => setSheet("unpaid"), "un")) : d.can.received ? got : null;
    if (d.pay?.paidAt) return { title: `${storeName} marcou que pagou ${cents}`, text: "Confira no banco antes de tocar em Recebi.", body: both };
    const until = d.pay && (d.pay.dueAt < now ? `O prazo era ${dueDay}.` : d.pay.late ? `Pelo contrato, a loja paga até ${dueDay}.` : `A loja paga até ${dueDay}.`);
    return { title: `Falta receber ${cents}`, text: d.pay?.late ? `${storeName} desmarcou em cima da hora. ${until}` : until, body: both };
  };
  /** o que está acontecendo e o botão do passo de agora */
  const step = (() => {
    switch (d.stage) {
      case "BOOKED":
        // ainda não disse se vai, e já dá para avisar que chegou
        if (d.can.arrive && d.can.going)
          return {
            title: `${when}: ${storeName}. Você vai?`,
            text: "Na porta, toque em Cheguei.",
            body: (
              <div className="grid gap-2">
                {two(ink("Vou", () => act(() => goingAction(d.id, true))), soft("Cheguei", () => act(() => arriveAction(d.id)), "in"))}
                {soft("Não vou conseguir", () => setSheet("cancel"))}
              </div>
            ),
          };
        if (d.can.arrive)
          return {
            title: `${when}: ${storeName}`,
            text: "Toque quando estiver na porta.",
            body: two(ink("Cheguei", () => act(() => arriveAction(d.id))), soft("Desmarcar", () => setSheet("cancel"), "no")),
          };
        if (d.can.going && soon)
          return { title: `${when}: ${storeName}. Você vai?`, text: null, body: two(ink("Vou", () => act(() => goingAction(d.id, true))), soft("Não vou conseguir", () => setSheet("cancel"), "no")) };
        return { title: `${when}: ${storeName}`, text: soon ? "O botão Cheguei aparece 2 horas antes." : "Na véspera a gente pergunta se você vai.", body: null };
      case "ARRIVED":
        return { title: "Chegada avisada", text: "A loja vai conferir se é você. Depois disso aparecem as entregas.", body: null };
      case "WORKING":
        return {
          // a etiqueta já diz "Trabalhando", e no combinado o nome da loja está no alto
          title: dealHref ? storeName : untilHour(d.end, tz),
          text: dealHref ? `${untilHour(d.end, tz)}.` : null,
          body: (
            <div className="grid gap-2">
              {place.slug && (
                <Link href={ordersHref ?? `/equipe/${place.slug}`} className={`${inkButton} w-full`}>
                  Ver minhas entregas
                </Link>
              )}
              {soft("Encerrar o dia", () => setSheet("end"))}
            </div>
          ),
        };
      case "SETTLE": {
        if (!s?.version) return { title: "Falta o acerto do dia", text: "Você ou a loja começa. O outro confere.", body: terms ? main("Fazer o acerto", () => show("settle")) : toDeal("Fazer o acerto") };
        const total = s.totalCents === null ? "" : reais(s.totalCents);
        if (s.grew)
          return {
            title: "Entrou mais uma entrega no acerto",
            text: `${s.by === "COURIER" ? "Você mandou" : `${storeName} mandou`} ${total}, e o app já conta ${s.appCount} ${s.appCount === 1 ? "entrega" : "entregas"}. Toque em Corrigir.`,
            body: terms ? main("Corrigir", () => show("settle")) : toDeal("Ver o acerto"),
          };
        if (!d.can.agree)
          return {
            title: `Você mandou o acerto: ${total}`,
            text: s.silent ? "Sem resposta da loja há 2 dias. Fale com ela pelo WhatsApp." : `Falta ${storeName} conferir.`,
            body: terms ? soft("Corrigir", () => show("settle")) : null,
          };
        return {
          title: `${storeName} mandou o acerto: ${total}`,
          text: s.silent ? "Sem resposta sua há 2 dias." : null,
          body: terms ? two(ink("Confere", () => act(() => agreeSettlementAction(d.id, s.version))), soft("Corrigir", () => show("settle"), "fix")) : toDeal("Ver o acerto"),
        };
      }
      case "PAY":
        return payStep();
      case "NO_SHOW":
        return {
          title: `${storeName} marcou que você não apareceu`,
          text: d.noShow?.reply ? `Você respondeu: ${d.noShow.reply === "CAME" ? "fui sim" : "tive um problema"}.` : d.noShow && d.can.answerNoShow ? `${upper(momentText(d.start, now, tz))}. Responda até ${momentText(d.noShow.answerUntil, now, tz)}.` : "O prazo para responder passou.",
          body: d.can.answerNoShow ? two(ink("Fui sim", () => act(() => noShowAction(d.id, "CAME"))), soft("Tive um problema", () => act(() => noShowAction(d.id, "PROBLEM")), "pr")) : null,
        };
      case "MISSED":
        return { title: upper(d.when), text: d.arrivedAt ? "A loja ainda não disse se você trabalhou. Fale com ela." : "Ninguém registrou a chegada neste dia. Se você trabalhou, fale com a loja: ela pode anotar.", body: null };
      case "DONE":
        return { title: upper(d.when), text: d.pay && d.pay.cents > 0 ? `Você recebeu ${reais(d.pay.cents)}.` : "Dia concluído.", body: null };
      case "CANCELLED":
        return d.pay && !d.pay.receivedAt ? payStep() : { title: upper(d.when), text: trail.at(-1)?.text ?? null, body: null };
    }
  })();

  const sum = terms && s?.version && s.deliveries !== null && s.totalCents !== null && (d.stage === "SETTLE" || d.stage === "PAY" || d.stage === "DONE") ? accountText(terms, { app: s.appCount, deliveries: s.deliveries, far: s.far ?? 0, extraCents: s.extraCents ?? 0 }) : null;
  const whats = whatsappLink(place.phone, `Olá! É sobre o trabalho de motoboy de ${momentText(d.start, now, tz).replace(/ (às|à) .*/, "")}.`);
  const near = d.stage === "BOOKED" || d.stage === "ARRIVED" || d.stage === "WORKING" || d.stage === "SETTLE" || d.stage === "PAY" || (d.stage === "CANCELLED" && d.pay !== null && !d.pay.receivedAt);
  // com "Não vou conseguir" ou "Desmarcar" já no par de botões, não repete embaixo
  const quit = d.can.cancel && d.stage !== "WORKING" && !(d.stage === "BOOKED" && (d.can.arrive || (d.can.going && soon)));
  const bikeRows = (["OUT", "BACK"] as const).filter((m) => d.bike && (m === "OUT" || d.bike.out));

  return (
    <article className={cn(card, "grid grid-cols-[minmax(0,1fr)] gap-3")}>
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-2">
          <Tag tone={tag.tone}>{tag.label}</Tag>
          {dealHref && (
            <Link href={dealHref} className="hit relative -my-1 inline-flex min-h-8 items-center text-[13px] font-semibold text-fg-2 hover:text-ink">
              Ver o combinado
            </Link>
          )}
        </div>
        <Title className="mt-1 text-balance text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere] sm:text-[20px]">{step.title}</Title>
        {step.text && <p className="text-[13px] leading-snug text-fg-2 sm:text-[14px]">{step.text}</p>}
        {place.where && (d.stage === "BOOKED" || d.stage === "ARRIVED") && <p className="text-[13px] leading-snug text-fg [overflow-wrap:anywhere] sm:text-[14px]">{place.where}</p>}
      </div>

      {sum && (
        <div className="rounded-[16px] bg-sunken/70 px-3 py-2.5 text-[13px] leading-snug text-fg">
          <p>{sum.count}</p>
          {sum.sum && (
            <p className="mt-0.5">
              {keepMoney(sum.sum)} = <b className="font-bold text-ink">{reais(sum.total)}</b>
            </p>
          )}
          {s?.extraNote && <p className="mt-0.5 text-fg-2">Extras: {s.extraNote}</p>}
          {s?.inssCents ? (
            <p className="mt-0.5">
              Desconto do INSS: {reais(s.inssCents)}. Você recebe <b className="font-bold text-ink">{reais(s.netCents ?? 0)}</b>.
            </p>
          ) : null}
        </div>
      )}

      {bikeRows.map((m) => {
        const note = m === "OUT" ? d.bike!.out : d.bike!.back;
        const label = m === "OUT" ? "Moto na saída" : "Moto na volta";
        if (!note)
          return d.can.bike ? (
            <div key={m} className="flex items-center justify-between gap-3 rounded-[16px] bg-sunken/70 px-3 py-1.5 text-[13px]">
              <span className="font-semibold text-ink">{label}</span>
              <button type="button" onClick={() => show(`bike-${m}`)} className={textButton}>
                Anotar
              </button>
            </div>
          ) : null;
        return (
          <div key={m} className="flex items-center justify-between gap-3 rounded-[16px] bg-sunken/70 px-3 py-2 text-[13px] leading-snug text-fg">
            <p className="min-w-0 [overflow-wrap:anywhere]">
              <b className="block font-semibold text-ink">{label}</b>
              {note.km.toLocaleString("pt-BR")} km. Gasolina: {note.fuel.toLowerCase()}. {note.damage || "Sem danos."}
              <span className="block text-fg-2">{note.okAt ? "Conferido pelos dois" : note.by === "COURIER" ? "Falta a loja conferir" : "Anotado pela loja"}</span>
            </p>
            {!note.okAt && d.can.bike && (
              <span className="grid shrink-0 justify-items-center">
                {note.by !== "COURIER" && (
                  <button type="button" disabled={busy} onClick={() => act(() => agreeBikeAction(d.id, m, note.at))} className={`${softButton} min-h-10! bg-card! text-[13px]!`}>
                    Confere
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => show(`bike-${m}`)} className={textButton}>
                  Corrigir
                </button>
              </span>
            )}
          </div>
        );
      })}

      {step.body}

      {near && (whats || place.mapHref) && (
        <div className="-mb-2 -mt-1 flex flex-wrap items-center gap-x-4">
          {whats && (
            <a href={whats} target="_blank" rel="noopener noreferrer" className={cn(textButton, "no-underline")}>
              <WhatsAppIcon className="size-4 text-[#25D366]" /> Falar com a loja
            </a>
          )}
          {place.mapHref && (d.stage === "BOOKED" || d.stage === "ARRIVED") && (
            <a href={place.mapHref} target="_blank" rel="noopener noreferrer" className={cn(textButton, "no-underline")}>
              <MapPin className="size-4" /> Como chegar
            </a>
          )}
        </div>
      )}

      {terms && (quit || d.stage === "WORKING" || d.can.askReplace || d.replaceAsked) && (
        <div className="grid gap-1 border-t border-line pt-2">
          {d.replaceAsked && <Note tone="plain">Você pediu para mandar outro no seu lugar. Combine com a loja quem vai: ela chama a pessoa pela rede.</Note>}
          <div className="flex flex-wrap gap-x-4">
            {d.can.askReplace && (
              <button type="button" onClick={() => setSheet("replace")} className={textButton}>
                Quero mandar outro no meu lugar
              </button>
            )}
            {quit && (
              <button type="button" onClick={() => setSheet("cancel")} className={textButton}>
                Desmarcar
              </button>
            )}
            {d.can.cancel && d.stage === "WORKING" && (
              <button type="button" onClick={() => setSheet("cancel")} className={textButton}>
                Preciso parar agora
              </button>
            )}
          </div>
        </div>
      )}

      {terms && trail.length > 0 && (
        <details className="group border-t border-line pt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-fg-2 [&::-webkit-details-marker]:hidden">
            O que já aconteceu
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ol className="grid gap-2 pb-1">
            {trail.map((r) => (
              <li key={`${r.at}${r.text}`} className="flex items-baseline justify-between gap-3 text-[13px] leading-snug">
                <span className="min-w-0 text-fg [overflow-wrap:anywhere]">{r.text}</span>
                <span className="shrink-0 text-[12px] tabular-nums text-fg-2">{r.at}</span>
              </li>
            ))}
          </ol>
        </details>
      )}

      <CancelSheet open={sheet === "cancel"} onClose={close} day={d} onDone={again} />
      {terms && (
        <SettleSheet key={`conta-${turn}`} open={sheet === "settle"} onClose={close} day={d} terms={terms} onDone={again} />
      )}
      {(["OUT", "BACK"] as const).map((m) => (
        <BikeSheet key={`${m}-${turn}`} open={sheet === `bike-${m}`} onClose={close} day={d} moment={m} onDone={again} />
      ))}
      <ActSheet
        open={sheet === "end"}
        onClose={close}
        busy={busy}
        title="Encerrar o dia?"
        foot={
          <MainButton busy={busy} onClick={() => act(() => endDayAction(d.id), close)}>
            Encerrar o dia
          </MainButton>
        }
      >
        <p className="text-[14px] leading-snug text-fg">As entregas novas param de chegar. Depois vocês fazem o acerto.</p>
        {d.openOrders > 0 && <Note>{openOrdersText(d.openOrders)}</Note>}
      </ActSheet>
      <ActSheet
        open={sheet === "got"}
        onClose={close}
        busy={busy}
        title={d.pay ? `Você recebeu ${reais(d.pay.cents)}?` : "Você recebeu?"}
        foot={
          <MainButton busy={busy} onClick={() => act(() => receivedAction(d.id), close)}>
            Sim, recebi
          </MainButton>
        }
      >
        <p className="text-[14px] leading-snug text-fg">Confira no banco antes. Depois disso, o dia fica pago e não volta atrás.</p>
      </ActSheet>
      <ActSheet
        open={sheet === "replace"}
        onClose={close}
        busy={busy}
        title="Mandar outro no seu lugar"
        foot={
          <MainButton busy={busy} onClick={() => act(() => askReplaceAction(d.id), close)}>
            Avisar a loja
          </MainButton>
        }
      >
        <ol className="grid list-decimal gap-2 pl-5 text-[14px] leading-snug text-fg">
          <li>Escolha alguém que já esteja na rede e combine com ele.</li>
          <li>Diga para a loja quem é. Ela chama essa pessoa com o mesmo combinado.</li>
          <li>Quando ele aceitar, o seu dia sai sem registro de falta.</li>
        </ol>
        <Note tone="plain">Enquanto isso, o dia continua com você.</Note>
      </ActSheet>
      <ActSheet
        open={sheet === "unpaid"}
        onClose={close}
        busy={busy}
        title="Ainda não recebeu?"
        foot={
          <MainButton busy={busy} onClick={() => act(() => unpaidAction(d.id), close)}>
            Avisar que não recebi
          </MainButton>
        }
      >
        <p className="text-[14px] leading-snug text-fg">Confira o banco antes. {place.gone ? "Esta loja saiu do Vitraa: guarde o contrato e as mensagens." : "A loja tem 3 dias para responder. Sem resposta, ela não abre vaga nem convite até resolver."}</p>
        <p className="text-[12.5px] leading-snug text-fg-2">O Vitraa não decide quem tem razão sobre dinheiro. Você também pode procurar o Juizado ou a Justiça do Trabalho.</p>
      </ActSheet>
    </article>
  );
}
