"use client";

import { useEffect, useEffectEvent, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FilePenLine, Hourglass, IdCard, Loader2, SendHorizontal, UserRound } from "lucide-react";
import type { AskView } from "@/lib/courier/check-view";
import { type Place, PLACES } from "@/lib/courier/places";
import { ANSWER_BY } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import { SelfieGuide } from "./doc-art";
import { GlassCard, type GlassTone } from "./glass-card";
import { FileField, type FileKind } from "./file-field";
import { AskPerson } from "./profile-panel";
import { inkButton, softButton, upper } from "./ui";
import { approvalMark, checkState, freshApproval, readCheck, watchCheck, type CheckCard, type CheckState } from "./verification-rules";

/**
 * A resposta do cadastro: recebido, lendo, com uma pessoa, o que corrigir e aprovado. Mostra só o que o servidor
 * informou e se atualiza sozinha. O vidro e as cores de cada estado estão em glass-card.tsx.
 */

const FILE: Record<FileKind, { title: string; name: string; pdf?: boolean; camera?: "user" | "environment"; hint?: string }> = {
  CNH: { title: "CNH", name: "CNH", pdf: true, hint: "Melhor o PDF do app da CNH. Ou foto dela aberta, com o QR." },
  CNH_BACK: { title: "Verso da CNH", name: "verso da CNH", camera: "environment" },
  SELFIE: { title: "Selfie com o papel", name: "selfie", camera: "user" },
  PHOTO: { title: "Foto do perfil", name: "foto do perfil", camera: "user", hint: "Só o rosto." },
  COURSE: { title: "Certificado do curso", name: "certificado do curso", pdf: true },
  BIKE_DOC: { title: "Documento da moto", name: "documento da moto", pdf: true },
};
const listed = (names: string[]) => upper(new Intl.ListFormat("pt-BR").format(names));

type Look = { tone: GlassTone; icon: ReactNode; title: string; text: string };
const LOOK: Record<CheckState, Look> = {
  SENT: { tone: "brand", icon: <IdCard />, title: "Recebemos seus documentos", text: "A leitura começa sozinha. A resposta aparece aqui." },
  READING: { tone: "brand", icon: <IdCard />, title: "Lendo os documentos", text: "Comparamos o que está neles com o que você digitou." },
  AGAIN: { tone: "off", icon: <Hourglass />, title: "Vamos tentar de novo", text: "Ainda não deu para ler tudo. A nova tentativa é automática: não precisa mandar nada." },
  PERSON: { tone: "off", icon: <UserRound />, title: "Uma pessoa do Vitraa vai conferir", text: `A resposta sai ${ANSWER_BY}. Não precisa mandar nada.` },
  FIX: { tone: "fix", icon: <FilePenLine />, title: "Falta corrigir", text: "O resto do cadastro continua guardado." },
  SEND: { tone: "fix", icon: <SendHorizontal />, title: "Falta enviar", text: "Você já mandou o que pedimos. Falta enviar o cadastro." },
};
/** o nome da etapa do meio diz com quem está agora */
const MIDDLE: Partial<Record<CheckState, string>> = { SENT: "Leitura dos documentos", READING: "Lendo os documentos", AGAIN: "Nova tentativa de leitura", PERSON: "Conferência por uma pessoa" };

const SEEN = "vitraa:motoboy-aprovado";
function seenMark(): string | null {
  try {
    return localStorage.getItem(SEEN);
  } catch {
    return null;
  }
}

