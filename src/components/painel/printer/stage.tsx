"use client";

import Image from "next/image";
import { useEffect, useRef, type ReactNode } from "react";
import { Check, Printer } from "lucide-react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { paperDots, testHeight, type PrinterConfig } from "@/lib/printer/config";
import { imageOf, type PrinterModel } from "@/lib/printer/models";
import type { Tone } from "@/lib/printer/mood";
import { cn } from "@/lib/utils";
import { drawTest } from "./render";

/**
 * O palco: a impressora grande, num fundo que conta como ela está. Vermelho enquanto se conecta, verde pronta e
 * grafite quando precisa de alguém. A cor muda aos poucos de um passo para o outro.
 */
export function Stage({ tone = "brand", steps, card, children }: { tone?: Tone; steps?: ReactNode; /** no alto do cartão da página, e não numa janela */ card?: boolean; children: ReactNode }) {
  return (
    <div data-tone={tone} data-card={card || undefined} className={cn("pr-stage isolate flex shrink-0 flex-col overflow-hidden", card ? "relative -mx-5 -mt-5 mb-1 h-[232px] rounded-t-[28px] sm:-mx-6 sm:-mt-6 md:h-[252px]" : "relative h-[292px] md:sticky md:top-0 md:h-[100cqh]")}>
      <div className="relative grid min-h-0 flex-1 place-items-center px-4 pt-4">{children}</div>
      {steps && <div className="pr-steps flex justify-center px-3 pb-4 md:pb-5">{steps}</div>}
    </div>
  );
}

/** A impressora no palco. Fora da lista: um disco de vidro com o desenho */
export function OnStage({ model, badge, search, dim, className }: { model: PrinterModel | null; /** selo no canto dela */ badge?: ReactNode; /** ondas: procurando */ search?: boolean; dim?: boolean; className?: string }) {
  return (
    <div className={cn("relative grid size-[212px] place-items-center md:size-[272px]", className)}>
      {search && (
        <span aria-hidden className="absolute inset-0">
          <i className="pr-wave" />
          <i className="pr-wave" />
          <i className="pr-wave" />
        </span>
      )}
      {model ? (
        <Image src={imageOf(model)} alt="" width={384} height={384} unoptimized priority className={cn("relative size-full object-contain transition-[opacity,filter] duration-300", dim && "opacity-55 grayscale")} />
      ) : (
        <span className="glass grid size-28 place-items-center rounded-full text-ink [&_svg]:size-11">
          <Printer strokeWidth={1.6} aria-hidden />
        </span>
      )}
      {badge && <span className="pr-pop glass !absolute bottom-[12%] right-[2%] grid size-14 place-items-center rounded-full text-ink [&_svg]:size-6">{badge}</span>}
    </div>
  );
}

/** Legenda no palco: em cima da cor, o texto branco pequeno não passaria no contraste */
export const Caption = ({ children, hide }: { children: ReactNode; hide?: boolean }) => (
  <figcaption className={cn("glass mx-auto max-w-full rounded-[18px] px-3.5 py-2 text-center text-[13px] font-medium leading-snug text-ink transition-opacity duration-300", hide && "opacity-0")}>{children}</figcaption>
);

/** Em que etapa está: a mesma pílula de vidro das abas, que desliza para a próxima. Não é botão */
export function StepBar({ steps, at }: { steps: readonly string[]; /** igual ao tamanho = tudo feito */ at: number }) {
  const { track, pill, lens } = useGlassPill<HTMLDivElement>(String(at));
  return (
    <div className="glass max-w-full rounded-full">
      <div ref={track} role="list" aria-label="Etapas" className="glass-track flex p-1">
        <GlassPill pill={pill} lens={lens} />
        {steps.map((s, i) => (
          <span key={s} role="listitem" data-glass={i} data-on={i === at} aria-current={i === at ? "step" : undefined} className={cn("relative z-10 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold", i <= at ? "text-ink" : "text-fg-3")}>
            {i < at ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <span className="tabular-nums">{i + 1}</span>}
            {s}
            {i < at && <span className="sr-only">, feito</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A boca da impressora e o papel do teste, do jeito que tem de sair: primeiro só a ponta, depois inteiro */
export function PaperOut({ config, out }: { config: PrinterConfig; out: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void drawTest(ref.current, config).catch(() => {});
  }, [config]);
  const p = paperDots(config);
  const side = `${(p.left / (config.width * p.mm)) * 100}%`;
  return (
    <figure className="grid w-full max-w-[280px] justify-items-center max-md:mt-7">
      <div className="pr-slot" aria-hidden />
      <div className="-mt-[9px] w-[86%] overflow-hidden px-3 pb-4 [margin-inline:-12px]">
        <div data-out={out || undefined} className="pr-paper" style={{ padding: `26px ${side} 14px` }}>
          {/* etiqueta alta: só o começo dela, que é onde está o teste. O tamanho já vem certo, senão a animação do papel conta com o errado */}
          <div className="max-h-[64px] overflow-hidden md:max-h-[220px]">
            <canvas ref={ref} width={p.width} height={testHeight(config)} role="img" aria-label="Teste certo: uma barra preta de cada lado e, no meio, Teste Vitraa e uma linha com acentos" className="block h-auto w-full" />
          </div>
        </div>
      </div>
      <Caption hide={!out}>Assim, com branco dos dois lados</Caption>
    </figure>
  );
}
