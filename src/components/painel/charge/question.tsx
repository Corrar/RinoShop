"use client";

import { ArrowLeft, Check, ChevronRight, Sparkles } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import type { ChargeTrade } from "@/lib/charge-mode";
import type { ModeHint } from "@/lib/item-check/suggest";
import { NO_MONTH_WAYS, type MonthWays } from "@/lib/trade-fill";
import type { PackId } from "@/lib/trade-packs";
import { cn } from "@/lib/utils";
import { GuideLink } from "../guide-invite";
import { Starters } from "./starters";
import { helpSteps, wayName, wayOptions, type Way } from "./course";
import { isGoods } from "./form";
import { MODE_ICON } from "./ui";

/** Seta redonda e título: nas telas do cadastro a seta volta uma etapa. `data-step`: recebe o foco quando a tela troca */
export function StepHeader({ title, sub, onBack, as: Tag = "h1" }: { title: string; sub?: string; /** sem função: sai para a lista */ onBack?: () => void; as?: "h1" | "h2" }) {
  const round = "hit relative grid size-9 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float [&_svg]:size-[18px]";
  return (
    <header className="flex items-start gap-3">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Voltar" className={round}>
          <ArrowLeft />
        </button>
      ) : (
        <Link href="/painel/produtos" aria-label="Voltar para a lista" className={round}>
          <ArrowLeft />
        </Link>
      )}
      <div className="min-w-0 pt-0.5">
        <Tag tabIndex={-1} data-step className="text-[21px] font-bold leading-tight tracking-[-0.02em] text-ink outline-none">{title}</Tag>
        {sub && <p className="mt-1 text-[13px] leading-snug text-fg-2">{sub}</p>}
      </div>
    </header>
  );
}

const Foot = ({ children }: { children: ReactNode }) => (
  <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 rounded-[20px] bg-card p-2.5 shadow-pop lg:bottom-4">{children}</div>
);