export function Verification({ card, at, on, now }: { card: CheckCard; at: Place; /** a rede recebe documento agora */ on: boolean; now: string }) {
  const state = checkState(card);
  const router = useRouter();
  // vale só para estes askedNow: se o servidor responder com outros, eles aparecem
  const askedNow = JSON.stringify(card.asks);
  const [answeredAll, setAnsweredAll] = useState("");
  const resent = answeredAll === askedNow;
  const stage = card.check?.stage ?? null;

  // quem está com uma pessoa espera dias: a leitura de 20 em 20 segundos da página (live.tsx) já basta
  const watching = stage === "SENT" || stage === "READING" || stage === "AGAIN";
  const changed = useEffectEvent(() => router.refresh());
  useEffect(() => (watching ? watchCheck({ shown: { stage, situation: card.key }, read: readCheck, changed: () => changed() }) : undefined), [watching, stage, card.key]);

  if (!state) return card.key === "APPROVED" && card.checkedAt ? <ApprovedOnce key={approvalMark(card)} card={card} at={at} now={now} /> : null;
  // o último arquivo pedido acabou de chegar: espera o servidor dizer o que vem depois
  const shown = resent && state === "FIX" ? { ...LOOK.SENT, title: "Recebemos", text: "Conferindo de novo." } : LOOK[state];
  const member = card.key === "APPROVED";
  return (
    <Frame look={shown} busy={state === "READING" || (resent && state === "FIX")}>
      {card.check && <Steps state={state} files={card.check.files} />}
      {state === "PERSON" && !card.check && <Steps state={state} files={[]} />}
      {state === "FIX" && !resent && <Fixes card={card} at={at} on={on} onAll={(resent) => (resent && setAnsweredAll(askedNow), router.refresh())} />}
      {state === "SEND" && on && (
        <Link href={PLACES[at].signup} className={`${inkButton} min-h-12! w-full`}>
          Enviar meu cadastro
        </Link>
      )}
      {(state !== "FIX" || member) && state !== "SEND" && (
        <p className="border-t border-line-2 pt-3 text-[13px] leading-snug text-fg-2">{member ? "Você continua na rede enquanto isso." : "Pode fechar o app. Enquanto isso, você já vê as vagas."}</p>
      )}
    </Frame>
  );
}

/** O cartão de vidro com o símbolo no alto. Só o cartão tem desfoque: a barra de baixo do app é a outra camada */
function Frame({ look, busy, children }: { look: Look; busy?: boolean; children?: ReactNode }) {
  const id = useId();
  return (
    <GlassCard liquid tone={look.tone} labelledBy={id}>
      <div className="relative mx-auto my-1.5 grid size-[76px] place-items-center" aria-hidden>
        {busy && (
          <span className="absolute inset-0">
            <i className="pr-wave" />
            <i className="pr-wave" />
            <i className="pr-wave" />
          </span>
        )}
        <span key={look.title} data-busy={busy || undefined} className="vf-orb pr-pop relative grid size-full place-items-center overflow-hidden rounded-full text-ink [&_svg]:size-8 [&_svg]:stroke-[1.8]">
          {look.icon}
        </span>
      </div>
      <div role="status">
        <h2 id={id} className="text-[20px] font-bold leading-tight tracking-[-0.025em] text-ink">
          {look.title}
        </h2>
        <p className="mt-1 text-[14px] leading-snug text-fg">{look.text}</p>
      </div>
      {children}
    </GlassCard>
  );
}

