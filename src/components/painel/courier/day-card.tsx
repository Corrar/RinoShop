"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Copy, Loader2, MessageCircle } from "lucide-react";
import * as act from "@/app/painel/motoboys/actions";
import type { DayView } from "@/lib/courier/deal-view";
import { reais } from "@/lib/courier/rules";
import type { DealTerms } from "@/lib/courier/types";
import { cn, whatsappLink } from "@/lib/utils";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { useAct } from "./act";
import { BikeSheet, CancelSheet, EndSheet, ReplaceSheet, SettleSheet } from "./day-sheets";
import { ReportSheet } from "./rider-actions";
import { pillInk, pillLine, RiderPhoto, textButton } from "./ui";

/** Um dia, do jeito que as duas telas mostram: a aba Hoje (`compact`) e o combinado inteiro */
export type DayCardData = DayView & {
  dealId: string; profileId: string | null; name: string; photo: string | null; phone: string | null;
  /** falta 1 hora ou menos e ele não respondeu */
  soon: boolean;
  /** desmarcado e ainda dá tempo: chamar outro com a mesma data e horário */
  refill: string | null;
  /** hora do servidor quando a tela foi montada */
  now: string;
  /** datas prontas no relógio da loja */
  dates: { due: string | null; noShowUntil: string | null };
};

type Status = { text: string; tone: BadgeTone; hint: string | null };

const GONE = "O motoboy excluiu a conta. Se ainda falta pagar, guarde o comprovante.";

/** O que está acontecendo, em poucas palavras, e a frase de baixo quando ela ajuda */
export function dayStatus(d: DayCardData): Status {
  const { name } = d;
  const say = (text: string, tone: BadgeTone, hint: string | null = null): Status => ({ text, tone, hint });
  if (d.unpaid && !d.pay?.receivedAt) {
    if (!d.unpaid.reply) return say("Não recebeu", "danger", `${name} diz que ainda não recebeu. Você tem 3 dias para responder.`);
    if (d.courierGone) return say("Não recebeu", "amber", GONE);
    return say("Não recebeu", "amber", d.unpaid.reply === "PAID" ? `Você respondeu que já pagou. Falta ${name} confirmar.` : "Você respondeu que não concorda. Se precisar, fale com ele ou com a gente.");
  }
  switch (d.stage) {
    case "BOOKED":
      if (d.replaceAsked) return say("Quer trocar", "amber", `${name} pediu para mandar outra pessoa no lugar. Trocar agora não tem custo.`);
      if (d.goingAt) return say("Vai", "mint");
      return say("Ainda não confirmou", d.soon ? "amber" : "neutral", d.soon ? `${name} ainda não confirmou. Quer falar com ele?` : null);
    case "ARRIVED":
      return say("Chegou", "amber", "Confira se é ele antes de passar o primeiro pedido.");
    case "WORKING":
      return say("Trabalhando", "mint", d.bike && !d.bike.out ? "Anote como a moto saiu: quilometragem, gasolina e danos." : `${name} já aparece em Quem leva, nos pedidos.`);
    case "SETTLE": {
      const s = d.settle!;
      if (d.courierGone) return say("Sem acerto", "neutral", GONE);
      if (s.by && s.grew) return say("Corrija o acerto", "amber", `Entrou mais uma entrega depois do acerto. ${appCountText(s.appCount)} Toque em Corrigir.`);
      if (!s.by) return say("Falta o acerto", "amber", s.appCount ? appCountText(s.appCount) : null);
      if (s.by === "COURIER") return say("Confira o acerto", "amber", `${name} mandou o acerto.`);
      return s.silent ? say("Sem resposta", "amber", `${name} não respondeu ao acerto em 48 horas. Fale com ele.`) : say("Acerto enviado", "neutral", `Falta ${name} conferir.`);
    }
    case "PAY":
      if (d.courierGone) return d.pay?.paidAt ? say("Você já pagou", "neutral", "O motoboy excluiu a conta. Guarde o comprovante.") : say("Falta pagar", "amber", GONE);
      return d.pay?.paidAt ? say("Você já pagou", "neutral", `Falta ${name} confirmar que recebeu.`) : say("Falta pagar", "amber", d.dates.due && `Combinado: pagar até ${d.dates.due}.`);
    case "DONE":
      return say("Pago", "mint");
    case "MISSED":
      return d.can.worked ? say("Ninguém conferiu", "amber", d.arrivedAt ? `${name} tocou em Cheguei, mas ninguém conferiu na porta. O que houve?` : `Ninguém conferiu ${name} na porta neste dia. O que houve?`) : say("Sem registro", "neutral");
    case "NO_SHOW":
      if (d.noShow?.reply === "CAME") return say("Não apareceu", "amber", `${name} diz que foi. Esta falta não aparece no perfil dele.`);
      if (d.noShow?.reply === "PROBLEM") return say("Não apareceu", "neutral", `${name} avisou que teve um problema. Esta falta não aparece no perfil dele.`);
      return say("Não apareceu", "neutral", d.noShow && d.open && d.dates.noShowUntil ? `${name} pode responder até ${d.dates.noShowUntil}.` : null);
    case "CANCELLED": {
      const owes = d.pay && !d.pay.receivedAt ? `Pelo contrato, a loja paga ${reais(d.pay.cents)}.` : null;
      if (d.cancelled?.kind === "NOT_SAME_PERSON") return say("Não era ele", "danger", "O dia foi encerrado na porta e o Vitraa já foi avisado.");
      if (d.cancelled?.kind === "REPLACED") return say("Trocado", "neutral", "Outra pessoa foi chamada para este dia.");
      const by = d.cancelled?.by === "COURIER" ? `${name} desmarcou.` : d.cancelled?.by === "STORE" ? "A loja desmarcou." : "Desmarcado.";
      return say(d.pay && !d.pay.receivedAt && !d.pay.paidAt ? "Falta pagar" : "Desmarcado", d.pay && !d.pay.paidAt ? "amber" : "neutral", [by, owes].filter(Boolean).join(" "));
    }
  }
}

