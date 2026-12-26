"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { Emoji } from "@/components/brand/emoji";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";

export type Slide = { tag: string; title: string; body: string; art: ReactNode };

export const SLIDES: Slide[] = [
  {
    tag: "A Região",
    title: "O comércio da Região, num só lugar.",
    body: "Lojas, restaurantes, farmácias e serviços, com horário e endereço à mão.",
    art: <CityArt />,
  },
  {
    tag: "Cupons",
    title: "Desconto de quem é daqui.",
    body: "Cupons do comércio da Região. O desconto entra na sacola na hora.",
    art: <CouponsArt />,
  },
  {
    tag: "Pedidos",
    title: "Pediu, a loja já recebe.",
    body: "Monte a sacola e envie pelo WhatsApp. Entrega ou retirada, direto com quem vende.",
    art: <OrderArt />,
  },
];

/** Atraso da entrada de cada peça da ilustração */
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * Boas-vindas do primeiro acesso (celular), no mesmo desenho calmo do Perfil:
 * fundo cinza quente, um cartão branco grande por tela, pílulas com contorno,
 * barras finas de progresso no topo e títulos fortes. Desliza com o dedo
 * (scroll-snap nativo). A partir de 1024px entra o OnboardingDesktop.
 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const dialog = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // telas já alcançadas: a ilustração entra uma vez, quando a tela aparece
  const [reach, setReach] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const last = index === SLIDES.length - 1;

  // foco no próprio diálogo (leitor de tela anuncia as boas-vindas), Tab preso nele e Esc de onde o foco estiver
  useModal(dialog, close);
  // "Entrar" fecha e abre a página no lugar das boas-vindas
  useBackToClose(!leaving, close, { links: { box: dialog, visit: (to) => router.replace(to) } });

  function close() {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onDone, 280);
  }

  function go(i: number) {
    const el = track.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
  }

  function onScroll() {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const pos = el.scrollLeft / el.clientWidth;
    setIndex(Math.round(pos));
    setReach((r) => Math.max(r, Math.floor(pos + 0.7)));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight" && index < SLIDES.length - 1) go(index + 1);
    else if (e.key === "ArrowLeft" && index > 0) go(index - 1);
  }

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Boas-vindas ao Vitraa"
      onKeyDown={onKeyDown}
      className={cn(
        "theme-light onboard fixed inset-0 z-[120] bg-bg outline-none roomy:grid roomy:place-items-center roomy:bg-black/40 roomy:backdrop-blur-sm",
        leaving && "onboard-out",
      )}
    >
      <div className="flex h-dvh w-full flex-col bg-bg roomy:h-[min(820px,92dvh)] roomy:w-[440px] roomy:overflow-hidden roomy:rounded-[34px] roomy:shadow-pop">
        {/* progresso em barras finas + marca e "Pular" */}
        <div className="shrink-0 px-5 pt-[max(14px,env(safe-area-inset-top))] flat:px-[max(20px,env(safe-area-inset-left),env(safe-area-inset-right))] flat:pt-[max(10px,env(safe-area-inset-top))]">
          <div className="flex gap-1.5" aria-hidden>
            {SLIDES.map((s, i) => (
              <span key={s.tag} className="h-[3px] flex-1 overflow-hidden rounded-full bg-ink/10">
                <span
                  className="block h-full rounded-full bg-ink transition-[width] duration-500 ease-[var(--ease-out-quint)]"
                  style={{ width: i <= index ? "100%" : "0%" }}
                />
              </span>
            ))}
          </div>
          <div className="flex h-14 items-center justify-between flat:h-11">
            <Wordmark className="h-[17px] text-brand" />
            {last ? (
              <Link href="/entrar" onClick={close} className={cn(TOP_PILL, "border-ink text-ink")}>
                Entrar
              </Link>
            ) : (
              <button type="button" onClick={close} className={cn(TOP_PILL, "border-line-2 text-fg-2 hover:border-ink hover:text-ink")}>
                Pular
              </button>
            )}
          </div>
        </div>

        <div
          ref={track}
          onScroll={onScroll}
          className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        >
          {SLIDES.map((s, i) => (
            <section
              key={s.tag}
              aria-roledescription="tela"
              aria-label={`${i + 1} de ${SLIDES.length}: ${s.title}`}
              aria-hidden={i !== index}
              data-active={i <= reach}
              className="onboard-slide flex w-full shrink-0 snap-center snap-always flex-col px-5 flat:flex-row flat:items-stretch flat:gap-6 flat:px-[max(20px,env(safe-area-inset-left),env(safe-area-inset-right))]"
            >
              {/* o cartão da tela: a ilustração mora dentro dele */}
              <div className="relative min-h-[150px] flex-1 rounded-[30px] bg-card shadow-float flat:min-h-0 flat:flex-[1.15] flat:rounded-[26px]">
                <FitArt>{s.art}</FitArt>
              </div>
              <div className="shrink-0 px-1 pt-6 [@media(max-height:640px)]:pt-4 flat:flex flat:min-w-0 flat:flex-1 flat:flex-col flat:justify-center flat:pt-0">
                <span className="inline-flex h-7 items-center rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink [@media(max-height:640px)]:hidden">
                  {s.tag}
                </span>
                <h2 className="mt-3 text-balance text-[29px] font-bold leading-[1.06] tracking-[-0.035em] text-ink [@media(max-height:640px)]:mt-0 [@media(max-height:640px)]:text-[24px]">{s.title}</h2>
                <p className="mt-2 max-w-[340px] text-pretty text-[15.5px] leading-[1.5] text-fg-2 [@media(max-height:640px)]:text-[14px]">{s.body}</p>
              </div>
            </section>
          ))}
        </div>

        <div className="shrink-0 px-5 pb-[max(18px,env(safe-area-inset-bottom))] pt-6 [@media(max-height:640px)]:pt-4 flat:flex flat:justify-end flat:px-[max(20px,env(safe-area-inset-left),env(safe-area-inset-right))] flat:pb-[max(12px,env(safe-area-inset-bottom))] flat:pt-3">
          <button
            type="button"
            onClick={() => (last ? close() : go(index + 1))}
            className="group flex h-[56px] w-full items-center flat:h-12 flat:w-[calc((100%-24px)/2.15)] flat:text-[15px] justify-center gap-2 rounded-full bg-ink text-[16px] font-semibold text-on-ink transition-[transform,background-color] duration-150 hover:bg-black active:scale-[.985]"
          >
            {last ? "Começar a explorar" : "Continuar"}
            <ArrowRight className="size-[18px] transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}

