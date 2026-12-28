"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, CalendarPlus, ChevronDown, Hourglass, Loader2, Trash2 } from "lucide-react";
import { TagPill } from "@/app/(site)/perfil/parts";
import { answerEnrollmentAction, deleteEnrollmentAction } from "@/app/painel/pedidos/matriculas/actions";
import { WhatsAppIcon } from "@/components/site/icons";
import { Input } from "@/components/ui/field";
import { ENROLL_REPLY_MAX, enrollStatusText, isLiveEnrollment, monthName, monthUse } from "@/lib/enrollment";
import type { BoardEnrollment, EnrollAction, StoreLesson } from "@/lib/enrollments";
import { slotDay } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { ago } from "../order-format";
import { asksSchool, endedMessage, enrollValues, enrollWhatsapp, holdText, needsPlan, phoneText, splitLessons, trialOver, wishText, type DeskClass } from "./desk";
import { LessonRow } from "./lessons";
import { PlanPanel } from "./plan";
import { LessonChips, TrialProgress } from "./progress";

const button =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-center text-[14px] font-semibold leading-tight transition-[opacity,background-color,border-color] disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0";
const main = cn(button, "bg-ink text-on-ink hover:opacity-90");
const line = cn(button, "px-3.5! border-[1.5px] border-line-2 text-ink hover:border-ink");
const danger = cn(button, "px-2.5! text-coral hover:bg-coral-soft");

export type CardContext = {
  now: number;
  tz: StoreZone;
  storeName: string;
  /** endereço do site, para a mensagem ao aluno */
  origin: string;
  /** só o dono apaga */
  canDelete: boolean;
  /** as turmas como estão agora (sem a turma na lista = ela foi apagada) */
  classes: readonly DeskClass[];
  /** página da loja, para o convite à matrícula */
  slug: string;
  lessons: readonly StoreLesson[];
  /** terminaram as experimentais e já pediram a matrícula */
  enrolling: ReadonlySet<string>;
  /** chamou da espera: a tela vai junto para "Novas" */
  onCalled: (id: string) => void;
};
type Props = { e: BoardEnrollment; ctx: CardContext; highlight: boolean; /** lugar na fila de espera */ place?: number };
type Mode = "decline" | "cancel" | "done" | "delete";

/** O que se diz de cada pedido, igual no cartão aberto e no aluno que abre com um toque */
function Details({ e, ctx }: Pick<Props, "e" | "ctx">) {
  const { tz } = ctx;
  const now = new Date(ctx.now);
  const mine = ctx.lessons.filter((l) => l.enrollmentId === e.id);
  const { toMark, next } = splitLessons(mine, now, tz);
  const live = isLiveEnrollment(e.status);
  const use = e.kind === "ENROLL" && e.status === "CONFIRMED" && e.lessonsMonth ? monthUse(mine, e.lessonsMonth, slotDay(now, 0, tz).slice(0, 7)) : null;
  // já marcado e sem nada pendente: quando ele pode não muda mais nada aqui
  const wish = live && (needsPlan(e) || asksSchool(e)) ? wishText(e) : "";
  // em andamento, o progresso já diz quantas são
  const progress = e.status === "CONFIRMED" && e.lessons?.trial ? e.lessons : null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 text-[14px] leading-snug text-fg [overflow-wrap:anywhere]">
      {!progress && <p className="tabular-nums text-fg-2">{enrollValues(e)}</p>}
      {wish && (
        <p className="flex items-start gap-1.5 text-ink">
          <CalendarClock className="mt-px size-4 shrink-0 text-fg-2" aria-hidden />
          <span className="min-w-0">
            <span className="text-fg-2">{e.availability.length ? "Pode " : "Quer "}</span>
            <b className="font-semibold">{wish}</b>
          </span>
        </p>
      )}
      {live && e.availabilityNote && <p className="whitespace-pre-line rounded-[14px] bg-sunken px-3.5 py-2.5 text-fg">{e.availabilityNote}</p>}
      {e.note && <p className="whitespace-pre-line rounded-[14px] bg-sunken px-3.5 py-2.5 text-fg">{e.note}</p>}
      {e.reply && <p className="whitespace-pre-line text-fg-2">Seu recado: {e.reply}</p>}
      {progress && <TrialProgress lessons={progress} />}
      {use && (
        <p className="font-semibold text-ink">
          {use.used} de {use.used + use.left} aulas em {monthName(use.month)}
        </p>
      )}
      {/* as experimentais já perguntam "Quem veio?" no alto da aba */}
      {toMark.length > 0 && e.kind === "ENROLL" && e.status === "CONFIRMED" && (
        <ul className="divide-y divide-line">
          {toMark.map((l) => (
            <LessonRow key={l.id} l={l} now={now} tz={tz} />
          ))}
        </ul>
      )}
      {live && next.length > 0 && <LessonChips lessons={next} />}
    </div>
  );
}

