import Link from "next/link";
import type { DeskDay } from "@/lib/courier/queries-store";
import { cn } from "@/lib/utils";
import { pillInk, pillLine, RiderPhoto } from "./ui";

/** Quem ainda falta conferir na porta, no painel do dono e no balcão (`slug`: página da equipe). Quem já foi conferido aparece em Quem leva */
export function DoorStrip({ days, slug, className }: { days: DeskDay[]; slug?: string; className?: string }) {
  const waiting = days.filter((d) => !d.ok);
  if (!waiting.length) return null;
  return (
    <ul aria-label="Motoboys de hoje" className={cn("grid gap-2", className)}>
      {waiting.map((d) => (
        <li key={d.dayId} className={cn("flex items-center gap-3 rounded-[20px] p-3", d.arrived ? "bg-amber-soft" : "bg-card shadow-float")}>
          <RiderPhoto name={d.name} photo={d.photo} size={40} />
          <p className="min-w-0 flex-1 text-[14.5px] font-semibold leading-tight text-ink">
            {d.arrived ? `${d.name} chegou.` : d.name}
            <span className="mt-0.5 block text-[12.5px] font-normal text-fg-2">{d.when.replace(/^[^,]+, \d\d\/\d\d, d/, "D")}</span>
          </p>
          <Link href={slug ? `/equipe/${slug}?porta=${d.dayId}` : `/painel/motoboys/porta/${d.dayId}`} className={cn(d.arrived ? pillInk : pillLine, "shrink-0")}>Conferir na porta</Link>
        </li>
      ))}
    </ul>
  );
}
