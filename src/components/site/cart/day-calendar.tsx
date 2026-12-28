"use client";

import { useState } from "react";
import { MonthGrid } from "@/components/agenda/month-grid";
import { cn } from "@/lib/utils";

/** `label`: o que o leitor de tela diz depois da data ("3 horários livres") */
export type CalendarDay = { day: string; free: boolean; label?: string };

/** ponto do dia com vaga: verde (tom "folha") */
const FREE = [3] as const;

/**
 * O calendário de quem marca: dia com vaga em destaque e com ponto; sem vaga, passado ou fora do que a loja mandou, apagado.
 * Depois do toque no dia vira a semana, para os horários subirem. `folds` false: o mês fica sempre aberto (computador).
 */
export function DayCalendar({
  label,
  days,
  day,
  onDay,
  today,
  folds = true,
  startFolded = false,
  className,
}: {
  label: string;
  days: readonly CalendarDay[];
  day: string | null;
  onDay: (day: string) => void;
  today: string;
  folds?: boolean;
  startFolded?: boolean;
  className?: string;
}) {
  const [folded, setFolded] = useState(startFolded);
  // para onde as setas levaram; vale até a escolha mudar (outro toque, "Primeiro horário livre", outra profissional)
  const [moved, setMoved] = useState<{ to: string; from: string | null } | null>(null);
  const [seen, setSeen] = useState(day);
  if (seen !== day) {
    setSeen(day);
    if (day) setFolded(true);
  }
  const free = days.filter((d) => d.free);
  // o dia escolhido lotou: a pessoa precisa ver os outros
  const lost = day !== null && !free.some((d) => d.day === day);
  const view = moved && moved.from === day ? moved.to : (day ?? free[0]?.day ?? today);
  const byDay = new Map(days.map((d) => [d.day, d]));
  return (
    <MonthGrid
      label={label}
      value={day}
      onPick={(d) => {
        setFolded(true);
        onDay(d);
      }}
      view={view}
      onView={(to) => setMoved({ to, from: day })}
      today={today}
      min={today}
      max={days.at(-1)?.day ?? today}
      collapsed={folds && folded && !lost}
      onCollapsed={folds && !lost ? setFolded : undefined}
      dayInfo={(d) => {
        const it = byDay.get(d);
        return it?.free ? { marks: FREE, label: it.label } : { off: true, label: "sem horário livre" };
      }}
      className={cn("rounded-[24px] bg-card px-2 pb-2 pt-1.5 shadow-float ring-1 ring-line", className)}
    />
  );
}