function Steps({ state, files }: { state: CheckState; files: FileKind[] }) {
  const steps = [
    { label: "Documentos recebidos", hint: files.length ? listed(files.map((k) => FILE[k].name)) : null },
    { label: MIDDLE[state]!, hint: null },
    { label: "Resultado", hint: null },
  ];
  return (
    <ol className="grid" aria-label="Etapas da conferência">
      {steps.map((s, i) => (
        <li key={i} aria-current={i === 1 ? "step" : undefined} className="relative flex gap-3 pb-3.5 last:pb-0">
          {i < 2 && <span className={cn("absolute bottom-0 left-[11px] top-6 w-0.5", i === 0 ? "bg-ink" : "bg-ink/20")} aria-hidden />}
          <span className={cn("relative grid size-6 shrink-0 place-items-center rounded-full", i === 0 ? "bg-ink text-on-ink" : i === 1 ? "bg-card text-ink ring-2 ring-ink" : "ring-2 ring-inset ring-ink/25")} aria-hidden>
            {i === 0 ? <Check className="size-3.5" strokeWidth={3} /> : i === 1 ? state === "READING" ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={2.6} /> : <span className="size-2 rounded-full bg-ink" /> : null}
          </span>
          <span className="min-w-0 pt-0.5">
            <span className={cn("block text-[14px] leading-snug", i === 2 ? "font-medium text-fg-2" : "font-semibold text-ink")}>
              {s.label}
              {i === 0 && <span className="sr-only">, feito</span>}
            </span>
            {s.hint && <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{s.hint}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Um bloco por pedido, e o que resolve ali mesmo */
function Fixes({ card, at, on, onAll }: { card: CheckCard; at: Place; on: boolean; /** `resent`: o servidor já reenviou o cadastro sozinho */ onAll: (resent: boolean) => void }) {
  const [sent, setSent] = useState<FileKind[]>([]);
  // sem o código da selfie a pessoa não sabe o que escrever no papel: a tela de documentos mostra
  const here = (a: AskView) => a.files.length > 0 && (!a.files.includes("SELFIE") || card.selfieCode !== null);
  // o verso é opcional quando a CNH também foi pedida (openAsks, em rules.ts)
  const needed = (a: AskView) => a.files.filter((k) => !(k === "CNH_BACK" && a.files.includes("CNH")));
  const got = (kind: FileKind, resent: boolean) => {
    const all = [...sent, kind];
    setSent(all);
    if (resent || card.asks.every((a) => here(a) && !a.field && needed(a).every((k) => all.includes(k)))) onAll(resent);
  };
  return (
    <>
      <ul className="grid gap-2.5">
        {card.asks.map((a) => (
          <li key={a.text} data-ask className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[16px] bg-card/75 p-3.5">
            <p className="mb-1 text-[14px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{a.text}</p>
            {on && here(a) && a.files.map((k) => <Ask key={k} kind={k} code={card.selfieCode} optional={!needed(a).includes(k)} sent={sent.includes(k)} onSent={(resent) => got(k, resent)} />)}
            {on && (a.field || !here(a)) && (
              <Link href={`${PLACES[at].signup}?passo=${a.field ?? (a.files.length ? "files" : "name")}`} className={`${here(a) ? softButton : inkButton} w-full`}>
                {here(a) ? "Mudar no cadastro" : "Corrigir agora"}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {on && card.canAskPerson && <AskPerson />}
    </>
  );
}

function Ask({ kind, code, optional, sent, onSent }: { kind: FileKind; code: string | null; optional: boolean; sent: boolean; onSent: (resent: boolean) => void }) {
  const { title, pdf, camera, hint } = FILE[kind];
  return (
    <FileField kind={kind} look="row" title={title} pdf={pdf} camera={camera} hint={hint} optional={optional} sent={sent} onSent={onSent}>
      {kind === "SELFIE" && code ? <SelfieGuide code={code} /> : undefined}
    </FileField>
  );
}

const noChange = () => () => {};
/** O servidor não sabe se este aparelho já mostrou: só depois de abrir */
function ApprovedOnce(props: { card: CheckCard; at: Place; now: string }) {
  const onDevice = useSyncExternalStore(noChange, () => true, () => false);
  return onDevice ? <Approved {...props} /> : null;
}

function Approved({ card, at, now }: { card: CheckCard; at: Place; now: string }) {
  const [kind] = useState(() => freshApproval(card, now, seenMark()));
  const [open, setOpen] = useState(true);
  const mark = approvalMark(card);
  useEffect(() => {
    try {
      localStorage.setItem(SEEN, mark);
    } catch {
      /* bloqueado: aparece de novo na próxima visita, até a aprovação deixar de ser recente */
    }
  }, [mark]);
  if (!kind || !open) return null;
  const first = kind === "first";
  return (
    <Frame look={{ tone: "ok", icon: <Drawn />, title: first ? "Cadastro aprovado" : "Documentos conferidos", text: first ? "Você está na rede. Quem escolhe e contrata é a loja." : "A mudança que você mandou já vale." }}>
      {card.items.length > 0 && (
        <div>
          <h3 className="text-[13px] font-semibold text-fg-2">O que foi conferido</h3>
          <ul className="mt-2 grid gap-2">
            {card.items.map((x, i) => (
              <li key={x} className="pr-in flex items-center gap-2.5 text-[14px] font-medium leading-snug text-ink" style={{ animationDelay: `${240 + i * 70}ms` }}>
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint-deep text-card" aria-hidden>
                  <Check className="size-3" strokeWidth={3.4} />
                </span>
                {upper(x)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-2">
        {first && (
          <Link href={card.pixSet ? PLACES[at].jobs.href : `${PLACES[at].profile}#pix`} className={`${inkButton} min-h-12! w-full`}>
            {card.pixSet ? "Ver vagas" : "Guardar minha chave Pix"}
          </Link>
        )}
        <button type="button" onClick={() => setOpen(false)} className={`${softButton} w-full`}>
          Fechar
        </button>
      </div>
    </Frame>
  );
}

/** o certo se desenha uma vez */
const Drawn = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <path className="sketch-draw" pathLength={1} d="M5 12.6l4.6 4.6L19 7.6" style={{ strokeWidth: 2.6 }} />
  </svg>
);
