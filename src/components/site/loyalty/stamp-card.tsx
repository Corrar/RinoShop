import Link from "next/link";
import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { money } from "@/lib/format";
import { progressText, rewardLabel, rulesText, type LoyaltyRules } from "@/lib/loyalty";
import { cn } from "@/lib/utils";
import { WORDMARK_TAG_BOX, WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT } from "@/components/brand/wordmark-path";

/*
 * Cartão fidelidade com cara de cartão de papel do comércio: vermelho Vitraa, picote
 * com dois recortes nas laterais, selos carimbados (cada um num ângulo, como feitos à
 * mão) e, no último espaço, a etiqueta do pingo do "i" do logotipo: é o prêmio.
 *
 * Contraste: no vermelho, texto pequeno vai em tinta; branco só no título grande.
 */

/** ângulos fixos (não aleatórios: servidor e navegador desenham igual) */
const TILT = [-9, 5, -3, 8, -6, 3, -11, 6, -4, 10];
const tilt = (i: number) => TILT[i % TILT.length];

/** A etiqueta do logotipo pendurada pelo furo */
export function BrandTag({ className, style }: { className?: string; style?: CSSProperties }) {
  const b = WORDMARK_TAG_BOX;
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} className={cn("block", className)} style={style} aria-hidden>
      <path d={WORDMARK_TAG_PATH} fillRule="evenodd" transform={`rotate(120.3 ${WORDMARK_TAG_PIVOT.x} ${WORDMARK_TAG_PIVOT.y})`} />
    </svg>
  );
}

/**
 * Fileira de selos. `red`: sobre o cartão vermelho; `light`: sobre fundo claro
 * (sacola, perfil, painel). Metas grandes quebram em linhas de até 10.
 */
