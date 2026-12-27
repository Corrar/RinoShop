"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Phone } from "lucide-react";
import {
  acceptAction, counterAction, declineAction, muteAction, previewCounterAction, reportAction, reviewAction, undoAction, withdrawAction, type ContractPreview,
} from "@/app/(site)/motoboys/actions";
import { toast } from "@/components/ui/toast";
import { Textarea } from "@/components/ui/field";
import type { ContractView, DealView, ReviewView } from "@/lib/courier/deal-view";
import { CASE_REASONS, reais } from "@/lib/courier/rules";
import { OtherValue, otherCents } from "./job-offer";
import { ActSheet, Choices, MainButton, Pick } from "./sheets";
import { SignSheet } from "./sign-sheet";
import { card, inkButton, Note, softButton, textButton } from "./ui";
import { useAct } from "./use-act";

/** Convite (ou resposta da loja) esperando por ele: Ler e aceitar, Propor outro valor, Não quero */
export function AnswerDeal({ deal, contract, askSafety, until }: { deal: DealView; contract: ContractView; askSafety: boolean; until: string }) {
  const router = useRouter();
  const { busy, act } = useAct();
  const [sheet, setSheet] = useState<"accept" | "other" | "counter" | "no" | null>(null);
  const [daily, setDaily] = useState("");
  const [per, setPer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const close = () => setSheet(null);
  const t = deal.terms;
  const other = otherCents(daily, per);
  const done = (message: string) => {
    close();
    toast.success(message);
    router.refresh();
  };
  const now = [t.pay !== "DELIVERY" && t.dailyCents && `${reais(t.dailyCents)} a diária`, t.pay !== "DAILY" && t.perCents && `${reais(t.perCents)} por entrega`].filter(Boolean).join(" + ");
  return (
    <div className="grid gap-2">
      <button type="button" disabled={busy} onClick={() => setSheet("accept")} className={`${inkButton} h-12! w-full text-[15px]!`}>
        Ler e aceitar
      </button>
      <div className={deal.canCounter ? "grid grid-cols-2 gap-2 [&>*]:px-2" : "grid"}>
        {deal.canCounter && (
          <button type="button" disabled={busy} onClick={() => (setError(null), setSheet("other"))} className={softButton}>
            Propor outro valor
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => setSheet("no")} className={softButton}>
          Não quero
        </button>
      </div>
      <p className="text-center text-[12.5px] text-fg-2">Responda até {until}.</p>

      <SignSheet
        open={sheet === "accept"}
        onClose={close}
        title={`Contrato com ${deal.storeName}`}
        cta="Aceitar"
        after={deal.kind === "INVITE" ? "Ao aceitar, o combinado fecha. Você tem 15 minutos para desfazer." : "Ao aceitar, a loja confirma e fecha."}
        load={async (): Promise<ContractPreview> => ({ ok: true, contract, summary: deal.summary, askSafety })}
        sign={(read, safety) => acceptAction(deal.id, { version: deal.version, termsHash: deal.termsHash }, read, safety)}
        onDone={(r) => done(r.data?.closed ? "Combinado fechado." : "Você aceitou. Falta a loja confirmar.")}
      />
      <ActSheet
        open={sheet === "other"}
        onClose={close}
        busy={busy}
        title="Propor outro valor"
        foot={
          <MainButton
            busy={busy}
            onClick={() => {
              if (other.dailyCents === undefined && other.perCents === undefined) return setError("Preencha o valor que você quer.");
              setSheet("counter");
            }}
          >
            Continuar
          </MainButton>
        }
      >
        <p className="text-[13.5px] leading-snug text-fg-2">
          A loja propôs <b className="font-semibold text-ink">{now}</b>. Você pode propor uma vez, e ela aceita ou não.
        </p>
        <OtherValue pay={t.pay} daily={daily} per={per} onDaily={(v) => (setDaily(v), setError(null))} onPer={(v) => (setPer(v), setError(null))} />
        {error && (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error}
          </p>
        )}
      </ActSheet>
      <SignSheet
        open={sheet === "counter"}
        onClose={() => setSheet("other")}
        title="Contrato com o seu valor"
        cta="Mandar proposta"
        after="Falta a loja confirmar. Até lá, você pode retirar."
        load={() => previewCounterAction(deal.id, other)}
        sign={(read, safety) => counterAction(deal.id, { version: deal.version, ...other }, read, safety)}
        onDone={() => done("Proposta enviada. Falta a loja confirmar.")}
      />
      <ActSheet
        open={sheet === "no"}
        onClose={close}
        busy={busy}
        title="Não quer este trabalho?"
        foot={
          <MainButton busy={busy} onClick={() => act(() => declineAction(deal.id), close)}>
            Não quero
          </MainButton>
        }
      >
        <p className="text-[14px] leading-snug text-fg">Dizer não não custa nada. Não aparece para outras lojas nem muda a sua posição.</p>
      </ActSheet>
    </div>
  );
}

/** Ele já aceitou e a loja ainda não: dá para retirar */
export function WithdrawDeal({ dealId }: { dealId: string }) {
  const { busy, act } = useAct();
  return (
    <button type="button" disabled={busy} onClick={() => act(() => withdrawAction(dealId))} className={`${softButton} w-full`}>
      Retirar minha proposta
    </button>
  );
}

/** Até 15 minutos depois de fechar */
export function UndoDeal({ dealId, until }: { dealId: string; until: string }) {
  const { busy, act } = useAct();
  return (
    <div className="flex items-center justify-between gap-3 rounded-[16px] bg-mint-soft px-3 py-1.5 text-[13px] leading-snug text-mint-deep">
      <p className="min-w-0">
        <b className="font-semibold">Combinado fechado.</b> Dá para desfazer sem registro até {until}.
      </p>
      <button type="button" disabled={busy} onClick={() => act(() => undoAction(dealId))} className={`${textButton} shrink-0 text-mint-deep! decoration-mint-deep/40!`}>
        Desfazer
      </button>
    </div>
  );
}

const YES_NO = [
  { key: "YES", label: "Sim" },
  { key: "NO", label: "Não" },
] as const;
const ASKS = [
  { key: "goodWork", label: "Pagou o combinado?" },
  { key: "asAgreed", label: "O serviço foi como combinado?" },
  { key: "again", label: "Trabalharia de novo?" },
] as const;
type Ask = (typeof ASKS)[number]["key"];

/** Três perguntas de sim ou não. As respostas dos dois aparecem juntas */
export function ReviewDeal({ dealId, review, storeName, until }: { dealId: string; review: ReviewView; storeName: string; until: string | null }) {
  const { busy, act } = useAct();
  const [got, setGot] = useState<Partial<Record<Ask, "YES" | "NO">>>({});
  if (review.mine)
    return (
      <section className={`${card} grid gap-2.5`}>
        <h2 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Sua resposta</h2>
        <ul className="grid gap-1.5">
          {ASKS.map((a) => (
            <li key={a.key} className="flex items-baseline justify-between gap-3 text-[13.5px]">
              <span className="text-fg">{a.label}</span>
              <b className="font-semibold text-ink">{review.mine![a.key] ? "Sim" : "Não"}</b>
            </li>
          ))}
        </ul>
        <p className="border-t border-line pt-2.5 text-[13px] leading-snug text-fg-2">
          {review.theirs ? (
            <>
              {storeName} respondeu que {review.theirs.again ? "chamaria você de novo" : "não chamaria de novo"}.
            </>
          ) : (
            "A resposta da loja aparece quando ela responder, ou em 7 dias."
          )}
        </p>
      </section>
    );
  if (!review.open) return null;
  const all = ASKS.every((a) => got[a.key]);
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3.5`}>
      <div>
        <h2 className="text-[16px] font-bold tracking-[-0.02em] text-ink">Como foi com {storeName}?</h2>
        <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">A loja só vê quando ela também responder{until ? `. Até ${until}` : ""}.</p>
      </div>
      {ASKS.map((a) => (
        <Pick key={a.key} name={a.key} label={a.label} value={got[a.key] ?? null} options={YES_NO} onChange={(v) => setGot((g) => ({ ...g, [a.key]: v }))} />
      ))}
      <button
        type="button"
        disabled={busy || !all}
        onClick={() => act(() => reviewAction(dealId, { goodWork: got.goodWork === "YES", asAgreed: got.asAgreed === "YES", again: got.again === "YES" }))}
        className={`${inkButton} w-full`}
      >
        Enviar
      </button>
    </section>
  );
}

const REASONS = (Object.entries(CASE_REASONS) as [keyof typeof CASE_REASONS, string][]).filter(([k]) => k !== "CUSTOMER_DATA").map(([key, label]) => ({ key, label }));

/** Tive um problema: o Vitraa lê; a loja não fica sabendo quem contou */
export function ReportSheet({ open, onClose, send }: { open: boolean; onClose: () => void; send: (reason: string, details: string) => ReturnType<typeof reportAction> }) {
  const { busy, act } = useAct();
  const [reason, setReason] = useState<(typeof REASONS)[number]["key"] | null>(null);
  const [details, setDetails] = useState("");
  return (
    <ActSheet
      open={open}
      onClose={onClose}
      busy={busy}
      title="O que aconteceu?"
      foot={
        <MainButton busy={busy} disabled={!reason} onClick={() => act(() => send(reason!, details), onClose)}>
          Enviar para o Vitraa
        </MainButton>
      }
    >
      <a href="tel:190" className="flex min-h-11 items-center gap-2.5 rounded-[14px] bg-coral-soft px-3 py-2 text-[14px] font-semibold text-coral-deep">
        <Phone className="size-4 shrink-0" aria-hidden /> Perigo agora? Ligue 190.
      </a>
      <Choices name="motivo" label="Motivo" hideLabel value={reason} options={REASONS} onChange={setReason} />
      <label className="grid gap-1.5">
        <span className="text-[13px] font-medium text-fg-2">Conte o que houve</span>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={3} />
      </label>
      <p className="text-[12.5px] leading-snug text-fg-2">A loja sabe o tipo do relato, não quem contou.</p>
    </ActSheet>
  );
}

/** As duas saídas discretas do pé da página */
export function DealMore({ dealId, dayId, storeName, muted: hidden }: { dealId: string; dayId?: string; storeName: string; /** null = a loja saiu do Vitraa */ muted: boolean | null }) {
  const { busy, act } = useAct();
  const [sheet, setSheet] = useState<"report" | "mute" | null>(null);
  const close = () => setSheet(null);
  return (
    <div className="flex flex-wrap justify-center gap-x-5">
      <button type="button" onClick={() => setSheet("report")} className={textButton}>
        Tive um problema
      </button>
      {hidden !== null &&
        (hidden ? (
          <button type="button" disabled={busy} onClick={() => act(() => muteAction(dealId, false))} className={textButton}>
            <Check className="size-4" aria-hidden /> Loja escondida. Desfazer
          </button>
        ) : (
          <button type="button" onClick={() => setSheet("mute")} className={textButton}>
            Não quero esta loja
          </button>
        ))}
      <ReportSheet open={sheet === "report"} onClose={close} send={(reason, details) => reportAction(dealId, reason, details, dayId)} />
      <ActSheet
        open={sheet === "mute"}
        onClose={close}
        busy={busy}
        title={`Esconder ${storeName}?`}
        foot={
          <MainButton busy={busy} onClick={() => act(() => muteAction(dealId, true), close)}>
            Não quero esta loja
          </MainButton>
        }
      >
        <p className="text-[14px] leading-snug text-fg">As vagas dela não aparecem mais para você, e ela não consegue te chamar. Ela não é avisada.</p>
        <Note tone="plain">O que já está combinado continua.</Note>
      </ActSheet>
    </div>
  );
}
