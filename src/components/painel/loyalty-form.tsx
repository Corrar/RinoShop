"use client";

import { useState } from "react";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { Check, Gift, Loader2, Minus, Plus, Scale, Stamp } from "lucide-react";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { LOYALTY_GOAL, LOYALTY_PERCENT, loyaltyRules, rewardDiscount, rewardLabel } from "@/lib/loyalty";
import type { CardLook } from "@/lib/loyalty-look";
import { cn } from "@/lib/utils";
import { Field } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { StoreLoyaltyCard } from "@/components/site/loyalty/stamp-card";
import { FormSection, MoneyInput, useActionForm } from "@/components/painel/fields";
import { saveLoyalty } from "@/app/painel/fidelidade/actions";

export type LoyaltyFormData = {
  enabled: boolean;
  goal: number;
  rewardPercent: number;
  maxDiscount: number | null;
  minOrder: number | null;
};

const GOALS = [5, 8, 10, 12, 15];
const PERCENTS = [10, 20, 30, 40, 50];

export type LoyaltyPreview = { look: CardLook; storeName: string; logoUrl: string | null; coverUrl: string | null };

export function LoyaltyForm({
  initial,
  avgTicket,
  preview,
}: {
  initial: LoyaltyFormData;
  avgTicket: number | null;
  preview: LoyaltyPreview;
}) {
  const { state, pending, onSubmit, err } = useActionForm(saveLoyalty);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [goal, setGoal] = useState(initial.goal);
  const [pct, setPct] = useState(initial.rewardPercent);
  const [maxDiscount, setMaxDiscount] = useState(centsToInput(initial.maxDiscount));
  const [minOrder, setMinOrder] = useState(centsToInput(initial.minOrder));

  const snapshot = JSON.stringify([enabled, goal, pct, maxDiscount, minOrder]);
  const [saved, setSaved] = useState(snapshot);
  const [lastState, setLastState] = useState(state);
  // salvou com sucesso: o que está na tela vira o "salvo"
  if (state !== lastState) {
    setLastState(state);
    if (state?.ok) setSaved(snapshot);
  }
  const dirty = snapshot !== saved;
  useUnsavedGuard(dirty);

  const cents = (v: string) => {
    const n = parseMoney(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const rules = loyaltyRules({
    loyaltyEnabled: enabled,
    loyaltyGoal: goal,
    loyaltyRewardPercent: pct,
    loyaltyMaxDiscount: cents(maxDiscount),
    loyaltyMinOrder: cents(minOrder),
    loyaltyRewardType: "PERCENT",
    loyaltyRewardAmount: null,
    loyaltyRewardProductId: null,
  });
  // custo real: o prêmio sai 1 vez a cada meta + 1 compras
  const effective = pct / (goal + 1);
  const ticket = avgTicket && avgTicket > 0 ? avgTicket : null;
  const sampleReward = ticket ? rewardDiscount(rules, ticket) : null;
  const sample = { stamps: Math.max(0, goal - 3), rewards: 0 };

  return (
    <form onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
      <div className="grid min-w-0 gap-5">
        {/* liga / pausa */}
        <label
          className={cn(
            "flex cursor-pointer items-center gap-4 rounded-[28px] p-5 shadow-float transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10 sm:p-6",
            enabled ? "bg-ink text-white" : "bg-card text-ink",
          )}
        >
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] [&_svg]:size-[18px]",
              enabled ? "border-white/30 bg-brand text-white" : "border-ink text-ink",
            )}
          >
            <Stamp />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[17px] font-semibold tracking-[-0.01em]">
              {enabled ? "Cartão fidelidade ligado" : "Cartão fidelidade desligado"}
            </b>
            <span className={cn("mt-0.5 block text-[13px] leading-snug", enabled ? "text-white/70" : "text-fg-2")}>
              {enabled
                ? "Clientes com conta ganham selos a cada pedido concluído pelo app."
                : "Ligue para premiar quem volta. Selos e prêmios ficam guardados se você pausar."}
            </span>
          </span>
          <span className="relative inline-flex shrink-0">
            <input
              type="checkbox"
              name="enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="peer sr-only"
              aria-label="Cartão fidelidade ligado"
            />
            <span className={cn("h-7 w-12 rounded-full transition-colors", enabled ? "bg-brand" : "bg-raised")} />
            <span
              className={cn(
                "absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring",
                enabled && "translate-x-5",
              )}
            />
          </span>
        </label>

        <FormSection
          icon={<Gift />}
          title="A regra"
          description="Escolha quantas compras enchem o cartão e quanto vale o prêmio na compra seguinte."
        >
          <Field label="Compras para ganhar o prêmio" error={err("goal")}>
            <NumberPicker
              name="goal"
              value={goal}
              onChange={setGoal}
              min={LOYALTY_GOAL.min}
              max={LOYALTY_GOAL.max}
              step={1}
              presets={GOALS}
              unit={(n) => (n === 1 ? "compra" : "compras")}
              label="compras"
            />
          </Field>
          <Field label="Desconto do prêmio (nos itens)" error={err("rewardPercent")}>
            <NumberPicker
              name="rewardPercent"
              value={pct}
              onChange={setPct}
              min={LOYALTY_PERCENT.min}
              max={LOYALTY_PERCENT.max}
              step={5}
              presets={PERCENTS}
              unit={() => "% off"}
              label="porcentagem"
            />
          </Field>

          <div className="flex items-start gap-3 rounded-[18px] bg-sunken/70 p-4">
            <Scale className="mt-0.5 size-[18px] shrink-0 text-fg-2" />
            <p className="text-[13px] leading-relaxed text-fg-2">
              Na prática, é como dar <b className="text-ink">{effective.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b> de
              desconto em cada compra, só que o cliente precisa voltar {goal + 1} vezes para usar.
              {sampleReward != null && ticket && (
                <>
                  {" "}
                  Com o seu ticket médio de {money(ticket)}, o prêmio sai por volta de <b className="text-ink">{money(sampleReward)}</b>.
                </>
              )}
              {effective > 8 && (
                <span className="mt-1 block font-medium text-[#a05a00]">
                  Generoso: vale colocar um teto no desconto abaixo para proteger sua margem.
                </span>
              )}
            </p>
          </div>
        </FormSection>

        <FormSection
          icon={<Check />}
          title="Proteções"
          description="Opcionais. Deixe em branco para não limitar."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Teto do desconto"
              hint="Ex.: 40% off, mas no máximo R$ 30,00."
              error={err("maxDiscount")}
              htmlFor="maxDiscount"
            >
              <MoneyInput id="maxDiscount" name="maxDiscount" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
            </Field>
            <Field
              label="Pedido mínimo para ganhar selo"
              hint="Compras menores não contam selo."
              error={err("minOrder")}
              htmlFor="minOrder"
            >
              <MoneyInput id="minOrder" name="minOrder" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
            </Field>
          </div>
          <ul className="grid gap-2 text-[13px] leading-snug text-fg-2">
            {[
              "1 selo por dia na sua loja: dividir uma compra em várias não enche o cartão.",
              "O selo só vem quando você conclui o pedido feito pelo app.",
              "O prêmio não soma com cupom, e o pedido com prêmio não ganha selo.",
              "Pedido cancelado devolve o prêmio para o cliente.",
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-mint text-white">
                  <Check className="size-2.5" strokeWidth={3.5} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </FormSection>
      </div>

      {/* prévia ao vivo, como o cliente vê */}
      <aside className="grid gap-3 lg:sticky lg:top-6">
        <p className="text-[13px] font-medium text-fg-2">Prévia na sua página</p>
        {/* a prévia mostra o cartão ligado (desligado, dizia "a loja pausou" a quem nunca ligou) */}
        <StoreLoyaltyCard
          rules={{ ...rules, enabled: true }}
          card={sample}
          loggedIn
          isOwner={false}
          loginHref="#"
          {...preview}
          label={rewardLabel(rules, null, money)}
        />
        <p className="text-[12.5px] leading-snug text-fg-3">
          Exemplo de um cliente com {sample.stamps} {sample.stamps === 1 ? "selo" : "selos"}. Quem ainda não tem conta vê a regra e um
          botão para entrar.
        </p>
      </aside>

      <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-[26px] bg-card p-2 pl-5 shadow-pop lg:col-span-2 lg:bottom-4">
        <div className="min-w-0 flex-1">
          {state?.message && (!state.ok || !dirty) ? (
            <FormMessage state={state} />
          ) : dirty ? (
            <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <span className="size-2 shrink-0 rounded-full bg-amber" aria-hidden />
              Alterações não salvas
            </p>
          ) : (
            <p className="flex items-center gap-2 text-[13px] text-fg-2">
              <span className="grid size-[18px] shrink-0 place-items-center rounded-full bg-mint text-white">
                <Check className="size-2.5" strokeWidth={3.5} />
              </span>
              Tudo salvo
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-white transition-[transform,opacity] active:scale-[.98] disabled:opacity-35"
        >
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Salvando…
            </>
          ) : (
            "Salvar"
          )}
        </button>
      </div>
    </form>
  );
}

/** Número com − / + e atalhos em pílula; envia o valor num input escondido */
function NumberPicker({
  name,
  value,
  onChange,
  min,
  max,
  step,
  presets,
  unit,
  label,
}: {
  name: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
  presets: number[];
  unit: (n: number) => string;
  label: string;
}) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const stepBtn =
    "grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink disabled:opacity-30 disabled:hover:border-line-2 [&_svg]:size-4";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <input type="hidden" name={name} value={value} />
      <div className="flex items-center gap-2">
        <button type="button" className={stepBtn} onClick={() => set(value - step)} disabled={value <= min} aria-label={`Menos ${label}`}>
          <Minus />
        </button>
        <output aria-live="polite" className="min-w-[92px] text-center">
          <span className="text-[26px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</span>
          <span className="ml-1 text-[13px] font-medium text-fg-2">{unit(value)}</span>
        </output>
        <button type="button" className={stepBtn} onClick={() => set(value + step)} disabled={value >= max} aria-label={`Mais ${label}`}>
          <Plus />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Atalhos de ${label}`}>
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === value}
            onClick={() => set(p)}
            className={cn(
              "inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium tabular-nums transition-colors",
              p === value ? "border-ink bg-ink text-white" : "border-line-2 bg-card text-fg hover:border-fg-3",
            )}
          >
            {p}
            {name === "rewardPercent" ? "%" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
