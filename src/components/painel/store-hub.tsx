"use client";

import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import type { OpeningHours } from "@/lib/hours";
import { STORE_SECTIONS, type SectionSummary, type StoreSection } from "@/lib/store-sections";
import { cn } from "@/lib/utils";
import { SURFACE } from "./surface";

const GROUPS = [
  { id: "pagina", title: "Sua página" },
  { id: "rotina", title: "Como você atende" },
] as const;

// a semana do comércio começa na segunda
const WEEK = [
  [1, "S"],
  [2, "T"],
  [3, "Q"],
  [4, "Q"],
  [5, "S"],
  [6, "S"],
  [0, "D"],
] as const;

type Look = { name: string; logoUrl: string | null; coverUrl: string | null; color: string };

/**
 * "Minha loja": a lista de assuntos. Cada linha mostra a própria coisa, não só o nome dela: a
 * capa e o logo como o cliente vê, os dias em que a loja abre, a taxa que está valendo.
 */
export function StoreHub({
  sections,
  icons,
  summaries,
  wrong,
  look,
  hours,
  onOpen,
}: {
  sections: (typeof STORE_SECTIONS)[number][];
  icons: Record<StoreSection, LucideIcon>;
  summaries: Record<StoreSection, SectionSummary>;
  /** assuntos com erro na última tentativa de salvar */
  wrong: Set<StoreSection>;
  look: Look;
  hours: OpeningHours;
  onOpen: (id: StoreSection) => void;
}) {
  return (
    <>
      {GROUPS.map((g) => (
        <section key={g.id} className="grid gap-3" aria-labelledby={`grupo-${g.id}`}>
          <h2 id={`grupo-${g.id}`} className="px-1 text-[20px] font-bold tracking-[-0.025em] text-ink">
            {g.title}
          </h2>
          <ul className={cn(SURFACE, "overflow-hidden")}>
            {sections
              .filter((x) => x.group === g.id)
              // a capa abre o cartão
              .sort((a, b) => Number(b.id === "visual") - Number(a.id === "visual"))
              .map((x) => {
                const Icon = icons[x.id];
                const bad = wrong.has(x.id);
                const sum = summaries[x.id];
                const visual = x.id === "visual";
                return (
                  <li key={x.id} className="group/item">
                    <button
                      type="button"
                      id={`abrir-${x.id}`}
                      onClick={() => onOpen(x.id)}
                      className="group block w-full text-left outline-none transition-colors hover:bg-hover focus-visible:bg-hover active:bg-hover"
                    >
                      {/* a capa e o logo de verdade; o texto segue alinhado com as outras linhas */}
                      {visual && (
                        <span className="relative block" aria-hidden>
                          <StoreCover coverUrl={look.coverUrl} color={look.color} className="h-[132px] sm:h-[168px]" />
                          <span className="absolute bottom-3.5 left-4 rounded-full shadow-[0_4px_14px_rgb(0_0_0/.22)] ring-[3px] ring-white sm:left-5">
                            <StoreLogo name={look.name || "Loja"} logoUrl={look.logoUrl} color={look.color} size={60} />
                          </span>
                        </span>
                      )}
                      <span className="flex items-center gap-3.5 pl-4 sm:pl-5">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
                          <Icon className="size-[19px]" />
                        </span>
                        <span className="flex min-h-[70px] min-w-0 flex-1 items-center gap-3 border-line py-3 pr-4 group-[:not(:last-child)]/item:border-b sm:pr-5">
                          <span className="grid min-w-0 flex-1 gap-0.5">
                            <b className="text-[16px] font-semibold leading-tight tracking-[-0.01em] text-ink">{x.label}</b>
                            <span className={cn("line-clamp-2 text-[13.5px] leading-snug", bad ? "font-medium text-danger" : "text-fg-2")}>
                              {bad ? "Confira os campos deste assunto" : sum.text}
                            </span>
                            {x.id === "horarios" && !bad && !sum.todo && <WeekStrip hours={hours} />}
                          </span>
                          {(bad || sum.todo) && (
                            <span className={cn("size-2.5 shrink-0 rounded-full", bad ? "bg-coral" : "bg-amber")}>
                              <span className="sr-only">{bad ? "Com erro" : "Falta preencher"}</span>
                            </span>
                          )}
                          <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </>
  );
}

/** os sete dias; cheio = a loja abre (o texto acima já diz o mesmo para o leitor de tela) */
function WeekStrip({ hours }: { hours: OpeningHours }) {
  return (
    <span className="mt-2 flex gap-1" aria-hidden>
      {WEEK.map(([d, letter]) => (
        <i
          key={d}
          className={cn(
            "grid size-[23px] place-items-center rounded-full text-[11px] font-semibold not-italic leading-none",
            hours[String(d)]?.length ? "bg-ink text-on-ink" : "bg-sunken text-fg-3",
          )}
        >
          {letter}
        </i>
      ))}
    </span>
  );
}
