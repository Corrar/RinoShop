"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CalendarDays, Check, Clock, GraduationCap, Hourglass, Phone, Search, Store as StoreIcon, X } from "lucide-react";
import { amIWatchingEnrollment, cancelMyEnrollment, unwatchMyEnrollment, watchMyEnrollment } from "@/app/(site)/matricula/[id]/actions";
import { StoreLogo } from "@/components/brand/store-visuals";
import { useSaveOnChange } from "@/components/pwa/offline-copy";
import { WhatsAppIcon } from "@/components/site/icons";
import { PushToggle, type PushActions } from "@/components/site/push-toggle";
import { startLive } from "@/components/site/quote/quote-live";
import { courseRows, lessonTime, trialCount } from "@/components/site/store/course-text";
import { ENROLL_KIND_LABEL, enrollRequestMessage, isLiveEnrollment, type EnrollStatus } from "@/lib/enrollment";
import type { EnrollmentSnapshot } from "@/lib/enrollments";
import { date } from "@/lib/format";
import { slotText } from "@/lib/preferred-slot";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn, onlyDigits, whatsappLink } from "@/lib/utils";
import { ConfirmSheet } from "./confirm-sheet";
import { newestEnrollment, readEnrollment } from "./enroll-live";
import { countdown, lessonsDone, lessonText, trackedText } from "./enroll-text";
import { LessonsCard } from "./lessons-card";
import { SeatCard, useNow } from "./seat-card";

/* Acompanhamento da matrícula e da aula experimental: situação, vaga guardada, aulas, resposta da escola e valores.
   Enquanto pode mudar, consulta /api/matricula/[id] de tempos em tempos. */

export type EnrollmentView = {
  id: string;
  /** null = o curso saiu da página da escola */
  productId: string | null;
  courseName: string;
  classText: string;
  studentName: string;
  guardianName: string;
  note: string;
  monthly: number | null;
  enrollFee: number | null;
  material: number | null;
  lessonsMonth: number | null;
  lessonMin: number | null;
  createdAt: string;
  /** pedido com conta: fica em Pedidos na conta, e não no aparelho */
  hasAccount: boolean;
  store: {
    name: string;
    logoUrl: string | null;
    brandColor: string;
    /** null = a página da escola não abre agora */
    href: string | null;
    whatsapp: string | null;
    phone: string | null;
    /** a escola saiu do Vitraa */
    gone: boolean;
    tz: StoreZone;
  };
};

const PUSH: PushActions = { watching: amIWatchingEnrollment, watch: watchMyEnrollment, unwatch: unwatchMyEnrollment, offText: "Avisos desta matrícula desligados." };

const LOOK: Record<EnrollStatus, { icon: typeof Clock; tone: string }> = {
  NEW: { icon: Clock, tone: "bg-sunken text-ink" },
  WAITLIST: { icon: Hourglass, tone: "bg-amber-soft text-amber-deep" },
  CONFIRMED: { icon: Check, tone: "bg-mint-soft text-mint" },
  DECLINED: { icon: X, tone: "bg-coral-soft text-coral" },
  CANCELLED: { icon: X, tone: "bg-sunken text-fg-2" },
  DONE: { icon: Check, tone: "bg-sunken text-ink" },
};

const card = "rounded-[20px] bg-card p-3.5 sm:p-5 ring-1 ring-line";
const main = "press inline-flex min-h-11 sm:min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2 text-center text-[14.5px] sm:text-[15px] font-semibold text-on-ink";
const soft = "press inline-flex min-h-11 sm:min-h-12 w-full items-center justify-center gap-2 rounded-full bg-sunken px-5 py-2 text-center text-[14.5px] sm:text-[15px] font-semibold text-ink hover:bg-raised";
const pill = "hit relative press inline-flex min-h-9 sm:min-h-11 items-center gap-2 rounded-full bg-sunken px-4 text-[13px] sm:text-[13.5px] font-semibold text-ink hover:bg-raised";

