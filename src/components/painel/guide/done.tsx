"use client";

import Link from "next/link";
import type { Ref } from "react";
import { Check } from "lucide-react";
import { itemsText } from "@/lib/addons";
import { STEP_INFO, type StepsContext } from "@/lib/store-guide/steps";
import type { GuidePlan } from "@/lib/store-guide/types";
import { cn } from "@/lib/utils";
import { dark, line } from "../addons/window";
import { SURFACE } from "../surface";
import { planSteps } from "./guide-state";
import { quietOnPage } from "./parts";
import { StepList, WorksCard } from "./ways";

const listed = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? ""));

/** Pronto: o que entrou, o que ficou de fora e por onde seguir */
export function DoneView({ saved: { added, skipped }, plan, place, publicHref, top, onAgain, noWorks = false, counted = false }: { saved: { added: number; skipped: readonly string[] }; plan: GuidePlan; place: StepsContext; /** página da loja; null = ainda fora do ar */ publicHref: string | null; top?: Ref<HTMLHeadingElement>; onAgain: () => void; /** a página da loja ainda não mostra nenhum trabalho (é a revisão da loja que sabe) */ noWorks?: boolean; /** roupa: entrou 1 unidade de cada tamanho */ counted?: boolean }) {
  const { lead, rest } = planSteps(plan, place);
  const works = plan.works.length > 0;
  // curso sem o serviço ligado abriria uma tela sem mensalidade
  const steps = [...(lead && !(lead.id === "works" && works) && !(lead.id === "course" && !place.service) ? [lead] : []), ...rest];
  const show = noWorks && !works && !steps.some((x) => x.id === "works");
  const many = skipped.length > 1;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 motion-safe:animate-fade-up sm:gap-6">
      <section className={cn(SURFACE, "grid justify-items-center gap-2 px-5 pb-5 pt-9 text-center sm:px-8 sm:pb-8 sm:pt-12")}>
        <span aria-hidden className="grid size-16 place-items-center rounded-full bg-mint-soft text-mint-deep">
          <Check className="size-8" strokeWidth={2.6} />
        </span>
        <h1 ref={top} tabIndex={-1} className="mt-3 text-[28px] font-bold leading-[1.08] tracking-[-0.03em] text-ink outline-none sm:text-[34px]">
          {added ? `${itemsText(added)} na loja` : many ? "Eles já estavam na loja" : "Ele já estava na loja"}
        </h1>
        <p className="max-w-[420px] text-pretty text-[15.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
          {added ? `${counted ? "Cada tamanho entrou com 1 unidade. Tem mais? Mude em Produtos. " : ""}Agora coloque as fotos, para o cliente ver como é.` : "Nada mudou nos itens que você já tem."}
        </p>
        {added > 0 && skipped.length > 0 && (
          <p className="max-w-[420px] text-pretty text-[14.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
            <b className="font-semibold text-ink">{listed(skipped)}</b> {many ? "já estavam na loja e ficaram como estavam." : "já estava na loja e ficou como estava."}
          </p>
        )}
        <div className="mt-4 grid w-full max-w-[420px] gap-2.5 sm:flex sm:justify-center">
          <Link href={added ? "/painel/produtos?filtro=semfoto" : "/painel/produtos"} className={dark}>
            {added ? "Colocar as fotos" : "Ver meus produtos"}
          </Link>
          {publicHref && (
            <Link href={publicHref} className={line}>
              Ver a minha loja
            </Link>
          )}
        </div>
      </section>
      {works && <WorksCard plan={plan} />}
      <StepList steps={show ? [{ ...STEP_INFO.works, id: "works" }, ...steps] : steps} title="Próximos passos" />
      <button type="button" onClick={onAgain} className={cn(quietOnPage, "justify-self-center")}>
        Contar outra coisa
      </button>
    </div>
  );
}
