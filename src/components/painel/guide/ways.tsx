"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BadgePercent, Bike, CalendarDays, Camera, Car, ChevronRight, CirclePlus, Clock, GraduationCap, Images, MessageCircle, ScanText } from "lucide-react";
import { serviceKindLabel, type ServiceKind } from "@/lib/service-kinds";
import { STEP_INFO, type ShownStep } from "@/lib/store-guide/steps";
import type { GuideLead, GuidePlan, GuideStepId, GuideWork } from "@/lib/store-guide/types";
import { fitShots, keepWorkDraft } from "@/lib/store-guide/work-draft";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";
import { quietOnPage } from "./parts";
import { Shots } from "./shots";

/* O que não é item: o caminho principal, as ideias de foto e os outros passos, cada um com a porta da tela certa */

const ICON: Record<GuideStepId, ReactNode> = {
  works: <Images />,
  agenda: <CalendarDays />,
  course: <GraduationCap />,
  vehicles: <Car />,
  "read-menu": <ScanText />,
  "on-request": <MessageCircle />,
  delivery: <Bike />,
  hours: <Clock />,
  addons: <CirclePlus />,
  deals: <BadgePercent />,
};

const LEAD: Record<Exclude<GuideLead, "items">, string> = {
  works: "Comece pelas fotos do seu trabalho",
  course: "Cadastre como curso, com mensalidade",
  vehicles: "Mostre um veículo por vez",
  "on-request": "Venda sob consulta",
};

/** O caminho principal quando ele não é um item: o cartão que mais chama na tela */
export function LeadCard({ step }: { step: ShownStep }) {
  return (
    <section aria-labelledby="guia-caminho" className="grid grid-cols-[minmax(0,1fr)] gap-5 rounded-[28px] bg-ink p-5 text-on-ink sm:p-6">
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-on-ink/15 [&_svg]:size-[22px]">
          {ICON[step.id]}
        </span>
        <div className="min-w-0 pt-0.5">
          <h2 id="guia-caminho" className="text-[21px] font-bold leading-tight tracking-[-0.02em]">
            {LEAD[step.id as keyof typeof LEAD] ?? step.label}
          </h2>
          {step.why && <p className="mt-1.5 text-pretty text-[15px] leading-snug opacity-80 [overflow-wrap:anywhere]">{step.why}</p>}
        </div>
      </div>
      <Link href={step.href} className="inline-flex h-12 items-center justify-center rounded-full bg-on-ink px-5 text-[15px] font-semibold text-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] sm:justify-self-start">
        {step.label}
      </Link>
    </section>
  );
}

/** Curso e agenda precisam do atendimento de serviço: o botão liga, e só então a porta certa aparece */
export function ServiceCard({ id, kind, course, onTurnOn }: { id: string; kind: ServiceKind; course: boolean; onTurnOn: () => void }) {
  return (
    <section aria-labelledby="guia-ligar" className="grid grid-cols-[minmax(0,1fr)] gap-5 rounded-[28px] bg-ink p-5 text-on-ink sm:p-6">
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-on-ink/15 [&_svg]:size-[22px]">
          {ICON[course ? "course" : "agenda"]}
        </span>
        <div className="min-w-0 pt-0.5">
          <h2 id="guia-ligar" className="text-[21px] font-bold leading-tight tracking-[-0.02em]">
            {course ? "Para cobrar mensalidade, ligue o serviço" : "Para usar a agenda, ligue o serviço"}
          </h2>
          <p className="mt-1.5 text-pretty text-[15px] leading-snug opacity-80 [overflow-wrap:anywhere]">
            {course ? "Depois disso, o cadastro do curso aparece aqui." : "Depois disso, a agenda aparece aqui."} Vale para a loja toda, no ramo {serviceKindLabel(kind)}.
          </p>
        </div>
      </div>
      <button id={id} type="button" onClick={onTurnOn} className="inline-flex h-12 items-center justify-center rounded-full bg-on-ink px-5 text-[15px] font-semibold text-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] sm:justify-self-start">
        Ligar atendimento de serviço
      </button>
    </section>
  );
}

/** Um trabalho para mostrar: a dica, as fotos para tirar e a porta do cadastro, que já abre preenchido */
function Work({ work: w }: { work: GuideWork }) {
  const shots = fitShots(w.kind, w.shots);
  return (
    <li className="flex items-start gap-3.5 py-4">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-sunken text-ink">
        {w.kind === "BEFORE_AFTER" ? (
          <span className="grid h-6 w-7 grid-cols-2 gap-[3px]">
            <i className="rounded-l-[5px] border-[1.5px] border-current" />
            <i className="rounded-r-[5px] bg-current" />
          </span>
        ) : (
          <Camera className="size-5" />
        )}
      </span>
      <div className="min-w-0 flex-1 leading-snug">
        <p className="text-[15.5px] font-semibold text-ink [overflow-wrap:anywhere]">{w.title}</p>
        <p className="mt-0.5 text-pretty text-[14px] text-fg-2 [overflow-wrap:anywhere]">
          {w.kind === "BEFORE_AFTER" && <span className="font-semibold text-ink">Antes e depois. </span>}
          {w.tip}
        </p>
        {shots.length > 0 && <Shots shots={shots} className="mt-3" />}
        <Link href={STEP_INFO.works.href} onClick={() => keepWorkDraft(w)} aria-label={`Mostrar este trabalho: ${w.title}`} className={cn(quietOnPage, "mt-3")}>
          Mostrar este trabalho
        </Link>
      </div>
    </li>
  );
}

/** Ideias do que fotografar, com a dica de cada uma */
export function WorksCard({ plan }: { plan: GuidePlan }) {
  const why = plan.steps.find((s) => s.id === "works")?.why;
  return (
    <section aria-labelledby="guia-trabalhos" className={cn(SURFACE, "px-5 pb-1.5 pt-5 sm:px-6 sm:pt-6")}>
      <h2 id="guia-trabalhos" className="text-[19px] font-bold leading-tight tracking-[-0.02em] text-ink">
        Mostre o seu trabalho em fotos
      </h2>
      {why && <p className="mt-1.5 text-pretty text-[14.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{why}</p>}
      <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] divide-y divide-line">
        {plan.works.map((w) => (
          <Work key={w.title} work={w} />
        ))}
      </ul>
    </section>
  );
}

/** Os outros passos, em linhas */
export function StepList({ steps, title }: { steps: readonly ShownStep[]; title: string }) {
  if (!steps.length) return null;
  return (
    <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <h2 className="px-1 text-[14px] font-medium tracking-normal text-fg-2">{title}</h2>
      <ul className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] divide-y divide-line overflow-hidden")}>
        {steps.map((s) => (
          <li key={s.id}>
            <Link href={s.href} className="flex min-h-[68px] items-center gap-3.5 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[18px]">
                {ICON[s.id]}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block text-[15.5px] font-semibold text-ink">{s.label}</span>
                {s.why && <span className="mt-0.5 block text-pretty text-[14px] text-fg-2 [overflow-wrap:anywhere]">{s.why}</span>}
              </span>
              <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
