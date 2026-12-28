"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, Clock, Gift, GraduationCap } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { reducedMotion } from "@/components/site/cart/fly-to-cart";
import { ReportButton } from "@/components/site/report-button";
import { shareLink } from "@/components/site/share";
import { seatsText, type Course } from "@/lib/course";
import type { ClassView, StoreCourse } from "@/lib/courses-server";
import { itemPath } from "@/lib/item-ask";
import { slotDay } from "@/lib/preferred-slot";
import { cn } from "@/lib/utils";
import { classStarts, courseRows, courseShareText, enrollLabel, flexText, isFull, noClassText, openClasses, trialHint, trialLabel, trialOffered } from "./course-text";
import { AskAboutItem, BarCard, MAIN, NOTE } from "./sheet-bar";
import { SheetHero, SheetTopBar, useSheetBar, useStuck } from "./sheet-top";
import { StockAlertButton } from "./stock-alert-button";
import type { MenuProduct } from "./types";

/** Curso e turma de quem tocou em matricular ou em aula experimental (classId null = flexível, ou sem turma escolhida) */
export type CourseAsk = { product: MenuProduct; classId: string | null };

const PAY = "A mensalidade é paga direto para a escola.";

/** Tela do curso, no lugar da ficha do item: valores, turmas e os dois pedidos. Nada aqui vai para a sacola */
export function CourseBody({
  product: p,
  offer,
  titleId,
  open,
  onEnroll,
  onTrial,
}: {
  product: MenuProduct;
  offer: StoreCourse;
  titleId: string;
  open: boolean;
  onEnroll: (ask: CourseAsk) => void;
  onTrial?: (ask: CourseAsk) => void;
}) {
  const { store, toast } = useStorePage();
  const { course } = offer;
  const classes = openClasses(offer);
  const [picked, setPicked] = useState<string | null>(null);
  // uma turma só: não há o que escolher. A escolhida que fechou com a página aberta deixa de valer
  const klass = classes.find((k) => k.id === picked) ?? (classes.length === 1 ? classes[0] : null);
  const [tries, setTries] = useState(0);
  const flex = flexText(course);
  const error = tries > 0 && !flex && !klass;

  const listRef = useRef<HTMLElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const [stuck, onScroll] = useStuck(barRef, titleRef, pillRef);
  useSheetBar(open, artRef, stuck, store.brandColor);

  async function share() {
    const r = await shareLink({ storeId: store.id, productId: p.id, title: `${p.name} — ${store.name}`, text: courseShareText(p.name, p.price, store.name), path: itemPath(store.slug, p.id) });
    if (r === "copied") toast("Link do curso copiado", "info");
    else if (r === "failed") toast("Não deu para compartilhar agora.", "info");
  }

  function enroll() {
    if (!open) return;
    if (flex || klass) return onEnroll({ product: p, classId: klass?.id ?? null });
    setTries((n) => n + 1);
    listRef.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    listRef.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  }

  const closed = noClassText(offer);
  const trial = trialOffered(offer);
  const trialButton = onTrial && trial && (
    // turma cheia não recebe experimental: a folha oferece as outras
    <button
      type="button"
      onClick={() => open && onTrial({ product: p, classId: klass?.id ?? null })}
      className="press flex min-h-11 w-full min-w-0 items-center justify-center rounded-[14px] bg-coral-soft px-3 text-[14.5px] font-semibold leading-tight text-coral-deep transition-[filter,transform] hover:brightness-95 @min-[500px]:min-h-12"
    >
      {course.trialLessons > 1 ? `Quero as ${course.trialLessons} aulas grátis` : trialLabel(1)}
    </button>
  );
  let bar: ReactNode;
  if (!p.available) bar = <StockAlertButton productId={p.id} toast={toast} />;
  else if (!store.acceptingOrders) bar = <p className={NOTE}>A escola pausou os pedidos pelo app. {store.pausedLabel ? `Ela ${store.pausedLabel}.` : "Volte mais tarde."}</p>;
  else if (closed)
    bar = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p className={NOTE}>{closed}</p>
        {trialButton}
      </div>
    );
  else
    bar = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 @min-[500px]:auto-cols-fr @min-[500px]:grid-flow-col @min-[500px]:grid-cols-none">
        <button type="button" data-autofocus onClick={enroll} className={cn(MAIN, "px-3!")}>
          {enrollLabel(klass)}
        </button>
        {trialButton}
      </div>
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <SheetTopBar name={p.name} stuck={stuck} onShare={share} barRef={barRef} />
      <div
        onScroll={onScroll}
        className="no-scrollbar relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scroll-padding-bottom:calc(env(safe-area-inset-bottom)+160px)] [scroll-padding-top:calc(var(--safe-top)+72px)] sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] sm:grid-rows-[minmax(0,1fr)] sm:overflow-hidden sm:max-md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
      >
        <SheetHero product={p} artRef={artRef} pillRef={pillRef} />
        <div
          onScroll={onScroll}
          className="no-scrollbar relative z-10 flex flex-1 flex-col rounded-t-[28px] bg-card shadow-[0_-4px_18px_rgb(0_0_0/.09)] sm:min-h-0 sm:overflow-y-auto sm:rounded-none sm:shadow-none sm:[scroll-padding-bottom:160px] sm:[scroll-padding-top:80px]"
        >
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)] content-start gap-6 px-4 pb-8 pt-8 sm:px-6 sm:pt-6">
            <div>
              <h2 ref={titleRef} id={titleId} className="break-words text-[20px] font-semibold leading-[1.25] text-ink sm:pr-24 sm:text-[22px]">
                {p.name}
              </h2>
              {p.description && <p className="mt-2 whitespace-pre-line break-words text-[14.5px] leading-normal text-fg-2">{p.description}</p>}
            </div>

            <CoursePrices price={p.price} course={course} />

            {trial && (
              <section aria-label="Experimental" className="flex items-start gap-3 rounded-[16px] bg-mint-soft px-4 py-3">
                <Gift className="mt-0.5 size-[18px] shrink-0 text-mint-deep" strokeWidth={2.1} aria-hidden />
                <p className="min-w-0 text-[14.5px] font-semibold leading-snug text-ink">
                  {trialLabel(course.trialLessons)}
                  <span className="mt-0.5 block text-[13px] font-normal text-fg-2">{trialHint(course)}</span>
                </p>
              </section>
            )}

            {flex && (
              <section aria-label="Como são as aulas" className="flex items-start gap-3 rounded-[16px] bg-bone px-4 py-3.5">
                <CalendarDays className="mt-px size-[18px] shrink-0 text-ink" strokeWidth={2.1} aria-hidden />
                <p className="min-w-0 text-[14px] leading-snug text-fg">
                  {flex}.<span className="mt-1 block text-[13px] text-fg-2">{course.whoBooks === "SCHOOL" ? "Depois da matrícula, você diz quando pode e a escola marca." : "Você marca as aulas depois que a escola confirmar a matrícula."}</span>
                </p>
              </section>
            )}

            {classes.length > 0 && !flex && (
              <ClassPicker ref={listRef} classes={classes} value={klass?.id ?? null} today={slotDay(new Date(), 0, store.tz)} error={error} tries={tries} disabled={!p.available || !store.acceptingOrders} onChange={setPicked} />
            )}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
              <AskAboutItem product={p} label="Perguntar sobre este curso" />
              <ReportButton target="PRODUCT" id={p.id} label="Denunciar curso" className="hit relative justify-self-start text-[14px]! font-semibold! text-coral! [&>svg]:hidden" />
            </div>
          </div>
          <BarCard>{bar}</BarCard>
        </div>
      </div>
    </div>
  );
}

