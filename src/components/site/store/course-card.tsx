import { cn } from "@/lib/utils";
import type { StoreCourse } from "@/lib/courses-server";
import { courseFees, courseMonthly, courseSeats, trialLabel, trialOffered } from "./course-text";

/** Valor do curso no cartão da loja: por mês, com matrícula e material à parte e as vagas quando estão acabando */
export function CourseCardPrice({ price, offer }: { price: number; offer: StoreCourse }) {
  const fees = courseFees(offer.course);
  const seats = courseSeats(offer);
  return (
    <span className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
      <b className="text-[14px] font-semibold tabular-nums text-ink sm:text-[15px]">{courseMonthly(price)}</b>
      {fees && <span className="text-[12px] leading-snug tabular-nums text-fg-2 sm:text-[12.5px]">{fees}</span>}
      {trialOffered(offer) && <span className="text-[12px] font-semibold leading-snug text-mint-deep sm:text-[12.5px]">{trialLabel(offer.course.trialLessons)}</span>}
      {seats && <span className={cn("text-[12px] font-semibold leading-snug sm:text-[12.5px]", seats.full ? "text-fg-2" : "text-coral")}>{seats.text}</span>}
    </span>
  );
}