/** "Pelo app foram 9." */
export const appCountText = (n: number) => (n === 0 ? "Nenhuma entrega pelo app." : n === 1 ? "Pelo app foi 1." : `Pelo app foram ${n}.`);

/** "Pelo app foram 9. Com 3 por fora, são 12." e a conta embaixo */
function SettleMath({ d, terms }: { d: DayCardData; terms: DealTerms }) {
  const s = d.settle!;
  if (s.deliveries === null || s.totalCents === null) return null;
  const outside = s.deliveries - s.appCount;
  const daily = terms.pay === "DELIVERY" ? 0 : (terms.dailyCents ?? 0);
  const far = s.far ?? 0;
  const near = terms.pay === "DAILY" ? 0 : (s.deliveries - far) * (terms.perCents ?? 0);
  const away = terms.pay === "DAILY" ? 0 : far * (terms.farCents ?? terms.perCents ?? 0);
  const extra = s.extraCents ?? 0;
  // o que sobra da conta é o mínimo do dia e a gasolina, já somados no total
  const help = terms.bike === "COURIER" && terms.fuel === "STORE" ? (terms.fuelCents ?? 0) : 0;
  const toMin = s.totalCents - daily - near - away - extra - help;
  const parts: [string, number][] = [
    ["Diária", daily], [`${s.deliveries - far} ${s.deliveries - far === 1 ? "entrega" : "entregas"}`, near], [`${far} fora da cidade`, away],
    ["Até o mínimo do dia", toMin], ["Gasolina", help], [s.extraNote || "Extra", extra],
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] rounded-[18px] bg-sunken/70 p-3.5">
      <p className="text-[13px] leading-snug text-fg-2">
        {appCountText(s.appCount)}{outside > 0 && ` Com ${outside} por fora, são ${s.deliveries}.`}
        {outside < 0 && ` No acerto, ${s.deliveries === 1 ? "é 1" : `são ${s.deliveries}`}.`}
      </p>
      <dl className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1 text-[13.5px]">
        {parts.filter(([, v]) => v > 0).map(([label, v]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="min-w-0 text-fg-2 [overflow-wrap:anywhere]">{label}</dt>
            <dd className="shrink-0 whitespace-nowrap tabular-nums text-ink">{reais(v)}</dd>
          </div>
        ))}
        {!!s.inssCents && (
          <div className="flex justify-between gap-3">
            <dt className="text-fg-2">Desconto do INSS</dt>
            <dd className="shrink-0 whitespace-nowrap tabular-nums text-ink">− {reais(s.inssCents)}</dd>
          </div>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-line pt-2">
          <dt className="font-semibold text-ink">{s.inssCents ? "Ele recebe" : "Total"}</dt>
          <dd className="text-[19px] font-bold tabular-nums tracking-[-0.02em] text-ink">{reais(s.netCents ?? s.totalCents)}</dd>
        </div>
      </dl>
    </div>
  );
}

type Window = "settle" | "end" | "cancel" | "replace" | "bikeOut" | "bikeBack" | "report" | null;

export function DayCard({ d, terms, compact, pix, single }: { d: DayCardData; terms: DealTerms; compact?: boolean; pix?: Pix | null; /** combinado de um dia só: o nome já está no topo da tela */ single?: boolean }) {
  const router = useRouter();
  const { run, busy, pending } = useAct();
  const [open, setOpen] = useState<Window>(null);
  const st = dayStatus(d);
  const { can, name } = d;
  const deal = `/painel/motoboys/combinado/${d.dealId}`;
  const close = () => setOpen(null);
  const button = (key: string, label: ReactNode, action: () => Promise<{ ok: boolean; message?: string }>, kind: "ink" | "line" = "line") => (
    <button key={key} type="button" disabled={pending} onClick={() => run(key, action)} className={cn(kind === "ink" ? pillInk : pillLine, "min-w-0 flex-1")}>
      {busy === key && <Loader2 className="size-4 animate-spin" />}
      {label}
    </button>
  );
  const wa = whatsappLink(d.phone, `Oi, ${name}! Tudo certo para o combinado de ${d.when}?`);
  const talk = wa && (
    <a key="wa" href={wa} target="_blank" rel="noopener noreferrer" className={cn(d.stage === "BOOKED" && d.soon ? pillInk : pillLine, "min-w-0 flex-1")}>
      <MessageCircle className="size-4" /> Falar com {name}
    </a>
  );

  /* um botão principal por situação; o resto fica embaixo, menor */
  const main: ReactNode[] = [];
  if (can.answerUnpaid) main.push(button("paid", "Já paguei", () => act.answerUnpaidAction(d.id, "PAID"), "ink"), button("disagree", "Não concordo", () => act.answerUnpaidAction(d.id, "DISAGREE")));
  else if (d.stage === "BOOKED" && d.replaceAsked) main.push(<button key="replace" type="button" onClick={() => setOpen("replace")} className={cn(pillInk, "flex-1")}>Trocar o motoboy</button>);
  else if (can.door && (d.stage !== "BOOKED" || !d.soon || d.goingAt)) main.push(<Link key="door" href={`/painel/motoboys/porta/${d.id}`} className={cn(pillInk, "flex-1")}>Conferir na porta</Link>);
  else if (d.stage === "BOOKED" && d.soon && !d.goingAt) {
    main.push(talk);
    if (can.door) main.push(<Link key="door" href={`/painel/motoboys/porta/${d.id}`} className={cn(pillLine, "flex-1")}>Conferir na porta</Link>);
  } else if (d.stage === "WORKING" && d.bike && !d.bike.out) main.push(<button key="bike" type="button" onClick={() => setOpen("bikeOut")} className={cn(pillInk, "flex-1")}>Anotar a saída da moto</button>);
  else if (can.agree) main.push(button("agree", "Confere", () => act.agreeAction(d.id, d.settle!.version), "ink"), <button key="fix" type="button" onClick={() => setOpen("settle")} className={cn(pillLine, "flex-1")}>Corrigir</button>);
  else if (can.settle && d.settle?.by && d.settle.grew) main.push(<button key="fix" type="button" onClick={() => setOpen("settle")} className={cn(pillInk, "flex-1")}>Corrigir</button>);
  else if (can.settle && !d.settle?.by) main.push(<button key="settle" type="button" onClick={() => setOpen("settle")} className={cn(pillInk, "flex-1")}>Fazer o acerto</button>);
  else if (can.paid && compact) main.push(<Link key="pay" href={deal} className={cn(pillInk, "flex-1")}>Pagar {reais(d.pay!.cents)}</Link>);
  else if (can.worked) main.push(button("worked", "Ele trabalhou", () => act.reopenDayAction(d.id), "ink"));
  if (d.refill && !can.paid) main.push(<Link key="refill" href={d.refill} className={cn(pillInk, "flex-1")}>Chamar outro motoboy</Link>);
  if (can.worked && can.noShow) main.push(button("noShow", "Não apareceu", () => act.noShowAction(d.id)));

  /* no combinado inteiro aparece tudo o que ainda dá para fazer */
  const more: { key: string; text: string; go: () => void }[] = [];
  if (!compact) {
    if (d.stage === "WORKING" || can.bike) {
      if (d.bike?.out && !d.bike.back) more.push({ key: "bikeBack", text: "Anotar a volta da moto", go: () => setOpen("bikeBack") });
    }
    if (can.settle && d.settle?.by === "STORE" && !d.settle.grew) more.push({ key: "settle", text: "Corrigir o acerto", go: () => setOpen("settle") });
    if (d.stage === "WORKING") more.push({ key: "end", text: "Encerrar o dia", go: () => (d.openOrders > 0 ? setOpen("end") : run("end", () => act.endDayAction(d.id))) });
    if (can.reopen) more.push({ key: "reopen", text: "Voltar o dia", go: () => run("reopen", () => act.reopenDayAction(d.id)) });
    if (d.stage === "BOOKED" && !d.replaceAsked && Date.parse(d.start) > Date.parse(d.now)) more.push({ key: "replace", text: "Trocar o motoboy", go: () => setOpen("replace") });
    if (can.noShow && !can.worked) more.push({ key: "noShow", text: "Não apareceu", go: () => run("noShow", () => act.noShowAction(d.id)) });
    if (can.cancel) more.push({ key: "cancel", text: d.stage === "WORKING" ? "Encerrar e cortar o acesso" : can.worked ? "Não teve serviço" : "Desmarcar", go: () => setOpen("cancel") });
  }

  const head = (
    <div className="flex items-center gap-3">
      {!single && <RiderPhoto name={name} photo={d.photo} size={44} />}
      <div className="min-w-0 flex-1">
        {!single && (
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-[16px] font-semibold leading-tight text-ink">{name}</p>
            <Badge tone={st.tone} className="shrink-0">{st.text}</Badge>
          </div>
        )}
        <p className={cn("text-[13px] leading-snug", single ? "text-[15px] font-semibold text-ink" : "mt-0.5 text-fg-2")}>{d.when.charAt(0).toUpperCase() + d.when.slice(1)}</p>
      </div>
      {single && <Badge tone={st.tone} className="shrink-0 self-start">{st.text}</Badge>}
    </div>
  );
  return (
    <article aria-label={`${name}, ${d.when}`} className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float">
      {compact ? (
        <Link href={deal} className="group -m-2 flex items-center gap-1 rounded-[18px] p-2 transition-colors hover:bg-hover">
          <span className="min-w-0 flex-1">{head}</span>
          <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
        </Link>
      ) : (
        head
      )}
      {st.hint && <p className="text-[13.5px] leading-snug text-fg-2">{st.hint}</p>}
      {d.settle?.by && !d.settle.agreed && <SettleMath d={d} terms={terms} />}
      {!compact && d.settle?.agreed && d.pay && <PaidLine d={d} />}
      {!compact && d.bike && <BikeNotes d={d} busy={busy} pending={pending} onAgree={(m, at) => run(`agree${m}`, () => act.agreeBikeAction(d.id, m, at))} onFix={(m) => setOpen(m === "OUT" ? "bikeOut" : "bikeBack")} />}
      {!compact && can.paid && !can.answerUnpaid && d.pay && <PayBox cents={d.pay.cents} name={pix?.name ?? name} pix={pix ?? null} busy={busy === "paid"} disabled={pending} onPaid={() => run("paid", () => act.paidAction(d.id))} />}
      {!compact && can.answerUnpaid && d.pay && <PixLine cents={d.pay.cents} name={pix?.name ?? name} pix={pix ?? null} />}
      {main.some(Boolean) && <div className="flex flex-wrap gap-2 [&>*]:basis-[132px]">{main}</div>}
      {more.length > 0 && (
        <div className="-mb-1 flex flex-wrap items-center gap-x-5 border-t border-line pt-1">
          {more.map((m) => (
            <button key={m.key} type="button" disabled={pending} onClick={m.go} className={cn(textButton, ["cancel", "noShow"].includes(m.key) && "text-coral-deep!")}>
              {busy === m.key && <Loader2 className="size-3.5 animate-spin" />}
              {m.text}
            </button>
          ))}
        </div>
      )}
      {open === "settle" && <SettleSheet d={d} terms={terms} onClose={close} />}
      {open === "end" && <EndSheet d={d} onClose={close} />}
      {open === "cancel" && <CancelSheet d={d} onClose={close} onReport={() => setOpen("report")} />}
      {open === "replace" && <ReplaceSheet d={d} onClose={close} onDone={(id) => router.push(`/painel/motoboys/combinado/${id}`)} />}
      {(open === "bikeOut" || open === "bikeBack") && <BikeSheet d={d} moment={open === "bikeOut" ? "OUT" : "BACK"} onClose={close} />}
      {open === "report" && d.profileId && <ReportSheet name={name} profileId={d.profileId} dayId={d.id} onClose={close} />}
    </article>
  );
}

function PaidLine({ d }: { d: DayCardData }) {
  const p = d.pay!;
  const s = d.settle!;
  return (
    <p className="text-[13.5px] leading-snug text-fg-2">
      {s.deliveries ? `${s.deliveries} ${s.deliveries === 1 ? "entrega" : "entregas"} · ` : ""}
      {s.inssCents ? `${reais(s.totalCents ?? 0)} menos ${reais(s.inssCents)} de INSS = ` : "Total "}
      <b className="font-semibold text-ink">{reais(p.cents)}</b>
    </p>
  );
}

/** `name`: o nome completo, como no banco. A loja já o viu no contrato */
export type Pix = { key: string; name: string; changedAt: string | null };

function PixLine({ cents, name, pix }: { cents: number; name: string; pix: Pix | null }) {
  if (!pix) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(pix.key).then(() => toast.success(`Pix copiado. Confira se o nome no banco é o de ${name}.`), () => toast.error("Não deu para copiar. Segure o dedo na chave."))}
        className="flex min-h-12 items-center gap-3 rounded-[16px] border-[1.5px] border-line-2 bg-card px-3.5 text-left transition-colors hover:border-ink"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] text-fg-2">Pix de {name} · {reais(cents)}</span>
          <span className="block truncate text-[14px] font-medium text-ink">{pix.key}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-ink"><Copy className="size-4" /> Copiar Pix</span>
      </button>
      <p className="text-[12.5px] leading-snug text-fg-2">
        Confira se o nome no banco é o de {name}.{pix.changedAt && <b className="font-semibold text-amber-deep"> Chave trocada em {pix.changedAt}.</b>}
      </p>
    </div>
  );
}