export function EnrollTracker({
  enrollment: e,
  initial,
  token,
  pushKey,
  origin,
}: {
  enrollment: EnrollmentView;
  initial: EnrollmentSnapshot;
  token: string | null;
  pushKey: string | null;
  /** endereço do site, para o link do painel na mensagem à escola */
  origin: string;
}) {
  const { store } = e;
  const [snap, setSnap] = useState(initial);
  // a página veio de novo do servidor: entra se não for mais velha
  const [from, setFrom] = useState(initial);
  if (from !== initial) {
    setFrom(initial);
    setSnap(newestEnrollment(snap, initial));
  }
  const plan = snap.schedule;
  useSaveOnChange([snap.updatedAt, snap.waitPos, plan?.askedAt, ...(plan?.offers.map((o) => o.slot) ?? []), ...(plan?.lessons.map((l) => `${l.id}${l.slot}${l.status}`) ?? [])].join(":"));
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const trial = snap.kind === "TRIAL";
  const live = isLiveEnrollment(snap.status) && !store.gone;

  // vindo da folha, a página pode abrir no meio: o cabeçalho fixo cobriria a escola
  useEffect(() => {
    const id = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(id);
  }, []);

  // uma consulta que saiu antes da última ação chega velha e com o mesmo updatedAt: só vale a mais nova que saiu
  const asked = useRef(0);
  const shown = useRef(0);
  const check = useCallback(async () => {
    const n = ++asked.current;
    const next = await readEnrollment(e.id, token);
    if (!next || next === "gone" || n < shown.current) return;
    shown.current = n;
    setSnap((prev) => newestEnrollment(prev, next));
  }, [e.id, token]);
  const refresh = useCallback(async () => {
    shown.current = asked.current + 1;
    await check();
  }, [check]);

  useEffect(() => (live ? startLive(check) : undefined), [live, check]);

  const cancel = () =>
    start(async () => {
      // sem aviso flutuante quando dá certo: a situação já muda na tela
      const r = await runAction(async () => {
        const done = await cancelMyEnrollment(e.id, token);
        return done.ok ? { ...done, message: "" } : done;
      });
      await refresh();
      setAsking(false);
      if (r?.ok) title.current?.focus();
    });

  const now = useNow();
  // vaga guardada para esta pessoa, enquanto o prazo não acaba
  const seat = live && snap.status === "WAITLIST" && snap.holdUntil && countdown(snap.holdUntil, now) ? snap.holdUntil : null;
  const say = trackedText(snap, store.name, store.gone);
  const count = plan?.trial?.total ?? 1;
  // acabaram as experimentais e pelo menos uma foi dada
  const invite = trial && !store.gone && store.href !== null && e.productId !== null && (snap.status === "DONE" || (snap.status === "CONFIRMED" && lessonsDone(plan?.trial ?? null)));
  const when = !plan && snap.slot ? lessonText({ slot: snap.slot, minutes: snap.slotMinutes, professionalName: snap.professionalName }, new Date(), store.tz) : "";
  const waText =
    snap.status === "NEW" || snap.status === "WAITLIST"
      ? enrollRequestMessage({
          id: e.id,
          storeName: store.name,
          kind: snap.kind,
          status: snap.status,
          courseName: e.courseName,
          classText: e.classText,
          studentName: e.studentName,
          guardianName: e.guardianName,
          slotText: plan ? plan.text : snap.slot ? slotText(snap.slot, new Date(), { tz: store.tz }) : "",
          origin,
        })
      : `Oi! Falo sobre ${trial ? (count > 1 ? "as aulas experimentais" : "a aula experimental") : "a matrícula"} de ${e.studentName} em ${e.courseName}, pedida pelo Vitraa.`;
  const wa = whatsappLink(store.whatsapp, waText);
  const tel = onlyDigits(store.phone);
  // confirmado, mas sem aula na agenda e com algo pendente: o relógio, e não o "tudo certo"
  const waits = snap.kind === "TRIAL" && snap.status === "CONFIRMED" && !plan?.trial?.booked && (plan?.askedAt || plan?.offers.length);
  const { icon: Icon, tone } = LOOK[waits ? "NEW" : snap.status];
  const confirmed = snap.status === "CONFIRMED";
  const lessons = plan && isLiveEnrollment(snap.status) && <LessonsCard id={e.id} token={token} schedule={plan} tz={store.tz} gone={store.gone} waiting={snap.status === "NEW" && plan.lessons.length > 0} onChange={refresh} />;
  // confirmada, ou com horários para escolher: as aulas vêm antes da situação
  const lessonsFirst = confirmed || Boolean(plan?.offers.length);
  const cancelLabel = trial ? (count > 1 ? "Cancelar as aulas" : "Cancelar aula") : snap.status === "WAITLIST" ? "Sair da lista de espera" : "Cancelar pedido";
  const logo = <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={52} className="max-sm:!size-11" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <header className="flex items-center gap-3">
        {store.href ? (
          <Link href={store.href} className="press shrink-0" aria-label={`Abrir a página de ${store.name}`}>
            {logo}
          </Link>
        ) : (
          logo
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] sm:text-[13px] font-medium text-fg-2">{ENROLL_KIND_LABEL[snap.kind]}</p>
          <h1 className="truncate text-[18px] sm:text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[26px]">{store.name}</h1>
          <p className="text-[12.5px] sm:text-[13px] text-fg-2">Pedido em {date(e.createdAt, { day: "numeric", month: "long", timeZone: store.tz })}</p>
        </div>
      </header>

      {invite && <InviteCard href={`${store.href}?produto=${encodeURIComponent(e.productId ?? "")}`} course={e.courseName} many={count > 1} />}
      {seat && <SeatCard id={e.id} token={token} until={seat} classText={e.classText} tz={store.tz} onChange={refresh} />}
      {lessonsFirst && lessons}

      <section className={card} aria-label="Situação do pedido">
        <div className="flex items-start gap-3" aria-live="polite">
          <span className={cn("grid size-10 sm:size-11 shrink-0 place-items-center rounded-full", tone)}>
            <Icon className="size-[18px] sm:size-5" strokeWidth={2.4} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 ref={title} tabIndex={-1} className="scroll-mt-32 text-[18px] sm:text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink outline-none">
              {say.title}
            </h2>
            <p className="mt-1 text-[13px] sm:text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{seat ? "Se não quiser a vaga, ela passa para a próxima pessoa da fila." : say.hint}</p>
          </div>
          {live && <span className="live-pulse mr-1 mt-2" role="img" aria-label="Atualizando ao vivo" title="Atualizando ao vivo" />}
        </div>

        {when && (
          <p className={cn("mt-4 flex items-start gap-2.5 rounded-[14px] p-3 text-[14.5px] font-semibold leading-snug text-ink sm:p-3.5 sm:text-[15px]", confirmed ? "bg-mint-soft" : "bg-sunken")}>
            <CalendarDays className="mt-px size-[18px] shrink-0" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">{when}</span>
          </p>
        )}

        {snap.reply && (
          <div className="mt-4 rounded-[14px] bg-sunken p-3 sm:p-3.5">
            <p className="text-[12.5px] sm:text-[13px] text-fg-2">Recado da escola</p>
            <p className="mt-0.5 whitespace-pre-line text-[14px] sm:text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">{snap.reply}</p>
          </div>
        )}

        {live && confirmed && !trial && !plan && wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(main, "mt-4")}>
            <WhatsAppIcon className="size-[18px] sm:size-5 text-[#25D366]" /> Combinar no WhatsApp
          </a>
        )}

        {live && (
          <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
            {pushKey && (!confirmed || (plan && !invite)) && <PushToggle id={e.id} token={token} pushKey={pushKey} actions={PUSH} tall />}
            {wa && (!confirmed || trial || plan) && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={pill}>
                <WhatsAppIcon className="size-4 text-[#25D366]" /> {confirmed ? "Falar com a escola" : "Avisar no WhatsApp"}
              </a>
            )}
            {tel && (
              <a href={`tel:${tel}`} className={pill}>
                <Phone className="size-4" /> Ligar
              </a>
            )}
          </div>
        )}

        {snap.canCancel && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setAsking(true)}
            className="hit relative press -mb-2 -ml-4 mt-2 inline-flex min-h-9 sm:min-h-11 items-center rounded-full px-4 text-[13px] sm:text-[14px] font-semibold text-coral hover:bg-coral-soft disabled:opacity-60"
          >
            {cancelLabel}
          </button>
        )}

        {!live && !invite && <NextStep status={snap.status} href={store.href} />}
      </section>

      {!lessonsFirst && lessons}

      <section className={card}>
        <h2 className="text-[15px] sm:text-[16px] font-semibold text-ink">O que você pediu</h2>
        <dl className="mt-1 divide-y divide-line">
          <Row label="Curso" value={e.courseName} />
          {e.classText && <Row label="Turma" value={e.classText} />}
          {e.lessonsMonth && !trial ? <Row label="Aulas" value={`${e.lessonsMonth} de ${lessonTime(e.lessonMin ?? 60)} por mês`} /> : null}
          {trial && count > 1 && <Row label="Experimental" value={trialCount(count)} />}
          <Row label="Aluno" value={e.studentName} />
          {e.guardianName && <Row label="Responsável" value={e.guardianName} />}
          {e.note && <Row label="Recado" value={e.note} />}
          {trial ? count === 1 && <Row label="Valor" value="Grátis" /> : courseRows(e.monthly ?? 0, { enrollFee: e.enrollFee, material: e.material, months: null }).map((r) => <Row key={r.label} label={r.label} value={r.value} note={r.note} strong />)}
        </dl>
        {!trial && <p className="mt-2 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">A mensalidade é paga direto para a escola.</p>}
      </section>

      <p className="px-2 text-center text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
        {e.hasAccount ? "Este pedido também fica em Pedidos, na sua conta." : "Guarde este link: é por ele que você acompanha. O pedido também fica em Pedidos, neste aparelho."}
      </p>

      <ConfirmSheet
        open={asking}
        title={trial ? cancelLabel : snap.status === "WAITLIST" ? "Sair da lista" : "Cancelar pedido"}
        text={trial ? (when ? `${when}. A escola recebe o aviso e o horário fica livre.` : count > 1 ? "Você perde todas as aulas marcadas e as que faltam. A escola recebe o aviso." : "A escola recebe o aviso e o horário fica livre.") : snap.status === "WAITLIST" ? "Você perde o lugar na fila desta turma." : `O pedido de matrícula em ${e.courseName} será cancelado e a escola recebe o aviso.`}
        yes={trial ? cancelLabel : snap.status === "WAITLIST" ? "Sair da lista" : "Cancelar pedido"}
        pending={pending}
        onYes={cancel}
        onClose={() => setAsking(false)}
      />
    </div>
  );
}

