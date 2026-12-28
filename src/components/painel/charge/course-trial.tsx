"use client";

import { useState, type ReactNode } from "react";
import { CalendarCheck, CalendarClock, Check, ChevronDown, ChevronRight, MessageCircle, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { MAX_TRIAL_LESSONS, TRIAL_DAYS, type WhoBooks } from "@/lib/course";
import { trialFitWarning } from "@/lib/lesson-rules";
import type { LessonSchool } from "@/lib/queries/lesson-school";
import { sectionHref } from "@/lib/store-sections";
import { cn } from "@/lib/utils";
import { shortRules } from "../lessons/rules";
import { RulesWindow } from "../lessons/rules-form";
import { Stepper } from "../lessons/stepper";
import { WeeklyWindow } from "../lessons/weekly-board";
import type { CourseForm } from "./course";
import { Block, Pills, SwitchRow, Title, TwoWay } from "./ui";

type Props = { course: CourseForm; change: (o: Partial<CourseForm>) => void; /** null = loja sem dados de escola ainda */ school: LessonSchool | null };

/** 1, 2, 4 e 6: os pacotes que as escolas mais dão */
const QUICK = [1, 2, 4, 6].map((value) => ({ value, text: String(value) }));
const DAYS = [...TRIAL_DAYS.map((d) => ({ value: d as number, text: `${d} dias` })), { value: 0, text: "Sem prazo" }];

const WHO: readonly { value: WhoBooks; title: string; text: string; icon: ReactNode }[] = [
  { value: "SCHOOL", title: "O aluno diz quando pode", text: "O app monta as datas e você confirma com um toque.", icon: <MessageCircle /> },
  { value: "STUDENT", title: "O aluno marca", text: "Ele escolhe nos horários livres da agenda.", icon: <CalendarCheck /> },
];

const RowLink = ({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="group flex min-h-[56px] w-full items-center gap-3 border-t border-line pt-2 text-left">
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[17px]">{icon}</span>
    <span className="min-w-0 flex-1 leading-snug">
      <span className="block text-[14px] font-semibold text-ink">{title}</span>
      <span className="block text-[12.5px] text-fg-2">{text}</span>
    </span>
    <ChevronRight className="size-[18px] shrink-0 text-fg-3 group-hover:text-ink" aria-hidden />
  </button>
);

/** Aulas experimentais: quantas, até quando, e quem marca. O resto recolhido */
export function CourseTrial({ course: c, change, school: given }: Props) {
  // regras e horários fixos mudam na folha, sem sair do cadastro nem perder o que foi digitado
  const [school, setSchool] = useState(given);
  const [seen, setSeen] = useState(given);
  if (seen !== given) {
    setSeen(given);
    setSchool(given);
  }
  const [open, setOpen] = useState<"rules" | "weekly" | null>(null);
  const [more, setMore] = useState(!c.trialMissCounts);
  // acabou de escolher "O aluno marca": a conferência da agenda aparece uma vez
  const [check, setCheck] = useState(false);
  const flex = c.format === "FLEX";
  // dentro da turma, as datas são as da turma: ninguém marca nada
  const individual = flex || (c.trial && !c.trialInClass);
  const warning = c.trial && individual && school ? trialFitWarning(c, school.rules) : null;
  const fixed = school?.weekly.length ?? 0;

  return (
    <>
      <Block label="Aula experimental">
        <SwitchRow title="Aulas experimentais grátis" hint="Uma vez por aluno, antes da matrícula." on={c.trial} onChange={(trial) => change({ trial })} />
        {c.trial && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-3">
              <Title>Quantas aulas</Title>
              <Stepper label="Aulas experimentais" text={String(c.trialLessons)} less={c.trialLessons > 1 ? () => change({ trialLessons: c.trialLessons - 1 }) : null} more={c.trialLessons < MAX_TRIAL_LESSONS ? () => change({ trialLessons: c.trialLessons + 1 }) : null} />
              <Pills label="Quantidades comuns" options={QUICK} value={c.trialLessons} onPick={(trialLessons) => change({ trialLessons })} className="w-full [&>button]:flex-1" />
            </div>
            {c.trialLessons > 1 && (
              <div className="grid gap-2 border-t border-line pt-3">
                <Title hint="Conta a partir da primeira aula.">Prazo para usar</Title>
                <Pills label="Prazo para usar" options={DAYS} value={c.trialDays ?? 0} onPick={(d) => change({ trialDays: d ? (d as (typeof TRIAL_DAYS)[number]) : null })} />
              </div>
            )}
            {warning && (
              <p role="status" className="flex items-start gap-2 rounded-[14px] bg-coral-soft px-3 py-2.5 text-[13px] leading-snug text-coral-deep">
                <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> {warning}
              </p>
            )}
            {!flex && (
              <div className="grid gap-2 border-t border-line pt-3">
                <Title>Onde são</Title>
                <TwoWay
                  label="Onde são as aulas experimentais"
                  value={c.trialInClass}
                  onPick={(trialInClass) => change({ trialInClass })}
                  options={[
                    { value: true, text: "Junto da turma" },
                    { value: false, text: "Individual" },
                  ]}
                />
              </div>
            )}
            <div className="border-t border-line">
              <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="-mb-2 flex min-h-11 w-full items-center text-left text-[13.5px] font-semibold text-ink">
                Se o aluno faltar <span className="ml-1.5 font-normal text-fg-2">{c.trialMissCounts ? "gasta a aula" : "a aula volta"}</span>
                <ChevronDown className={cn("ml-auto size-4 text-fg-3 transition-transform", more && "rotate-180")} aria-hidden />
              </button>
              {more && (
                <TwoWay
                  label="Se o aluno faltar"
                  value={c.trialMissCounts}
                  onPick={(trialMissCounts) => change({ trialMissCounts })}
                  options={[
                    { value: true, text: "Gasta a aula" },
                    { value: false, text: "A aula volta" },
                  ]}
                />
              )}
            </div>
          </>
        )}
      </Block>

      {individual && (
        <Block label="Quem marca as aulas?">
          <Title>Quem marca as aulas?</Title>
          <div role="radiogroup" aria-label="Quem marca as aulas?" className="grid gap-2">
            {WHO.map((w) => {
              const on = w.value === c.whoBooks;
              return (
                <button
                  key={w.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (!on) setCheck(w.value === "STUDENT");
                    change({ whoBooks: w.value });
                  }}
                  className={cn("flex items-center gap-3 rounded-[18px] border-[1.5px] p-3 text-left transition-colors", on ? "border-ink" : "border-line-2 hover:border-fg-3")}
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", on ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>{w.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold leading-tight text-ink">{w.title}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{w.text}</span>
                  </span>
                  <span aria-hidden className={cn("grid size-[22px] shrink-0 place-items-center rounded-full border-2", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-transparent")}>
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                </button>
              );
            })}
          </div>

          {school && !school.agendaOn && (
            <p className="rounded-[14px] bg-sunken px-3 py-2.5 text-[13px] leading-snug text-fg">
              {c.whoBooks === "STUDENT" ? "O aluno ainda não consegue marcar: " : "Para o app sugerir as datas, "}
              <a href={sectionHref("servico")} target="_blank" className="font-semibold text-ink underline underline-offset-4">
                ligue o horário marcado
              </a>
              .
            </p>
          )}
          {school?.agendaOn && c.whoBooks === "STUDENT" && (
            <p className="px-1 text-[13px] leading-snug text-fg-2">
              {school.auto ? "O pedido já entra confirmado." : "Você confirma cada pedido. "}
              {!school.auto && (
                <a href={sectionHref("servico")} target="_blank" className="font-semibold text-ink underline underline-offset-4">
                  Confirmar sozinho
                </a>
              )}
            </p>
          )}
          {school?.agendaOn && check && (
            <div role="group" aria-label="Conferir a agenda" className="grid gap-3 rounded-[18px] bg-sunken p-3.5">
              <p className="text-[14px] font-semibold leading-snug text-ink">
                Suas aulas de fora do app estão na agenda?
                <span className="mt-0.5 block text-[12.5px] font-normal text-fg-2">Sem elas, alguém pode marcar em cima.</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setOpen("weekly")} className="h-11 whitespace-nowrap rounded-full bg-ink px-3.5 text-[14px] font-semibold text-on-ink hover:opacity-90 max-sm:flex-1">
                  Colocar aulas
                </button>
                <button type="button" onClick={() => setCheck(false)} className="h-11 rounded-full border-[1.5px] border-line-2 bg-card px-4 text-[14px] font-semibold text-ink hover:border-ink max-sm:flex-1">
                  Já estão
                </button>
              </div>
            </div>
          )}
          {school && (
            <>
              <RowLink icon={<CalendarClock />} title="Ocupado toda semana" text={fixed ? `${fixed} ${fixed === 1 ? "horário fixo" : "horários fixos"}` : "Nenhum horário fixo"} onClick={() => setOpen("weekly")} />
              <RowLink icon={<SlidersHorizontal />} title="Regras das aulas" text={shortRules(school.rules)} onClick={() => setOpen("rules")} />
            </>
          )}
        </Block>
      )}

      {school && open === "rules" && <RulesWindow initial={school.rules} onClose={() => setOpen(null)} onSaved={(rules) => setSchool({ ...school, rules })} />}
      {school && open === "weekly" && (
        <WeeklyWindow
          school={school}
          onClose={() => {
            setOpen(null);
            if (school.weekly.length) setCheck(false);
          }}
          onChange={(weekly) => setSchool((s) => s && { ...s, weekly })}
        />
      )}
    </>
  );
}