const REASONS: Record<"decline" | "cancel", string[]> = {
  decline: ["Turma cheia", "Não é a turma certa", "Horário indisponível"],
  cancel: ["A pedido do aluno", "Turma encerrada"],
};

function askText(mode: Mode, e: BoardEnrollment): { title: string; note: string; yes: string } {
  const trial = e.kind === "TRIAL";
  if (mode === "delete") return { title: "Apagar este pedido de vez?", note: "Ele some do painel, e o aluno também deixa de ver. Não dá para desfazer.", yes: "Apagar de vez" };
  if (mode === "done") return { title: `${e.studentName} concluiu o curso?`, note: "A vaga fica livre, e as aulas marcadas são desmarcadas.", yes: "Concluir curso" };
  if (mode === "cancel")
    return trial
      ? { title: "Encerrar as experimentais?", note: "As aulas marcadas são desmarcadas. A pessoa fica sabendo.", yes: "Encerrar" }
      : { title: "Cancelar esta matrícula?", note: "A vaga fica livre, e as aulas marcadas são desmarcadas. A pessoa fica sabendo.", yes: "Cancelar matrícula" };
  return { title: "Recusar este pedido?", note: "A pessoa fica sabendo e vê o motivo, se você escrever um.", yes: "Recusar pedido" };
}

/** Pergunta dentro do cartão, com motivo quando a pessoa vai ler */
function Ask({ mode, e, busy, onYes, onClose }: { mode: Mode; e: BoardEnrollment; busy: boolean; onYes: (reply: string) => void; onClose: () => void }) {
  const [reply, setReply] = useState("");
  const t = askText(mode, e);
  const reasons = mode === "decline" || mode === "cancel" ? REASONS[mode] : null;
  return (
    <form
      aria-label={t.title}
      className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        onYes(reply);
      }}
    >
      <div>
        <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{t.title}</p>
        <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{t.note}</p>
      </div>
      {reasons && (
        <>
          <div role="group" aria-label="Motivos prontos" className="flex flex-wrap gap-2">
            {reasons.map((r, i) => (
              <button
                key={r}
                type="button"
                autoFocus={i === 0}
                aria-pressed={reply === r}
                onClick={() => setReply(reply === r ? "" : r)}
                className={cn("min-h-11 rounded-full border-[1.5px] px-4 text-[14px] font-semibold transition-colors", reply === r ? "border-ink bg-ink text-on-ink" : "border-line-2 text-fg-2 hover:border-ink hover:text-ink")}
              >
                {r}
              </button>
            ))}
          </div>
          <Input aria-label="Motivo (opcional)" placeholder="Ou escreva o motivo" value={reply} onChange={(ev) => setReply(ev.target.value)} maxLength={ENROLL_REPLY_MAX} autoComplete="off" />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" autoFocus={!reasons} disabled={busy} className={cn(button, mode === "done" ? "bg-ink text-on-ink" : "bg-coral text-white", "hover:opacity-90 max-sm:flex-1")}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {t.yes}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className={cn(button, "text-fg-2 hover:bg-hover")}>
          Voltar
        </button>
      </div>
    </form>
  );
}

