import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { CakeSlice, Check, Coffee, Gift, Heart, PawPrint, Pizza, Scissors, Sparkles, Star, type LucideIcon } from "lucide-react";
import { money } from "@/lib/format";
import { progressText, rulesText, type LoyaltyRules } from "@/lib/loyalty";
import { CIRCLE, accentOnLight, darkGlow, iconOn, initialOnWhite, isPale, stampBox, trayLook, type CardLook, type StampIcon } from "@/lib/loyalty-look";
import { cn, initials } from "@/lib/utils";
import { UploadedImage } from "@/components/ui/uploaded-image";

/*
 * Cartão fidelidade no estilo das carteiras de celular: a cor (ou a capa) da loja,
 * formas suaves ao fundo, o logo, a fileira de selos e o contador grande no rodapé.
 * As cores vêm prontas de resolveLook (lib/loyalty-look.ts), que garante contraste.
 *
 * Medidas pensadas num cartão de 560 px de largura e escaladas pela largura real
 * (container query: 1 unidade = 1/560 da largura). Texto pequeno tem tamanho mínimo.
 */

export const STAMP_ICON_COMPONENT: Record<Exclude<StampIcon, "logo">, LucideIcon> = {
  check: Check,
  star: Star,
  heart: Heart,
  coffee: Coffee,
  pizza: Pizza,
  cake: CakeSlice,
  paw: PawPrint,
  scissors: Scissors,
};

/** n unidades do cartão de 560 px, em largura do contêiner */
const u = (n: number) => `${((n / 560) * 100).toFixed(3)}cqw`;
/** texto: escala com o cartão, mas nunca abaixo de `min` px */
const t = (n: number, min: number) => `max(${min}px, ${u(n)})`;

function Glyph({ icon, logoUrl, className }: { icon: StampIcon; logoUrl: string | null; className?: string }) {
  if (icon === "logo" && logoUrl)
    return (
      <span className={cn("relative block size-[86%] overflow-hidden rounded-full bg-white", className)}>
        <UploadedImage src={logoUrl} alt="" sizes="48px" className="object-cover" />
      </span>
    );
  const Icon = STAMP_ICON_COMPONENT[icon === "logo" ? "check" : icon];
  return <Icon className={cn("size-1/2", className)} strokeWidth={2.4} aria-hidden />;
}

/** Fundo de cada visual: formas suaves (cor, claro, escuro) ou a capa da loja (foto) */
function Backdrop({ look, coverUrl }: { look: CardLook; coverUrl: string | null }) {
  const c = look.color;
  const circle = (s: CSSProperties) => <span aria-hidden className="absolute rounded-full" style={s} />;
  if (look.style === "photo" && coverUrl)
    return (
      <>
        <span aria-hidden className="absolute inset-y-0 left-[44%] right-0">
          <UploadedImage src={coverUrl} alt="" sizes="(max-width: 640px) 60vw, 320px" className="object-cover object-[96%_50%]" />
        </span>
        <span aria-hidden className="absolute inset-0" style={{ background: `linear-gradient(90deg, ${c} 48%, ${c}cc 60%, ${c}00 84%)` }} />
        {/* nome da loja e marca: a leitura não pode depender da foto enviada */}
        <span aria-hidden className="absolute inset-x-0 top-0 h-[34%]" style={{ background: `linear-gradient(180deg, ${c}f2 35%, ${c}00)` }} />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[42%]" style={{ background: `linear-gradient(0deg, ${c}f2 10%, ${c}00)` }} />
      </>
    );
  if (look.style === "light")
    return (
      <>
        {circle({ width: u(380), height: u(380), right: u(-190), bottom: u(-250), background: `${c}26` })}
        {circle({ width: u(170), height: u(170), right: u(-50), bottom: u(-80), background: `${c}40` })}
      </>
    );
  if (look.style === "dark")
    return (
      <>
        {/* cor clara no escuro: o círculo usa a cor puxada para o fundo (o "5/8" fica em cima dele) */}
        {circle({ width: u(560), height: u(560), right: u(-260), bottom: u(-380), background: darkGlow(look), opacity: 0.55 })}
        {circle({
          width: u(560),
          height: u(560),
          right: u(-260),
          bottom: u(-380),
          background: `radial-gradient(circle at 30% 30%, ${darkGlow(look)}, transparent 70%)`,
          opacity: 0.45,
        })}
      </>
    );
  const tint = look.text === "#FFFFFF" ? `rgb(255 255 255 / ${CIRCLE})` : "rgb(255 255 255 / .32)";
  return (
    <>
      {circle({ width: u(560), height: u(560), right: u(-200), bottom: u(-330), background: tint })}
      {circle({ width: u(260), height: u(260), right: u(-60), top: u(-150), background: tint })}
    </>
  );
}