/** Tela 1: "Como você cobra?", com exemplos do ramo, e a ajuda para quem não sabe */
export function ChargeQuestion({
  trade,
  value,
  ways = NO_MONTH_WAYS,
  pack = null,
  suggested,
  item,
  starters,
  hint = null,
  warn = false,
  help,
  onPick,
  onHelp,
  onAnswer,
  onBack,
  onContinue,
  onGuide,
  as,
}: {
  trade: ChargeTrade;
  value: Way | null;
  /** se a loja (ou este item) cobra por mês, com preço fechado ou como curso */
  ways?: MonthWays;
  /** profissão da loja: nome, exemplos e preço de exemplo do "Por mês" */
  pack?: PackId | null;
  /** o jeito que a ajuda achou: vem primeiro na lista, e a tela diz o nome dele */
  suggested: Way | null;
  /** item novo: o nome vem antes do jeito e já vai para o formulário */
  item?: { name: string; onName: (v: string) => void; /** saiu do campo ou deu Enter: não espera parar de digitar */ onDone: () => void; example: string };
  /** item novo de quem tem profissão: os serviços que faltam, um toque cada */
  starters?: { names: readonly string[]; on: string | null; onTake: (name: string) => void };
  /** o jeito que o nome indica: sobe para o primeiro lugar, com o motivo */
  hint?: ModeHint | null;
  /** marcou "Sob orçamento" em algo que tem preço certo */
  warn?: boolean;
  /** pergunta da ajuda na tela; null = a escolha */
  help: number | null;
  onPick: (m: Way) => void;
  onHelp: () => void;
  onAnswer: (go: Way | "next") => void;
  onBack?: () => void;
  onContinue: () => void;
  /** "Explicar o meu caso" abre o Assistente; quem chama avisa se há algo digitado. Sem função, a porta não aparece */
  onGuide?: (e: MouseEvent<HTMLAnchorElement>) => void;
  as?: "h1" | "h2";
}) {
  const guide = onGuide && (
    <p className="flex flex-wrap items-center gap-x-2 px-1 text-[13.5px] text-fg-2">
      Não achou o seu jeito? <GuideLink onClick={onGuide}>Explicar o meu caso</GuideLink>
    </p>
  );
  const steps = helpSteps(trade, ways);
  const step = help == null ? null : steps[help];
  if (step)
    return (
      <div key={help} className="grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-3">
        <StepHeader title={step.ask} sub={step.hint} onBack={onBack} as={as} />
        <p className="text-[12.5px] font-semibold text-fg-2">
          Pergunta {help! + 1} de {steps.length}
        </p>
        <div className="grid gap-2.5">
          {step.answers.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => onAnswer(a.go)}
              className="flex min-h-16 items-center gap-3 rounded-[22px] border-[1.5px] border-transparent bg-card p-4 text-left shadow-float transition-colors hover:border-ink"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold leading-tight text-ink">{a.label}</span>
                {a.text && <span className="mt-0.5 block text-[12.5px] text-fg-2">{a.text}</span>}
              </span>
              <ChevronRight className="size-5 shrink-0 text-fg-3" />
            </button>
          ))}
        </div>
        {guide}
      </div>
    );

  // no celular só cabem dois jeitos na tela: o da ajuda não pode ficar lá embaixo
  const options = wayOptions(trade, ways, pack);
  const what = isGoods(trade) ? "O que você vende?" : "O que você faz?";
  const top = suggested ?? hint?.mode ?? null;
  const list = top ? [...options.filter((o) => o.mode === top), ...options.filter((o) => o.mode !== top)] : options;
  return (
    <div key="jeitos" className="grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-3">
      {item ? (
        <>
          <StepHeader title={what} onBack={onBack} as={as} />
          <Input
            aria-label={what}
            value={item.name}
            onChange={(e) => item.onName(e.target.value)}
            onBlur={item.onDone}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              // fecha o teclado: os jeitos ficam embaixo dele
              e.currentTarget.blur();
            }}
            placeholder={`Ex.: ${item.example}`}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="done"
            className="h-[52px]! rounded-[18px]! font-semibold placeholder:font-normal"
          />
          {starters && starters.names.length > 0 && <Starters {...starters} />}
          <h2 className="mt-1.5 text-[17px] font-bold leading-tight tracking-[-0.01em] text-ink">Como você cobra?</h2>
        </>
      ) : (
        <StepHeader title="Como você cobra?" sub="Escolha o jeito deste item. O app só pergunta o que for preciso." onBack={onBack} as={as} />
      )}
      {suggested && value === suggested && (
        <p role="status" className="flex items-center gap-2 rounded-[14px] bg-sunken px-3 py-2.5 text-[13px] leading-snug text-fg">
          <Sparkles className="size-4 shrink-0" />
          <span>
            Pelo que você contou, o seu jeito é <b className="font-semibold text-ink">{wayName(suggested, trade)}</b>. Se preferir, escolha outro.
          </span>
        </p>
      )}
      <div role="radiogroup" aria-label="Como você cobra?" className="grid gap-2.5">
        {list.map((o) => {
          const on = o.mode === value;
          const why = !suggested && hint?.mode === o.mode ? hint.why : null;
          return (
            <button
              key={o.mode}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(o.mode)}
              className={cn("flex items-start gap-3 rounded-[22px] border-[1.5px] bg-card p-3.5 text-left shadow-float transition-colors", on ? "border-ink" : "border-transparent hover:border-line-2")}
            >
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5", on ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>{MODE_ICON[o.mode]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold leading-tight text-ink">{o.name}</span>
                {why ? (
                  <span className="mt-1 flex gap-1.5 text-[13px] leading-snug text-ink">
                    <Sparkles className="mt-0.5 size-3.5 shrink-0" />
                    <span className="min-w-0">
                      <b className="font-semibold">Indicado.</b> {why}
                    </span>
                  </span>
                ) : (
                  <span className="mt-0.5 block text-[12.5px] text-fg-2">{o.examples}</span>
                )}
                <span className="mt-2 inline-block text-balance rounded-[10px] bg-sunken px-2.5 py-1.5 text-[12.5px] font-semibold leading-snug tabular-nums text-ink">{o.sample}</span>
              </span>
              <span className={cn("mt-1 grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-transparent")} aria-hidden>
                <Check className="size-3.5" strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>
      {guide}
      {/* junto do botão: com a barra de baixo do painel, no fim da lista ela ficava escondida */}
      <Foot>
        {warn && hint ? (
          // o jeito certo é o botão principal; seguir com orçamento continua a um toque
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <p role="status" className="mb-1 rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-ink">
              <b className="font-semibold">Tem preço certo?</b> Sob orçamento, o cliente precisa esperar sua resposta para pedir.
            </p>
            <Button type="button" size="lg" className="w-full font-semibold" onClick={() => onPick(hint.mode)}>
              Usar {wayName(hint.mode, trade)}
            </Button>
            <button type="button" onClick={onContinue} className="min-h-11 rounded-full text-[14px] font-semibold text-ink underline-offset-4 hover:underline">
              Continuar sob orçamento
            </button>
          </div>
        ) : (
          <>
            <button type="button" onClick={onHelp} className="mb-1 flex min-h-11 w-full items-center justify-center gap-1.5 px-3 text-[13.5px] font-semibold text-ink underline-offset-4 hover:underline">
              <Sparkles className="size-4" /> Não sei, me ajude a escolher
            </button>
            <Button type="button" size="lg" className="w-full font-semibold" disabled={!value} onClick={onContinue}>
              Continuar
            </Button>
          </>
        )}
      </Foot>
    </div>
  );
}

/** "Você cobra … · Trocar". `plain`: um cartão como os outros, sem contorno */
export const ChosenMode = ({ mode, name, onSwap, plain = false }: { mode: Way; name: string; onSwap: () => void; plain?: boolean }) => (
  <button type="button" data-step onClick={onSwap} className={cn("flex w-full items-center gap-3 bg-card text-left", plain ? "rounded-[24px] p-4 shadow-float" : "rounded-[18px] border-[1.5px] border-ink px-3 py-2.5")}>
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]", plain ? "bg-sunken text-ink" : "bg-ink text-on-ink")}>{MODE_ICON[mode]}</span>
    <span className="min-w-0 flex-1 text-[14px] leading-tight text-fg-2">
      Você cobra <b className="block text-[15px] font-semibold text-ink">{name}</b>
    </span>
    <span className="text-[13.5px] font-semibold text-ink underline underline-offset-4">Trocar</span>
  </button>
);