/** Botões de cada situação */
function Answers({ e, ctx }: Pick<Props, "e" | "ctx">) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [busy, setBusy] = useState<EnrollAction | "delete" | null>(null);
  const trial = e.kind === "TRIAL";
  const live = isLiveEnrollment(e.status);
  // opções já enviadas: quem responde agora é o aluno, e a sugestão fica recolhida
  const waits = needsPlan(e) && e.offersAt !== null && !asksSchool(e);
  const asks = needsPlan(e) && !waits;
  const [planning, setPlanning] = useState(asks);
  const [asked, setAsked] = useState(asks);
  const [message, setMessage] = useState("");
  if (asked !== asks) {
    setAsked(asks);
    setPlanning(asks);
  }
  // respondeu em outro aparelho: a pergunta aberta aqui não vale mais
  const [seen, setSeen] = useState(e.status);
  if (seen !== e.status) {
    setSeen(e.status);
    setMode(null);
  }

  // "Voltar" na pergunta: o foco volta para o botão que a abriu, não para o começo da página
  const bar = useRef<HTMLDivElement>(null);
  const back = useRef<Mode | null>(null);
  useEffect(() => {
    if (mode || !back.current) return;
    bar.current?.querySelector<HTMLElement>(`[data-ask="${back.current}"]`)?.focus();
    back.current = null;
  }, [mode]);
  const close = () => {
    back.current = mode;
    setMode(null);
  };

  const answer = async (action: EnrollAction, reply = "") => {
    if (busy) return;
    setBusy(action);
    const r = await runAction(() => answerEnrollmentAction({ id: e.id, action, reply }));
    setBusy(null);
    if (r?.ok) setMode(null);
    if (r?.ok && action === "call") ctx.onCalled(e.id);
  };
  const remove = async () => {
    if (busy) return;
    setBusy("delete");
    await runAction(() => deleteEnrollmentAction({ id: e.id }));
    setBusy(null);
  };

  const go = (action: EnrollAction, text: string, off = false) => (
    <button type="button" disabled={busy !== null || off} onClick={() => answer(action)} className={cn(main, "min-h-12! text-[15px]! max-sm:w-full")}>
      {busy === action && <Loader2 className="animate-spin" aria-hidden />}
      {text}
    </button>
  );
  const klass = ctx.classes.find((c) => c.id === e.classId);
  const over = trialOver(e);
  const inviting = over && !ctx.enrolling.has(e.id);
  const invite = inviting
    ? endedMessage(e, {
        storeName: ctx.storeName,
        link: `${ctx.origin}/loja/${ctx.slug}${e.productId ? `?produto=${encodeURIComponent(e.productId)}` : ""}`,
        classes: ctx.classes.filter((c) => c.productId === e.productId && c.open && c.seatsLeft > 0).map((c) => `${c.name} · ${c.when}`),
      })
    : "";
  const wa = whatsappLink(e.customerPhone, invite || (planning && message) || enrollWhatsapp(e, { storeName: ctx.storeName, origin: ctx.origin, now: new Date(ctx.now), tz: ctx.tz }));
  const held = e.status === "WAITLIST" && holdText(e.holdUntil, ctx.now, ctx.tz) !== "";
  const full = e.status === "WAITLIST" && !held && klass !== undefined && klass.taken >= klass.seats;
  const booked = e.lessons?.trial?.booked ?? 0;
  const more = e.lessons?.toBook ?? 0;

  const rest = (
    <>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={inviting ? cn(main, "min-h-12! text-[15px]! max-sm:w-full") : line}>
          <WhatsAppIcon className={inviting ? undefined : "text-[#25D366]"} /> {inviting ? "Convidar para a matrícula" : "WhatsApp"}
        </a>
      )}
      {e.status === "CONFIRMED" && more > 0 && !planning && (
        <button type="button" onClick={() => setPlanning(true)} className={line}>
          <CalendarPlus aria-hidden /> {more === 1 ? "Marcar 1 aula" : `Marcar ${more} aulas`}
        </button>
      )}
      {e.status === "CONFIRMED" && (!trial || over) && !planning && (
        <button type="button" data-ask="done" onClick={() => (over ? void answer("done") : setMode("done"))} className={line}>
          {over ? "Encerrar" : "Concluir curso"}
        </button>
      )}
      {(e.status === "NEW" || e.status === "WAITLIST") && (
        <button type="button" data-ask="decline" onClick={() => setMode("decline")} className={danger}>
          Recusar
        </button>
      )}
      {e.status === "CONFIRMED" && !over && (
        <button type="button" data-ask="cancel" onClick={() => setMode("cancel")} className={danger}>
          {trial ? "Encerrar" : "Cancelar matrícula"}
        </button>
      )}
      {!live && ctx.canDelete && (
        <button type="button" data-ask="delete" onClick={() => setMode("delete")} className={cn(button, "text-fg-2 hover:bg-coral-soft hover:text-coral")}>
          <Trash2 aria-hidden /> Apagar
        </button>
      )}
    </>
  );

  return (
    <div ref={bar}>
      {/* com a pergunta aberta, a sugestão continua montada: "Voltar" não perde o que foi trocado */}
      <div hidden={mode !== null}>
        {planning ? (
          <PlanPanel e={e} onMessage={setMessage} onDone={() => setPlanning(false)}>
            {rest}
          </PlanPanel>
        ) : (
          <div className="mt-4 grid gap-2">
            {full && <p className="text-[13.5px] leading-snug text-fg-2">A turma está cheia. Para chamar, libere uma vaga ou aumente as vagas da turma.</p>}
            {over && !inviting && <p className="text-[13.5px] leading-snug text-fg-2">Já pediu a matrícula.</p>}
            {waits && <p className="text-[13.5px] leading-snug text-fg-2">Opções enviadas {ago(e.offersAt!, ctx.now, ctx.tz)}. Esperando {e.studentName.split(/\s+/)[0]} escolher.</p>}
            <div className="flex flex-wrap gap-2">
              {e.status === "NEW" && !needsPlan(e) && go("confirm", !trial ? "Confirmar matrícula" : booked > 1 ? `Confirmar as ${booked} aulas` : "Confirmar aula")}
              {waits && e.status === "NEW" && (
                <button type="button" onClick={() => setPlanning(true)} className={line}>
                  Eu marco
                </button>
              )}
              {e.status === "WAITLIST" && go("call", "Chamar da espera", full)}
              {rest}
            </div>
          </div>
        )}
      </div>
      {mode && <Ask mode={mode} e={e} busy={busy !== null} onYes={(reply) => void (mode === "delete" ? remove() : answer(mode, reply))} onClose={close} />}
    </div>
  );
}