const TOP_PILL =
  "inline-flex h-8 items-center rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold transition-[color,border-color]";

/**
 * Ilustração no meio do cartão, encolhida por igual quando o cartão é mais baixo
 * (celulares pequenos): mede o cartão e a arte e aplica a escala que couber.
 */
function FitArt({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const b = box.current;
    const a = art.current;
    if (!b || !a) return;
    const fit = () => {
      // cresce um pouco em telas altas e encolhe nas baixas
      const s = Math.min(1.1, (b.clientHeight - 40) / a.offsetHeight, (b.clientWidth - 36) / a.offsetWidth);
      setScale(s > 0 ? s : 1);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    ro.observe(a);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={box}
      // trilhas presas ao tamanho do cartão: sem isso a linha do grid cresce até a altura da arte
      // (sem escala) e a ilustração encolhida desce e é cortada embaixo em telas baixas
      className="absolute inset-0 grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-[30px] flat:rounded-[26px]"
    >
      <div ref={art} className="w-[300px]" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/* ---------- Ilustrações: pedaços da própria interface, em miniatura ---------- */

function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-2.5 text-[11px] font-semibold text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

const STORES = [
  { emoji: "👗", name: "Moda feminina", sub: "Centro · aberta agora", tag: "Moda" },
  { emoji: "🍕", name: "Pizzaria", sub: "Entrega em 30–40 min", tag: "Comida" },
  { emoji: "💊", name: "Farmácia", sub: "Plantão até 22h", tag: "Saúde" },
];

export function CityArt() {
  return (
    <div>
      <div className="ob-item flex items-center justify-between" style={d(0)}>
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <MapPin className="size-3.5 text-brand" strokeWidth={2.6} />
          Comércio da Região
        </span>
        <span className="text-[11.5px] text-fg-2">lojas da Região</span>
      </div>
      {/* pílula segmentada, como nas abas do app */}
      <div className="ob-item mt-3.5 flex rounded-full bg-sunken p-1 text-[12px] font-medium" style={d(80)}>
        <span className="flex-1 rounded-full bg-white py-1.5 text-center text-ink shadow-[0_1px_3px_rgb(0_0_0/.12)]">Lojas</span>
        <span className="flex-1 py-1.5 text-center text-fg-2">Comida</span>
        <span className="flex-1 py-1.5 text-center text-fg-2">Serviços</span>
      </div>
      <ul className="mt-2.5">
        {STORES.map((s, i) => (
          <li
            key={s.name}
            className="ob-item flex items-center gap-3 border-b border-line py-3 last:border-0"
            style={d(180 + i * 90)}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-bg text-[24px]">
              <Emoji char={s.emoji} eager />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-ink">{s.name}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-fg-2">
                <span className="size-1.5 rounded-full bg-mint" />
                {s.sub}
              </span>
            </span>
            <Pill className="border-line-2 text-fg-2">{s.tag}</Pill>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CouponsArt() {
  return (
    <div>
      <div className="ob-item" style={d(0)}>
        <p className="text-[12.5px] font-medium text-fg-2">Você já economizou</p>
        <p className="mt-1 text-[40px] font-bold leading-none tracking-[-0.045em] tabular-nums text-ink">R$ 37,50</p>
      </div>
      {/* barra fina de uso */}
      <div className="ob-item mt-5" style={d(120)}>
        <div className="flex items-baseline justify-between text-[12.5px]">
          <span className="font-semibold text-ink">Cupons usados</span>
          <span className="font-semibold tabular-nums text-ink">4 de 6</span>
        </div>
        <div className="mt-2 h-[6px] overflow-hidden rounded-full bg-sunken">
          <div className="ob-bar h-full w-2/3 rounded-full bg-ink" />
        </div>
      </div>
      <ul className="mt-5 space-y-2">
        {[
          { tag: "15% OFF", text: "Na primeira compra", cls: "border-coral text-coral" },
          { tag: "Frete grátis", text: "Acima de R$ 40", cls: "border-mint text-mint" },
        ].map((c, i) => (
          <li key={c.tag} className="ob-item flex items-center gap-3 rounded-[16px] bg-bg px-3 py-2.5" style={d(240 + i * 100)}>
            <Pill className={c.cls}>{c.tag}</Pill>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{c.text}</span>
            <span className="text-[11.5px] font-semibold text-fg-2">Pegar</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STEPS = ["Enviado", "Confirmado", "A caminho"];

export function OrderArt() {
  return (
    <div className="relative pt-[54px]">
      {/* o Rino espia por cima do pedido */}
      <div className="ob-item absolute right-2 top-0 w-[78px]" style={d(700)}>
        <Mascot sizes="78px" className="w-full drop-shadow-[0_8px_8px_rgb(120_40_10/.14)]" />
      </div>
      <div className="ob-item relative rounded-[20px] bg-bg p-3.5" style={d(0)}>
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full bg-white text-[18px] shadow-key">
            <Emoji char="🍕" eager />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[13px] font-semibold text-ink">Pizzaria</span>
            <span className="flex items-center gap-1 text-[11px] text-fg-2">
              <span className="size-1.5 rounded-full bg-[#25d366]" /> no WhatsApp
            </span>
          </span>
          <Pill>#0428</Pill>
        </div>
        <div className="mt-3 space-y-1.5 text-[12px] leading-snug">
          <div className="ob-item ml-auto w-fit max-w-[90%] rounded-[14px] rounded-br-[5px] bg-ink px-3 py-2 text-on-ink" style={d(200)}>
            1× Pizza grande · R$ 49,90
            <span className="block text-white/60">Entrega · Rua Tiradentes, 88</span>
          </div>
          <div className="ob-item w-fit max-w-[85%] rounded-[14px] rounded-bl-[5px] bg-white px-3 py-2 text-ink shadow-key" style={d(520)}>
            Recebido! Sai em 30 minutos.
          </div>
        </div>
      </div>
      {/* acompanhamento: três passos com barra */}
      <div className="ob-item mt-4 px-1" style={d(340)}>
        <div className="flex justify-between text-[11.5px] font-semibold">
          {STEPS.map((s, i) => (
            <span key={s} className={cn("flex items-center gap-1", i < 2 ? "text-ink" : "text-fg-3")}>
              {i < 2 && <Check className="size-3" strokeWidth={3} />}
              {s}
            </span>
          ))}
        </div>
        <div className="mt-2 h-[6px] overflow-hidden rounded-full bg-sunken">
          <div className="ob-bar h-full w-[62%] rounded-full bg-ink" />
        </div>
      </div>
    </div>
  );
}
