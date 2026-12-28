"use client";

import { CalendarCheck, Check, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/field";
import { MAX_LESSONS_MONTH, MAX_MONTHS, type Course } from "@/lib/course";
import type { LessonSchool } from "@/lib/queries/lesson-school";
import { cn } from "@/lib/utils";
import { COURSE_FIELD, LESSON_CHOICES, wholeNumber, type CourseForm } from "./course";
import { PRICE } from "./form";
import { CourseTrial } from "./course-trial";
import { Block, Pills, Price, Title, Wrong } from "./ui";

type Props = {
  course: CourseForm;
  change: (o: Partial<CourseForm>) => void;
  err: (key: string) => string | undefined;
  school: LessonSchool | null;
  /** preço para o servidor conferir, como nos outros jeitos */
  wire: string;
};

const FORMATS: readonly { value: Course["format"]; title: string; text: string; icon: ReactNode }[] = [
  { value: "CLASS", title: "Em turmas", text: "Dias e horário fixos, com número de vagas.", icon: <Users /> },
  { value: "FLEX", title: "Individuais", text: "Cada aluno tem os seus dias e horários.", icon: <CalendarCheck /> },
];

/** Uma linha da lista: o que é à esquerda, o campo à direita */
const Row = ({ children, field, error, errorId }: { children: ReactNode; field: ReactNode; error?: string; errorId?: string }) => (
  <div className="grid gap-1.5 border-t border-line pt-3 first-of-type:border-0 first-of-type:pt-0">
    <div className="flex items-center gap-2.5">
      <div className="min-w-0 flex-1">{children}</div>
      {field}
    </div>
    <Wrong id={errorId}>{error}</Wrong>
  </div>
);

const Count = ({ id, name, value, max, onChange, wrong, placeholder }: { id: string; name: string; value: string; max: number; onChange: (v: string) => void; wrong?: boolean; placeholder?: string }) => (
  <Input id={id} name={name} inputMode="numeric" autoComplete="off" maxLength={3} value={value} placeholder={placeholder} onChange={(e) => onChange(wholeNumber(e.target.value, max))} aria-invalid={wrong ? true : undefined} className="w-24! shrink-0 text-center" />
);

/** O cadastro de curso: valores, como são as aulas e aula experimental */
export function CourseFields({ course: c, change, err, wire, school }: Props) {
  const fee = (key: "enrollFee" | "material", title: string, hint: string) => (
    <Row error={err(COURSE_FIELD[key])} field={<Price id={key} name={COURSE_FIELD[key]} value={c[key]} onChange={(v) => change({ [key]: v })} wrong={Boolean(err(COURSE_FIELD[key]))} className="w-[130px]" />}>
      <Title htmlFor={key} extra="(opcional)" hint={hint}>
        {title}
      </Title>
    </Row>
  );
  return (
    <>
      <Block label="Valores do curso">
        <input type="hidden" name="charge" value={wire} />
        <Row error={err(PRICE)} field={<Price id="price" name={PRICE} value={c.price} onChange={(price) => change({ price })} wrong={Boolean(err(PRICE))} className="w-[130px]" />}>
          <Title htmlFor="price" hint="A mensalidade do aluno.">
            Valor por mês
          </Title>
        </Row>
        {fee("enrollFee", "Matrícula", "Paga uma vez, ao entrar.")}
        {fee("material", "Material", "Livro, apostila ou instrumento.")}
        <p className="rounded-[14px] bg-sunken px-3 py-2.5 text-[12.5px] leading-snug text-fg">O app mostra os valores, mas não cobra. O aluno paga direto a você.</p>
      </Block>

      <Block label="Como são as aulas?">
        <Title>Como são as aulas?</Title>
        <div role="radiogroup" aria-label="Como são as aulas?" className="grid gap-2">
          {FORMATS.map((f) => {
            const on = f.value === c.format;
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => change({ format: f.value })}
                className={cn("flex items-center gap-3 rounded-[18px] border-[1.5px] p-3 text-left transition-colors", on ? "border-ink" : "border-line-2 hover:border-fg-3")}
              >
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", on ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>{f.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold leading-tight text-ink">{f.title}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{f.text}</span>
                </span>
                <span aria-hidden className={cn("grid size-[22px] shrink-0 place-items-center rounded-full border-2", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-transparent")}>
                  <Check className="size-3" strokeWidth={3} />
                </span>
              </button>
            );
          })}
        </div>
        {c.format === "CLASS" ? (
          <p className="text-[12.5px] leading-snug text-fg-2">Depois de salvar, você cadastra as turmas: dias, horário e vagas.</p>
        ) : (
          <>
            <Row
              error={err(COURSE_FIELD.lessonsMonth)}
              field={<Count id="lessonsMonth" name={COURSE_FIELD.lessonsMonth} value={c.lessonsMonth} max={MAX_LESSONS_MONTH} onChange={(lessonsMonth) => change({ lessonsMonth })} wrong={Boolean(err(COURSE_FIELD.lessonsMonth))} />}
            >
              <Title htmlFor="lessonsMonth" hint="Uma por semana são 4.">
                Aulas por mês
              </Title>
            </Row>
            <div className="grid gap-2 border-t border-line pt-3">
              <Title>Duração de cada aula</Title>
              <Pills label="Duração de cada aula" options={LESSON_CHOICES} value={c.lessonMin} onPick={(lessonMin) => change({ lessonMin })} />
            </div>
          </>
        )}
        <Row field={<Count id="courseMonths" name="course:meses" value={c.months} max={MAX_MONTHS} onChange={(months) => change({ months })} placeholder="Livre" />}>
          <Title htmlFor="courseMonths" extra="(opcional)" hint="Em meses. Em branco, não tem prazo.">
            Duração do curso
          </Title>
        </Row>
      </Block>

      <CourseTrial course={c} change={change} school={school} />
    </>
  );
}