function Row({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-[13px] sm:text-[14px] text-fg-2">{label}</dt>
      <dd className={cn("min-w-0 whitespace-pre-line text-right text-[14px] sm:text-[14.5px] leading-snug text-ink [overflow-wrap:anywhere]", strong && "font-semibold tabular-nums")}>
        {value}
        {note && <span className="font-normal text-fg-2"> {note}</span>}
      </dd>
    </div>
  );
}

/** Depois da última experimental */
function InviteCard({ href, course, many }: { href: string; course: string; many: boolean }) {
  return (
    <section aria-label="Convite para a matrícula" className="rounded-[20px] bg-coral-soft p-3.5 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-coral text-white sm:size-11">
          <GraduationCap className="size-5" strokeWidth={2.1} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[19px]">{many ? "Gostou das aulas?" : "Gostou da aula?"}</h2>
          <p className="mt-0.5 text-[13.5px] text-fg [overflow-wrap:anywhere]">Continue em {course}.</p>
        </div>
      </div>
      <Link href={href} className={cn(main, "mt-3.5")}>
        Fazer matrícula
      </Link>
    </section>
  );
}

/** Pedido encerrado: o caminho seguinte */
function NextStep({ status, href }: { status: EnrollStatus; href: string | null }) {
  const other = (first: boolean) => (
    <Link href="/buscar" className={first ? main : soft}>
      <Search className="size-4 sm:size-[18px]" /> Procurar outra escola
    </Link>
  );
  if (!href) return <div className="mt-4 grid sm:mt-5">{other(true)}</div>;
  return (
    <div className="mt-4 grid gap-2.5 sm:mt-5 sm:grid-cols-2">
      {status === "DECLINED" && other(true)}
      <Link href={href} className={status === "DECLINED" ? soft : main}>
        <StoreIcon className="size-4 sm:size-[18px]" /> Ver a escola
      </Link>
      {status === "CANCELLED" && other(false)}
    </div>
  );
}