export function StampRow({
  goal,
  stamps,
  rewardReady,
  tone = "red",
  animate = false,
  className,
}: {
  goal: number;
  stamps: number;
  rewardReady?: boolean;
  tone?: "red" | "light";
  /** carimba os selos ao aparecer (só no cartão da loja) */
  animate?: boolean;
  className?: string;
}) {
  const filled = rewardReady ? goal : Math.min(stamps, goal);
  const cols = Math.min(goal, 10);
  const red = tone === "red";
  return (
    <ol
      className={cn("grid gap-x-1.5 gap-y-2", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label={`${filled} de ${goal} selos`}
    >
      {Array.from({ length: goal }, (_, i) => {
        const on = i < filled;
        if (i === goal - 1)
          return (
            <li key={i} aria-hidden className="relative grid aspect-square max-w-10 place-items-center">
              <BrandTag
                className={cn(
                  "h-[96%] w-auto transition-colors",
                  on
                    ? red
                      ? "tag-sway fill-white drop-shadow-[0_3px_0_rgb(120_20_8/.25)]"
                      : "tag-sway fill-brand"
                    : red
                      ? "fill-ink/25"
                      : "fill-line-2",
                )}
                style={{ "--t": "2.6s" } as CSSProperties}
              />
            </li>
          );
        return (
          <li key={i} aria-hidden className="relative grid aspect-square max-w-10 place-items-center">
            {on ? (
              <span
                className={cn(
                  "grid size-full place-items-center rounded-full",
                  animate && "stamp-in",
                  red
                    ? "bg-white text-brand shadow-[0_3px_0_rgb(120_20_8/.22)]"
                    : "bg-brand text-white shadow-[0_3px_8px_-3px_rgb(235_59_37/.7)]",
                )}
                style={{ transform: `rotate(${tilt(i)}deg)`, "--r": `${tilt(i)}deg`, "--d": `${120 + i * 55}ms` } as CSSProperties}
              >
                {/* anel interno: a marca do carimbo */}
                <span
                  className={cn(
                    "grid size-[78%] place-items-center rounded-full border-[1.5px]",
                    red ? "border-brand/35" : "border-white/45",
                  )}
                >
                  <Check className="size-[58%]" strokeWidth={3.2} />
                </span>
              </span>
            ) : (
              <span
                className={cn(
                  "grid size-full place-items-center rounded-full border-[1.5px] border-dashed font-mono text-[10.5px] tabular-nums",
                  red ? "border-white/45 text-white/75" : "border-line-2 text-fg-3",
                )}
              >
                {i + 1}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* pontinhos de papel-cartão + luz no canto (o mesmo pontilhado do topo das lojas) */
const PAPER: CSSProperties = {
  backgroundImage:
    "radial-gradient(rgb(255 255 255 / .11) 1px, transparent 1.3px), radial-gradient(130% 90% at 100% 0%, rgb(255 255 255 / .2), transparent 55%)",
  backgroundSize: "11px 11px, 100% 100%",
};
/* recortes do picote: meia-lua nos cantos onde as duas partes se encontram */
const notch = (edge: "top" | "bottom"): CSSProperties => {
  const y = edge === "top" ? "0" : "100%";
  const hole = (x: string) => `radial-gradient(circle 11px at ${x} ${y}, #0000 97%, #000 100%)`;
  const mask = `${hole("0")} left / 51% 100% no-repeat, ${hole("100%")} right / 51% 100% no-repeat`;
  return { mask, WebkitMask: mask };
};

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
  const ready = state.rewards > 0 && !isOwner;
  const showCount = (loggedIn || isOwner) && rules.enabled && !ready;
  const filled = Math.min(state.stamps, rules.goal);
  const label = rewardLabel(rules, null, money);
  const headline = isOwner
    ? "Assim seus clientes veem o cartão"
    : ready
      ? progressText(state, rules, label)
      : !rules.enabled
        ? "A loja pausou o cartão fidelidade"
        : loggedIn
          ? progressText(state, rules, label)
          : `Ganhe ${label} a cada ${rules.goal} compras`;

  return (
    // a sombra vai no pai: a máscara dos recortes cortaria uma box-shadow
    <section aria-label="Cartão fidelidade" className={cn("relative text-ink drop-shadow-[0_14px_20px_rgb(200_55_31/.26)]", className)}>
      {/* parte de cima: nome do programa, título e contagem */}
      <div className="relative rounded-t-[22px] bg-brand px-4 pb-4 pt-4 sm:px-5" style={{ ...PAPER, ...notch("bottom") }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[.16em]">
              <BrandTag className="h-3.5 w-auto -rotate-12 fill-ink" />
              Cartão fidelidade
            </p>
            <p className="mt-1.5 text-[20px] font-bold leading-[1.15] tracking-[-0.02em] text-white" aria-live="polite">
              {headline}
            </p>
          </div>
          {showCount ? (
            <p className="shrink-0 text-right font-mono leading-none" aria-hidden>
              <span className="block text-[10px] font-medium uppercase tracking-[.14em]">selos</span>
              <span className="mt-1 block text-[24px] font-medium tabular-nums">
                {/* "7/10" sem zero à esquerda; o total em tinta cheia (o vermelho escuro sumia no fundo) */}
                <span className="text-white">{filled}</span>
                <span className="text-ink">/{rules.goal}</span>
              </span>
            </p>
          ) : ready ? (
            <span className="mt-0.5 shrink-0 -rotate-3 rounded-full bg-white px-3 py-1.5 text-[13px] font-extrabold tracking-[-0.01em] text-coral shadow-[0_3px_0_rgb(120_20_8/.25)]">
              {rules.rewardPercent}% off
            </span>
          ) : null}
        </div>
      </div>

      {/* parte de baixo, depois do picote: selos, regra e botão */}
      <div className="relative rounded-b-[22px] bg-brand px-4 pb-4 pt-4 sm:px-5" style={{ ...PAPER, ...notch("top") }}>
        <span aria-hidden className="absolute inset-x-4 top-0 border-t-[1.5px] border-dashed border-white/45" />
        <StampRow goal={rules.goal} stamps={state.stamps} rewardReady={ready} animate className="mt-0.5" />

        <div className="mt-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
          <p className="min-w-0 flex-1 basis-[220px] text-[13px] font-semibold leading-snug">
            {ready
              ? "Use o prêmio na sacola: ele entra no lugar do cupom."
              : !rules.enabled
                ? isOwner
                  ? "Desligado: ligue o cartão para ele aparecer na sua página."
                  : "Seus selos ficam guardados até a loja voltar com o programa."
                : `${rulesText(rules, label, money)} Vale 1 selo por dia, em pedidos concluídos pelo app.`}
          </p>
          {!loggedIn && rules.enabled && (
            <Link
              href={loginHref}
              className="inline-flex h-10 shrink-0 items-center rounded-full bg-ink px-4 text-[13.5px] font-semibold text-white transition-transform active:scale-[.97]"
            >
              Entrar e juntar selos
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