function PayBox({ cents, name, pix, busy, disabled, onPaid }: { cents: number; name: string; pix: Pix | null; busy: boolean; disabled: boolean; onPaid: () => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PixLine cents={cents} name={name} pix={pix} />
      {!pix && <p className="text-[13px] text-fg-2">{name} não tem chave Pix guardada. Combine com ele como pagar.</p>}
      <button type="button" disabled={disabled} onClick={onPaid} className={cn(pillInk, "w-full")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Já paguei
      </button>
    </div>
  );
}

function BikeNotes({ d, busy, pending, onAgree, onFix }: { d: DayCardData; busy: string | null; pending: boolean; onAgree: (m: "OUT" | "BACK", at: string) => void; onFix: (m: "OUT" | "BACK") => void }) {
  const notes = (["OUT", "BACK"] as const).flatMap((m) => {
    const n = m === "OUT" ? d.bike!.out : d.bike!.back;
    return n ? [{ m, n }] : [];
  });
  if (!notes.length) return null;
  return (
    <ul className="grid gap-2">
      {notes.map(({ m, n }) => (
        <li key={m} className="flex items-center gap-3 rounded-[16px] bg-sunken/70 px-3.5 py-2.5">
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <p className="font-semibold text-ink">{m === "OUT" ? "Saída da moto" : "Volta da moto"}</p>
            <p className="text-fg-2 [overflow-wrap:anywhere]">
              {n.km.toLocaleString("pt-BR")} km · gasolina: {n.fuel.toLowerCase()} · {n.damage || "sem danos"}
            </p>
            {n.okAt ? <p className="font-medium text-mint-deep">Conferido pelos dois</p> : n.by === "STORE" && <p className="text-fg-2">Falta {d.name} conferir.</p>}
          </div>
          {!n.okAt && d.can.bike && (
            <span className="grid shrink-0 justify-items-center">
              {n.by === "COURIER" && (
                <button type="button" disabled={pending} onClick={() => onAgree(m, n.at)} className={cn(pillLine, "px-3.5!")}>
                  {busy === `agree${m}` && <Loader2 className="size-4 animate-spin" />} Confere
                </button>
              )}
              <button type="button" disabled={pending} onClick={() => onFix(m)} className={textButton}>Corrigir</button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