function useShow(highlight: boolean) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!highlight) return;
    box.current?.scrollIntoView({ block: "start" });
    box.current?.focus({ preventScroll: true });
  }, [highlight]);
  return box;
}

/** Pedido que espera a escola, fila de espera e experimentais em andamento: tudo à vista */
export function EnrollmentCard({ e, ctx, highlight, place }: Props) {
  const box = useShow(highlight);
  const hold = e.status === "WAITLIST" ? holdText(e.holdUntil, ctx.now, ctx.tz) : "";
  return (
    <article ref={box} tabIndex={-1} aria-labelledby={`matricula-${e.id}`} className={cn("scroll-mt-24 rounded-[20px] bg-card p-4 outline-none sm:p-5", highlight ? "ring-2 ring-ink" : "ring-1 ring-line")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 id={`matricula-${e.id}`} className="min-w-0 text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">
          {e.studentName}
        </h3>
        {place ? <TagPill size="sm">{place}º da fila</TagPill> : e.kind === "TRIAL" ? <TagPill size="sm">Experimental</TagPill> : asksSchool(e) ? <TagPill size="sm">Marcar aulas</TagPill> : null}
      </div>
      <p className="mt-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
        {[e.guardianName && `Responsável: ${e.guardianName}`, phoneText(e.customerPhone), ago(e.createdAt, ctx.now, ctx.tz), e.status === "WAITLIST" && !hold && e.holdMissedAt && "deixou a vez passar"].filter(Boolean).join(" · ")}
      </p>
      {hold && (
        <p className="mt-3 flex items-center gap-1.5 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[14px] font-semibold leading-snug text-ink">
          <Hourglass className="size-4 shrink-0 text-fg-2" aria-hidden /> {hold}
        </p>
      )}
      <p className="mb-2 mt-3 text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">
        <b className="font-semibold">{e.courseName}</b>
        {e.classText && <span className="text-fg"> · {e.classText}</span>}
      </p>
      <Details e={e} ctx={ctx} />
      <Answers e={e} ctx={ctx} />
    </article>
  );
}

/** Uma linha que abre com um toque: aluno da turma (o curso está no título do grupo) ou pedido encerrado */
export function EnrollmentLine({ e, ctx, highlight, closed }: Props & { closed?: boolean }) {
  const box = useShow(highlight);
  const [open, setOpen] = useState(highlight);
  const [lit, setLit] = useState(highlight);
  if (lit !== highlight) {
    setLit(highlight);
    if (highlight) setOpen(true);
  }
  const sub = closed
    ? [enrollStatusText(e, "STORE"), e.kind === "TRIAL" ? "Experimental" : e.courseName, ago(e.updatedAt, ctx.now, ctx.tz)]
    : [e.lessons?.text, e.guardianName && `Responsável: ${e.guardianName}`, phoneText(e.customerPhone)];
  return (
    <li ref={box as React.RefObject<HTMLLIElement | null>} tabIndex={-1} className={cn("scroll-mt-24 outline-none", highlight && "-mx-2 rounded-[14px] px-2 ring-2 ring-ink")}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[56px] w-full items-center gap-3 py-2.5 text-left">
        <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
          <b className="block text-[15.5px] font-semibold text-ink">{e.studentName}</b>
          <span className="block text-[13px] text-fg-2">{sub.filter(Boolean).join(" · ")}</span>
        </span>
        <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="pb-4">
          {closed && (
            <p className="mb-2 text-[14px] leading-snug text-fg [overflow-wrap:anywhere]">
              {[e.courseName, e.classText, e.guardianName && `Responsável: ${e.guardianName}`, phoneText(e.customerPhone)].filter(Boolean).join(" · ")}
            </p>
          )}
          <Details e={e} ctx={ctx} />
          <Answers e={e} ctx={ctx} />
        </div>
      )}
    </li>
  );
}