/** Um valor por linha, para ninguém somar a matrícula na mensalidade */
function CoursePrices({ price, course }: { price: number; course: Course }) {
  const [first, ...rest] = courseRows(price, course);
  return (
    <section aria-label="Valores">
      <dl className="rounded-[16px] border border-line px-4">
        <div className="flex items-baseline justify-between gap-3 py-3">
          <dt className="text-[14.5px] font-semibold text-ink">{first.label}</dt>
          <dd className="text-right text-[20px] font-semibold tabular-nums leading-tight text-ink">
            {first.value}
            {first.note && <span className="text-[13px] font-medium text-fg-2"> {first.note}</span>}
          </dd>
        </div>
        {rest.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between gap-3 border-t border-line py-2.5">
            <dt className="text-[14px] text-fg">{r.label}</dt>
            <dd className="text-right text-[14.5px] font-medium tabular-nums text-ink">
              {r.value}
              {r.note && <span className="text-[13px] font-normal text-fg-2"> {r.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 px-1 text-[13px] leading-snug text-fg-2">{PAY}</p>
    </section>
  );
}

function ClassPicker({
  ref,
  classes,
  value,
  today,
  error,
  tries,
  disabled,
  onChange,
}: {
  ref: React.Ref<HTMLElement>;
  classes: ClassView[];
  value: string | null;
  /** "AAAA-MM-DD" no relógio da escola */
  today: string;
  error: boolean;
  /** cada tentativa sem turma fala de novo no leitor de tela */
  tries: number;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const id = useId();
  const one = classes.length === 1;
  return (
    <section ref={ref} role="radiogroup" aria-labelledby={id} className="scroll-mt-1">
      <h3 id={id} className="text-[16px] font-semibold leading-tight text-ink">
        {one ? "Turma" : "Escolha a turma"}
      </h3>
      {error && (
        <p key={tries} role="alert" className="mt-1 text-[13px] font-semibold text-coral-deep">
          Toque na turma que você quer.
        </p>
      )}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2">
        {classes.map((k) => (
          <ClassCard key={k.id} klass={k} name={id} on={k.id === value} today={today} disabled={disabled} onPick={() => onChange(k.id)} />
        ))}
      </div>
    </section>
  );
}

function ClassCard({ klass: k, name, on, today, disabled, onPick }: { klass: ClassView; name: string; on: boolean; today: string; disabled: boolean; onPick: () => void }) {
  const full = isFull(k);
  const starts = classStarts(k.startsOn, today);
  const few = !full && k.seatsLeft <= 5;
  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-start gap-3 rounded-[16px] border px-4 py-3 transition-[border-color,box-shadow] has-focus-visible:ring-2 has-focus-visible:ring-ink",
        on ? "border-coral shadow-[inset_0_0_0_1px_var(--color-coral)]" : "border-line-2 [@media(hover:hover)]:hover:border-fg-3",
        disabled && "cursor-default",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[14.5px] font-semibold leading-snug text-ink">{k.name}</span>
        <span className="mt-1 flex items-start gap-1.5 text-[13.5px] leading-snug text-fg">
          <Clock className="mt-[2px] size-3.5 shrink-0 text-fg-2" strokeWidth={2.2} aria-hidden />
          <span className="min-w-0">{k.when}</span>
        </span>
        {k.teacher && (
          <span className="mt-0.5 flex items-start gap-1.5 text-[13.5px] leading-snug text-fg">
            <GraduationCap className="mt-[2px] size-3.5 shrink-0 text-fg-2" strokeWidth={2.2} aria-hidden />
            <span className="min-w-0 break-words">{k.teacher}</span>
          </span>
        )}
        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium leading-none">
          <span className={cn("rounded-full px-2 py-1", full ? "bg-sunken text-fg-2" : few ? "bg-coral-soft text-coral-deep" : "bg-mint-soft text-mint-deep")}>{seatsText(k.seatsLeft)}</span>
          {starts && <span className="text-fg-2">{starts}</span>}
          {full && <span className="text-fg-2">Dá para entrar na lista de espera</span>}
        </span>
      </span>
      <span className="relative mt-0.5 grid size-6 shrink-0 place-items-center">
        <input
          type="radio"
          name={name}
          checked={on}
          disabled={disabled}
          onChange={onPick}
          className="m-0 size-6 cursor-[inherit] appearance-none rounded-full bg-(--dot) shadow-[inset_0_0_0_1px_var(--dot-edge)] outline-none transition-colors duration-150 checked:bg-coral checked:shadow-none motion-reduce:transition-none"
        />
        {on && <Check aria-hidden className="pointer-events-none absolute size-3.5 text-white" strokeWidth={3.2} />}
      </span>
    </label>
  );
}