/**
 * O cartão (proporção de cartão de crédito). `rewardLabel` é o que o prêmio dá
 * ("1 Bolo de pote de ninho", "40% off"); `rewardReady` acende todos os selos e
 * troca a marca do canto pela pílula "Prêmio liberado".
 */
export function LoyaltyCardFace({
  look,
  storeName,
  logoUrl,
  coverUrl,
  goal,
  stamps,
  rewardReady = false,
  rewardLabel,
  animate = false,
  className,
}: {
  look: CardLook;
  storeName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  goal: number;
  stamps: number;
  rewardReady?: boolean;
  rewardLabel: string;
  /** carimba os selos ao aparecer (cartão da loja) */
  animate?: boolean;
  className?: string;
}) {
  const filled = rewardReady ? goal : Math.max(0, Math.min(stamps, goal));
  const { perRow, size, rowGap, pad, width } = stampBox(goal, look.style);
  const soft = look.style === "color" || look.style === "photo";
  const pale = isPale(look);
  const tray = trayLook(look);
  const mark = soft ? look.stampGlyph : iconOn(look.stampFill);

  return (
    <div className={cn("[container-type:inline-size]", className)}>
      <div
        className="relative aspect-[560/353] w-full overflow-hidden text-left"
        style={{
          borderRadius: u(30),
          background: look.background,
        }}
      >
        <Backdrop look={look} coverUrl={coverUrl} />
        <div className="absolute inset-0 flex flex-col justify-between" style={{ padding: `${u(24)} ${u(28)}` }}>
          {/* cabeçalho: logo, loja, nome do cartão e marca */}
          <div className="flex items-center" style={{ gap: u(14) }}>
            <span
              className="relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-white font-semibold"
              style={{
                width: `max(28px, ${u(44)})`,
                height: `max(28px, ${u(44)})`,
                color: initialOnWhite(look.color),
                fontSize: t(18, 13),
                boxShadow: pale ? "0 0 0 1px #e3e3e3" : undefined,
              }}
            >
              {logoUrl ? (
                <UploadedImage src={logoUrl} alt="" sizes="48px" className="object-cover" fallback={initials(storeName)[0]} />
              ) : (
                initials(storeName)[0]
              )}
            </span>
            <span className="min-w-0 flex-1 leading-[1.1]">
              {/* a folga embaixo é da perna do g, q, p e ç: o truncate corta o que passa da linha */}
              <span className="-mb-[.2em] block truncate pb-[.2em] font-medium tracking-[-0.005em]" style={{ color: look.text, fontSize: t(19, 14) }}>
                {storeName}
              </span>
              <span className="-mb-[.2em] mt-[3px] block truncate pb-[.2em]" style={{ color: look.subtext, fontSize: t(13.5, 11.5) }}>
                {look.title}
              </span>
            </span>
            {rewardReady ? (
              <span
                className="flex shrink-0 items-center gap-1 self-start rounded-full font-semibold"
                style={{ background: look.stampFill, color: look.stampGlyph, fontSize: t(13, 11), padding: `max(4px, ${u(6)}) max(9px, ${u(12)})` }}
              >
                <Sparkles className="size-[1.1em]" aria-hidden />
                Prêmio liberado
              </span>
            ) : (
              <span
                className="shrink-0 self-start font-semibold tracking-[-0.01em]"
                style={{ color: soft ? look.text : look.subtext, opacity: 0.85, fontSize: t(13, 11), marginTop: u(4) }}
              >
                vitraa
              </span>
            )}
          </div>

          {/* selos numa bandeja de vidro: cheios na cor do visual, vazios em anel com o número, o próximo mais forte, o último é o presente */}
          <ol
            className="grid"
            style={{
              width: u(width),
              padding: u(pad),
              rowGap: u(rowGap),
              gridTemplateColumns: `repeat(${perRow}, ${u(size)})`,
              justifyContent: perRow <= 5 && size === 56 ? "space-evenly" : "space-between",
              borderRadius: u(24),
              background: tray.tint,
              boxShadow: `inset 0 0 0 1px ${pale ? "rgb(18 18 17 / .05)" : "rgb(255 255 255 / .14)"}, inset 0 1px 0 rgb(255 255 255 / .28)`,
            }}
            aria-label={`${filled} de ${goal} selos`}
          >
            {Array.from({ length: goal }, (_, i) => {
              const on = i < filled;
              const last = i === goal - 1;
              const next = i === filled;
              const box: CSSProperties = { width: u(size), height: u(size), borderRadius: last ? u(size * 0.3) : "9999px" };
              return (
                <li key={i} aria-hidden className="grid place-items-center">
                  {on ? (
                    <span
                      className={cn("grid place-items-center", animate && "stamp-in")}
                      style={{ ...box, background: look.stampFill, color: mark, boxShadow: `0 ${u(2)} ${u(6)} rgb(0 0 0 / .16)`, "--d": `${120 + i * 55}ms` } as CSSProperties}
                    >
                      {last ? <Gift className="size-1/2" strokeWidth={2.2} /> : <Glyph icon={look.icon} logoUrl={logoUrl} />}
                    </span>
                  ) : (
                    <span
                      className={cn("grid place-items-center tabular-nums", next ? "font-bold" : "font-medium")}
                      style={{ ...box, boxShadow: `inset 0 0 0 ${u(next ? 3 : 1.6)} ${next ? tray.ink : `${soft ? tray.ink : look.stampEmpty}88`}`, color: tray.ink, fontSize: t(size * 0.32, 9) }}
                    >
                      {last ? <Gift className="size-1/2" strokeWidth={2} /> : size < 30 ? null : i + 1}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          {/* rodapé: o prêmio e o contador */}
          <div className="flex items-end justify-between" style={{ gap: u(16) }}>
            <span className="min-w-0">
              <span className="block font-medium tracking-[.02em]" style={{ color: look.subtext, fontSize: t(12.5, 10.5) }}>
                Prêmio
              </span>
              <span className="mt-[3px] block truncate font-medium" style={{ color: look.text, fontSize: t(18, 13.5) }}>
                {rewardLabel}
              </span>
            </span>
            <span
              className="shrink-0 whitespace-nowrap leading-[0.9] tracking-[-0.02em] tabular-nums"
              style={{ color: look.text, fontSize: u(44) }}
              aria-hidden
            >
              {filled}
              <span className={cn("tracking-normal", !soft && "opacity-75")} style={{ color: soft ? look.subtext : look.text, fontSize: u(20) }}>
                /{goal}
              </span>
            </span>
          </div>
        </div>
        {/* luz na borda, como um cartão de verdade */}
        <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ boxShadow: `inset 0 0 0 1px ${pale ? "#e3e3e3" : "rgb(255 255 255 / .16)"}, inset 0 1.5px 0 rgb(255 255 255 / .35)` }} />
      </div>
    </div>
  );
}

/**
 * Fileira compacta de selos sobre fundo claro (sacola, perfil, painel), com o mesmo
 * desenho do cartão. Metas grandes quebram em linhas de até 10.
 */
export function StampRow({
  goal,
  stamps,
  rewardReady,
  look,
  logoUrl = null,
  className,
}: {
  goal: number;
  stamps: number;
  rewardReady?: boolean;
  look: CardLook;
  logoUrl?: string | null;
  className?: string;
}) {
  const filled = rewardReady ? goal : Math.max(0, Math.min(stamps, goal));
  const cols = Math.min(goal, 10);
  const accent = accentOnLight(look);
  return (
    <ol
      className={cn("grid gap-x-1.5 gap-y-2", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label={`${filled} de ${goal} selos`}
    >
      {Array.from({ length: goal }, (_, i) => {
        const on = i < filled;
        const last = i === goal - 1;
        return (
          <li key={i} aria-hidden className="grid aspect-square max-w-9 place-items-center">
            {on ? (
              <span
                className={cn("grid size-full place-items-center", last ? "rounded-[30%]" : "rounded-full")}
                style={{ background: accent.fill, color: accent.glyph }}
              >
                {last ? <Gift className="size-1/2" strokeWidth={2.2} /> : <Glyph icon={look.icon} logoUrl={logoUrl} />}
              </span>
            ) : (
              <span
                className={cn(
                  "grid size-full place-items-center text-[10.5px] font-medium tabular-nums text-fg-3 shadow-[inset_0_0_0_1.5px_var(--color-line-2)]",
                  last ? "rounded-[30%]" : "rounded-full",
                )}
              >
                {last ? <Gift className="size-1/2" strokeWidth={2} /> : i + 1}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Cartão fidelidade na página da loja: o cartão e, embaixo, o progresso, a regra,
 * o botão de entrar (sem conta) e o espaço do botão da Carteira do Google.
 */
export function StoreLoyaltyCard({
  rules,
  card,
  loggedIn,
  isOwner,
  isStaff,
  loginHref,
  look,
  storeName,
  logoUrl,
  coverUrl,
  label,
  walletSlot,
  className,
}: {
  rules: LoyaltyRules;
  card: { stamps: number; rewards: number } | null;
  loggedIn: boolean;
  isOwner: boolean;
  /** trabalha na loja: não junta selo (o prêmio que já tinha vale) */
  isStaff: boolean;
  loginHref: string;
  look: CardLook;
  storeName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  /** o que o prêmio dá ("1 Bolo de pote de ninho", "40% off") */
  label: string;
  walletSlot?: ReactNode;
  className?: string;
}) {
  const state = card ?? { stamps: 0, rewards: 0 };
  const ready = state.rewards > 0 && !isOwner;
  const headline = isOwner
    ? "Assim seus clientes veem o cartão"
    : isStaff && !ready
      ? "Quem trabalha na loja não junta selos aqui"
      : ready || (loggedIn && rules.enabled)
        ? progressText(state, rules, label)
        : !rules.enabled
          ? "A loja pausou o cartão fidelidade"
          : `Ganhe ${label} a cada ${rules.goal} compras`;

  return (
    <section aria-label="Cartão fidelidade" className={cn("relative", className)}>
      <LoyaltyCardFace
        look={look}
        storeName={storeName}
        logoUrl={logoUrl}
        coverUrl={coverUrl}
        goal={rules.goal}
        stamps={state.stamps}
        rewardReady={ready}
        rewardLabel={label}
        animate
        className="drop-shadow-[0_14px_20px_rgb(0_0_0/.14)]"
      />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5 px-1">
        <div className="min-w-0 flex-1 basis-[220px]">
          <p className="text-[14px] sm:text-[15px] font-semibold leading-snug text-ink" aria-live="polite">
            {headline}
          </p>
          <p className="mt-1 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
            {ready
              ? "Use o prêmio na sacola: ele entra no lugar do cupom."
              : isStaff
                ? "O cartão é para os clientes. Os selos que você já tinha ficam guardados."
                : !rules.enabled
                  ? isOwner
                    ? "Desligado: ligue o cartão para ele aparecer na sua página."
                    : "Seus selos ficam guardados até a loja voltar com o programa."
                  : `${rulesText(rules, label, money)} Vale 1 selo por dia, em pedidos concluídos pelo app.`}
          </p>
        </div>
        {!loggedIn && rules.enabled && (
          <Link
            href={loginHref}
            className="hit relative inline-flex h-9 sm:h-10 shrink-0 items-center rounded-full bg-ink px-4 text-[13px] sm:text-[13.5px] font-semibold text-on-ink transition-transform active:scale-[.97]"
          >
            Entrar e juntar selos
          </Link>
        )}
      </div>
      {walletSlot}
    </section>
  );
}
