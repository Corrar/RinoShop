import Link from "next/link";
import { Check, Gift } from "lucide-react";
import { money } from "@/lib/format";
import { progressText, rulesText, type LoyaltyRules } from "@/lib/loyalty";
import { cn } from "@/lib/utils";

/**
 * Fileira de selos: os cheios em vermelho com ✓, o último espaço é o prêmio.
 * Metas grandes quebram em linhas de até 10.
 */
export function StampRow({
  goal,
  stamps,
  rewardReady,
  tone = "dark",
  className,
}: {
  goal: number;
  stamps: number;
  rewardReady?: boolean;
  tone?: "dark" | "light";
  className?: string;
}) {
  const filled = rewardReady ? goal : Math.min(stamps, goal);
  const cols = Math.min(goal, 10);
  return (
    <ol
      className={cn("grid gap-1.5", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label={`${filled} de ${goal} selos`}
    >
      {Array.from({ length: goal }, (_, i) => {
        const on = i < filled;
        const last = i === goal - 1;
        return (
          <li
            key={i}
            aria-hidden
            className={cn(
              "relative grid aspect-square max-w-9 place-items-center rounded-full transition-colors",
              on
                ? "bg-brand text-white shadow-[0_4px_10px_-4px_rgb(235_59_37/.8)]"
                : tone === "dark"
                  ? "border-[1.5px] border-dashed border-white/25 text-white/45"
                  : "border-[1.5px] border-dashed border-line-2 text-fg-3",
            )}
          >
            {last ? <Gift className="size-[55%]" strokeWidth={2.2} /> : on ? <Check className="size-[50%]" strokeWidth={3} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Cartão fidelidade na página da loja: com conta mostra os selos e o progresso;
 * sem conta explica a regra e chama para entrar.
 */
export function StoreLoyaltyCard({
  rules,
  card,
  loggedIn,
  isOwner,
  loginHref,
  className,
}: {
  rules: LoyaltyRules;
  card: { stamps: number; rewards: number } | null;
  loggedIn: boolean;
  isOwner: boolean;
  loginHref: string;
  className?: string;
}) {
  const state = card ?? { stamps: 0, rewards: 0 };
  const ready = state.rewards > 0;
  const headline = isOwner
    ? "Assim seus clientes veem o cartão"
    : ready
      ? progressText(state, rules)
      : !rules.enabled
        ? "A loja pausou o cartão fidelidade"
        : loggedIn
          ? progressText(state, rules)
          : `Ganhe ${rules.rewardPercent}% off a cada ${rules.goal} compras`;

  return (
    <section
      aria-label="Cartão fidelidade"
      className={cn("relative overflow-hidden rounded-[22px] bg-ink p-4 text-white sm:p-5", className)}
    >
      {/* brilho suave no canto, como um cartão de verdade */}
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-48 rounded-full bg-brand/25 blur-3xl" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold uppercase tracking-[.14em] text-white/60">Cartão fidelidade</p>
          <p className="mt-1 text-[16px] font-semibold leading-snug" aria-live="polite">
            {headline}
          </p>
        </div>
        {ready && !isOwner && (
          <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-[12px] font-bold">{rules.rewardPercent}% off</span>
        )}
      </div>

      <StampRow goal={rules.goal} stamps={state.stamps} rewardReady={ready && !isOwner} className="relative mt-4" />

      <div className="relative mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[12.5px] leading-snug text-white/65">
          {ready && !isOwner
            ? "Use o prêmio na sacola: ele entra no lugar do cupom."
            : !rules.enabled
              ? "Seus selos ficam guardados até a loja voltar com o programa."
              : `${rulesText(rules, money)} Vale 1 selo por dia, em pedidos concluídos pelo app.`}
        </p>
        {!loggedIn && rules.enabled && (
          <Link
            href={loginHref}
            className="inline-flex h-9 shrink-0 items-center rounded-full bg-white px-4 text-[13.5px] font-semibold text-ink transition-transform active:scale-[.97]"
          >
            Entrar e juntar selos
          </Link>
        )}
      </div>
    </section>
  );
}
