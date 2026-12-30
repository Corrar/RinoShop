"use client";

import type { Ref } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import type { ChargeTrade } from "@/lib/charge-mode";
import { serviceKindLabel } from "@/lib/service-kinds";
import { MAX_ANSWER } from "@/lib/store-guide/limits";
import { PRIVATE_NOTE } from "@/lib/store-guide/private";
import { entersCounted } from "@/lib/store-guide/pieces";
import type { CraftScreen } from "@/lib/store-guide/trade";
import type { StepsContext } from "@/lib/store-guide/steps";
import type { GuideItem, GuidePlan } from "@/lib/store-guide/types";
import { cn } from "@/lib/utils";
import { SwitchRow } from "../charge/ui";
import { SURFACE } from "../surface";
import { AskBox } from "./ask-box";
import { changeExample } from "./guide-examples";
import { allAnswered, asksOpen, isLost, pickedItems, planSteps, serviceFirst, talkFull, type GuideState, type ItemEdit, type ItemErrors } from "./guide-state";
import { ItemRow } from "./item-row";
import { quietOnPage } from "./parts";
import { Questions, TapQuestion } from "./questions";
import { LeadCard, ServiceCard, StepList, WorksCard } from "./ways";

export const SERVICE_ID = "guia-servico";

/** A sugestão: o que entendi, o que falta saber, o caminho e os itens prontos para completar */
export function PlanView({
  s,
  plan,
  trade: own,
  place,
  errors,
  round,
  busy,
  top,
  onState,
  onTouch,
  onService,
  onTurnOn,
  onAsk,
  onAnswered,
  onChange,
  onTap,
  craft,
  onBack,
  onRebuild,
}: {
  s: GuideState;
  plan: GuidePlan;
  /** ramo da loja hoje */
  trade: ChargeTrade;
  /** o que a loja já tem: decide os passos que servem */
  place: StepsContext;
  errors: ItemErrors;
  /** muda a cada sugestão: os campos recomeçam do que ficou guardado */
  round: number;
  /** refazendo ou gravando: nada aqui responde */
  busy: boolean;
  /** o título: recebe o foco quando a sugestão chega */
  top?: Ref<HTMLHeadingElement>;
  onState: (change: (s: GuideState) => Partial<GuideState>) => void;
  /** a pessoa mexeu neste campo: o erro dele sai */
  onTouch?: (item: string, key: string) => void;
  onService?: (on: boolean) => void;
  /** liga o atendimento de serviço já, sem gravar item */
  onTurnOn?: () => void;
  /** manda as respostas e o pedido de mudança */
  onAsk: () => void;
  /** tocou na última resposta que faltava: já vale */
  onAnswered?: (replies: GuideState["replies"]) => void;
  /** o preço que ela escreveu para um item que a loja já tem */
  onChange?: (item: GuideItem) => void;
  /** respondeu a pergunta da profissão num toque */
  onTap?: (id: string, option: string) => void;
  /** o que é da profissão da loja */
  craft?: CraftScreen | null;
  onBack: () => void;
  /** só com a IA ligada: sem ela, montar de novo dá no mesmo */
  onRebuild?: () => void;
}) {
  const rules = plan.source === "rules";
  const { lead, rest } = planSteps(plan, place);
  // ligar o serviço vem antes do botão do curso, que sem isso abriria uma tela sem mensalidade
  const turnOn = serviceFirst(plan, place);
  const serviceCard = turnOn && plan.asService && <ServiceCard id={SERVICE_ID} kind={plan.asService} course={plan.lead === "course"} onTurnOn={() => onTurnOn?.()} />;
  const worksFirst = lead?.id === "works" && plan.works.length > 0;
  // os itens foram montados para serviço: é assim que o cliente os vê com a chave ligada
  const trade = (s.asService && plan.asService) || own;
  const full = talkFull(s);
  const asking = asksOpen(s);
  const tap = plan.asks.length === 1 && /^(?:oficio|valor)-/.test(plan.asks[0].id) ? plan.asks[0] : null;
  // sem a IA e sem entender: indicar um caminho seria chute, então só a pergunta
  const lost = isLost(s);

  const edit = (id: string, patch: Partial<ItemEdit>) => {
    const was = s.edits[id];
    if (patch.name !== undefined || patch.on !== undefined) onTouch?.(id, "name");
    for (const [k, v] of Object.entries(patch.answers ?? {})) if (was.answers[k] !== v) onTouch?.(id, k);
    onState((now) => ({ edits: { ...now.edits, [id]: { ...now.edits[id], ...patch } } }));
  };

  return (
    <div inert={busy} className={cn("grid grid-cols-[minmax(0,1fr)] gap-5 transition-opacity duration-300 sm:gap-6", busy && "opacity-45")}>
      <header className="grid grid-cols-[minmax(0,1fr)] gap-3 motion-safe:animate-fade-up">
        <button type="button" onClick={onBack} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 justify-self-start px-1 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> Contar de novo
        </button>
        <div className="max-w-[680px]">
          <p className="text-[13.5px] font-medium text-fg-2">{rules ? "Assistente" : "O que entendi"}</p>
          {/* o negócio da pessoa vira o título da tela */}
          <h1 ref={top} tabIndex={-1} className={cn("mt-1 font-bold tracking-[-0.03em] text-ink outline-none [overflow-wrap:anywhere]", plan.heard.length > 100 ? "text-[21px] leading-[1.2] sm:text-[27px]" : "text-[26px] leading-[1.12] sm:text-[34px]")}>
            {plan.heard}
          </h1>
          <p className="mt-3 whitespace-pre-line text-pretty text-[16px] leading-relaxed text-fg [overflow-wrap:anywhere]">{plan.advice}</p>
          {rules && !lost && onRebuild && (
            <button type="button" onClick={onRebuild} className={cn(quietOnPage, "mt-3.5")}>
              <RotateCcw aria-hidden /> Montar de novo
            </button>
          )}
        </div>
      </header>

      {asking && tap && <TapQuestion ask={tap} onPick={(o) => onTap?.(tap.id, o)} onSkip={() => onState(() => ({ skipAsks: true, replies: {} }))} />}
      {asking && !tap && (
        <Questions
          asks={plan.asks}
          replies={s.replies}
          onReply={(id, r) => {
            const replies = { ...Object.fromEntries(Object.entries(s.replies).filter(([k]) => k !== id)), ...(r ? { [id]: r } : {}) };
            onState(() => ({ replies }));
            if (allAnswered(s, replies)) onAnswered?.(replies);
          }}
          onAsk={onAsk}
          onSkip={() => onState(() => ({ skipAsks: true, replies: {} }))}
        />
      )}

      {lead && !lost && (worksFirst ? <WorksCard plan={plan} /> : lead.id === "course" && turnOn ? serviceCard : <LeadCard step={lead} />)}

      {plan.items.length > 0 && (
        <section aria-labelledby="guia-itens" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
          <div className="px-1">
            <h2 id="guia-itens" className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
              {lead ? "E os seus itens" : "Seus itens"}
            </h2>
            {plan.items.some((i) => !i.exists) && <p className="mt-1 text-[14px] leading-snug text-fg-2">Toque no nome se quiser mudar.{pickedItems(s).some((i) => entersCounted(i, trade)) && " Cada tamanho entra com 1 unidade."}</p>}
          </div>
          <ul className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] divide-y divide-line px-4 sm:px-6")}>
            {plan.items.map((i) => (
              <ItemRow key={`${round}-${i.id}`} item={i} edit={s.edits[i.id]} trade={trade} errors={errors[i.id] ?? {}} onEdit={(patch) => edit(i.id, patch)} onChange={() => onChange?.(i)} />
            ))}
          </ul>
        </section>
      )}

      {plan.asService && !place.service && !turnOn && plan.items.length > 0 && (
        <section aria-label="Atendimento de serviço" className={cn(SURFACE, "p-5")}>
          <SwitchRow
            title="Ligar atendimento de serviço"
            hint={`O cliente escolhe o serviço e diz o melhor dia e horário. Vale para a loja toda, no ramo ${serviceKindLabel(plan.asService)}.`}
            id={SERVICE_ID}
            on={s.asService}
            onChange={(on) => onService?.(on)}
          />
        </section>
      )}

      {!lost && lead?.id !== "course" && serviceCard}
      {!worksFirst && plan.works.length > 0 && <WorksCard plan={plan} />}
      {!lost && <StepList steps={rest} title={lead || plan.items.length ? "Também ajuda" : "Por onde começar"} />}

      {full ? (
        <p className="px-1 text-[14px] leading-snug text-fg-2">Para mudar mais, toque em Contar de novo.</p>
      ) : (
        <AskBox id="guia-mudar" label="Mudar alguma coisa ou perguntar" value={s.change} max={MAX_ANSWER} placeholder={craft?.change ? `Ex.: ${craft.change}` : changeExample(own, place)} button="Enviar" note={place.discreet ? PRIVATE_NOTE : undefined} onChange={(change) => onState(() => ({ change }))} onSend={onAsk} />
      )}
    </div>
  );
}
