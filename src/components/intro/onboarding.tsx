"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { Emoji } from "@/components/brand/emoji";
import { WORDMARK_TAG_PATH } from "@/components/brand/wordmark-path";
import { COUPON_TONES, StubValue } from "@/components/site/coupon-stub";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Slide = { title: string; body: string; art: ReactNode };

const SLIDES: Slide[] = [
  {
    title: "A vitrine de Rinópolis no seu bolso",
    body: "Lojas, restaurantes, farmácias e serviços da cidade reunidos num só app.",
    art: <ShopWindowArt />,
  },
  {
    title: "Cupons das lojas daqui",
    body: "Descontos, frete grátis e brindes que o comércio da cidade cria para você.",
    art: <CouponsArt />,
  },
  {
    title: "Peça pelo WhatsApp, direto com a loja",
    body: "Monte a sacola, envie o pedido e combine entrega ou retirada com quem vende.",
    art: <ChatArt />,
  },
];

/** Atraso da entrada de cada peça da ilustração */
const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * Boas-vindas do primeiro acesso (celular): três telas que deslizam com o dedo
 * (scroll-snap nativo), pontinhos, "Pular" e, no fim, "Começar a explorar".
 * No computador (só com ?intro=1) aparece como um cartão no meio da tela.
 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // telas já alcançadas: a ilustração entra uma vez, quando a tela aparece
  const [reach, setReach] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const last = index === SLIDES.length - 1;

  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    // foco no próprio diálogo (leitor de tela anuncia as boas-vindas), sem anel no botão
    dialog.current?.focus({ preventScroll: true });
    return () => {
      html.style.overflow = prev;
    };
  }, []);

  function close() {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onDone, 260);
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
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight" && index < SLIDES.length - 1) go(index + 1);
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
        "onboard fixed inset-0 z-[120] bg-bg outline-none lg:grid lg:place-items-center lg:bg-ink/45",
        leaving && "onboard-out",
      )}
    >
      <div className="flex h-dvh w-full flex-col bg-bg lg:h-[min(780px,92dvh)] lg:w-[400px] lg:overflow-hidden lg:rounded-[30px] lg:shadow-pop">
        <div className="flex h-14 shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)]">
          <Wordmark className="h-[19px] text-brand" />
          <button
            type="button"
            onClick={close}
            className={cn(
              "-mr-2 rounded-full px-3 py-2 text-[14px] font-semibold text-fg-2 transition-opacity hover:text-ink",
              last && "pointer-events-none opacity-0",
            )}
            tabIndex={last ? -1 : undefined}
          >
            Pular
          </button>
        </div>

        <div
          ref={track}
          onScroll={onScroll}
          className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        >
          {SLIDES.map((s, i) => (
            <section
              key={s.title}
              aria-roledescription="tela"
              aria-label={`${i + 1} de ${SLIDES.length}`}
              aria-hidden={i !== index}
              data-active={i <= reach}
              className="onboard-slide flex w-full shrink-0 snap-center snap-always flex-col"
            >
              <div className="relative grid min-h-0 flex-1 place-items-center overflow-hidden">
                <div aria-hidden className="onboard-glow absolute size-[300px] rounded-full bg-coral-soft" />
                <div className="onboard-art relative">{s.art}</div>
              </div>
              <div className="shrink-0 px-7 pb-2 pt-4 text-center">
                <h2 className="mx-auto max-w-[330px] text-balance text-[26px] font-extrabold leading-[1.1] tracking-[-0.03em] text-ink">
                  {s.title}
                </h2>
                <p className="mx-auto mt-3 max-w-[320px] text-pretty text-[15px] leading-relaxed text-fg-2">{s.body}</p>
              </div>
            </section>
          ))}
        </div>

        <div className="shrink-0 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
          <div className="mb-5 flex justify-center gap-1.5">
            {SLIDES.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => go(i)}
                aria-label={`Ir para a tela ${i + 1}`}
                aria-current={i === index ? "step" : undefined}
                className="grid h-6 place-items-center px-0.5"
              >
                <span
                  className={cn(
                    "block h-2 rounded-full transition-[width,background-color] duration-300 ease-[var(--ease-out-quint)]",
                    i === index ? "w-6 bg-brand" : "w-2 bg-ink/15",
                  )}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => (last ? close() : go(index + 1))}
            className={buttonClass("primary", "lg", "h-[54px] w-full text-[16px] font-semibold")}
          >
            {last ? "Começar a explorar" : "Continuar"}
          </button>
          <div className={cn("mt-1 flex h-11 items-center justify-center", !last && "invisible")}>
            <Link
              href="/entrar"
              onClick={close}
              tabIndex={last ? undefined : -1}
              className="rounded-full px-3 py-2 text-[14px] text-fg-2"
            >
              Já tem conta? <span className="font-semibold text-coral">Entrar</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Ilustrações (feitas com a própria interface, sem imagens extras) ---------- */

/** Etiqueta da marca (o pingo do "i") em vetor, recortada do logotipo */
function BrandTag({ className }: { className?: string }) {
  return (
    <svg viewBox="76.4 0.4 40.2 36" aria-hidden className={className}>
      <path d={WORDMARK_TAG_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

const SHELF = [
  { emoji: "👗", label: "Moda" },
  { emoji: "🍕", label: "Comida" },
  { emoji: "💊", label: "Farmácia" },
  { emoji: "💐", label: "Flores" },
];

function ShopWindowArt() {
  return (
    <div className="relative w-[252px]">
      <div className="ob-item overflow-hidden rounded-[26px] bg-card shadow-pop" style={d(0)}>
        {/* toldo listrado da vitrine */}
        <div className="flex">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className={cn("h-9 flex-1 rounded-b-[14px]", i % 2 ? "bg-card" : "bg-brand")} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5 p-4 pt-3.5">
          {SHELF.map((s, i) => (
            <div key={s.label} className="ob-item flex flex-col items-center gap-1 rounded-2xl bg-bg py-3" style={d(140 + i * 70)}>
              <Emoji char={s.emoji} eager className="text-[38px]" />
              <span className="text-[11.5px] font-semibold text-fg-2">{s.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="ob-item absolute -right-5 -top-6" style={d(480)}>
        <BrandTag className="ob-swing w-[62px] text-brand drop-shadow-[0_8px_10px_rgb(150_30_10/.25)]" />
      </div>
    </div>
  );
}

const STUBS = [
  { type: "PERCENT", value: 15, title: "Na 1ª compra", rot: "-6deg", x: "-10px" },
  { type: "FREE_DELIVERY", value: 0, title: "Acima de R$ 40", rot: "4deg", x: "14px" },
  { type: "GIFT", value: 0, title: "Na retirada", rot: "-2deg", x: "-4px" },
] as const;

function CouponsArt() {
  return (
    <div className="flex flex-col items-center gap-3">
      {STUBS.map((s, i) => {
        const tone = COUPON_TONES[s.type];
        return (
          <div key={s.type} style={{ transform: `translateX(${s.x}) rotate(${s.rot})` }}>
            <div className="ob-item flex h-[74px] w-[236px] overflow-hidden rounded-2xl bg-card shadow-pop" style={d(i * 120)}>
              <div className={cn("relative grid w-[88px] shrink-0 place-items-center", tone.bg, tone.text)}>
                <StubValue type={s.type} value={s.value} />
                {/* picote entre o canhoto e o cupom */}
                <span className="absolute -right-[7px] -top-[7px] size-[14px] rounded-full bg-bg" />
                <span className="absolute -bottom-[7px] -right-[7px] size-[14px] rounded-full bg-bg" />
              </div>
              <div className="flex min-w-0 flex-col justify-center gap-1.5 border-l-2 border-dashed border-line-2 px-3.5">
                <span className="truncate text-[12.5px] font-semibold text-ink">{s.title}</span>
                <span className={cn("w-fit rounded-full px-2.5 py-1 text-[10.5px] font-bold", tone.bg, tone.text)}>Pegar cupom</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ChatArt() {
  return (
    <div className="relative w-[256px] pb-5">
      <div className="ob-item overflow-hidden rounded-[24px] bg-[#efeae2] shadow-pop" style={d(0)}>
        <div className="flex items-center gap-2.5 bg-[#008069] px-3.5 py-3 text-white">
          <span className="grid size-8 place-items-center rounded-full bg-white/20 text-[18px]">
            <Emoji char="🏪" eager />
          </span>
          <span className="leading-tight">
            <span className="block text-[13px] font-semibold">Sua loja favorita</span>
            <span className="block text-[11px] text-white/80">online</span>
          </span>
        </div>
        <div className="space-y-2 p-3 pb-4 text-[12px] leading-snug text-ink">
          <div className="ob-item ml-auto w-fit max-w-[88%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-2.5 py-2 shadow-key" style={d(220)}>
            <p className="font-semibold">Pedido pelo Vitraa</p>
            <p>1× Pizza grande · R$ 49,90</p>
            <p>Entrega: Rua Tiradentes, 88</p>
            <p className="mt-0.5 text-right text-[10px] text-fg-3">
              19:42 <span className="text-[#53bdeb]">✓✓</span>
            </p>
          </div>
          <div className="ob-item w-fit max-w-[80%] rounded-xl rounded-tl-sm bg-white px-2.5 py-2 shadow-key" style={d(620)}>
            <p>Recebido! Sai em 30 min 🛵</p>
            <p className="mt-0.5 text-right text-[10px] text-fg-3">19:43</p>
          </div>
        </div>
      </div>
      <div className="ob-item absolute -bottom-4 -left-14 w-[92px]" style={d(900)}>
        <Mascot sizes="96px" className="w-full drop-shadow-[0_10px_10px_rgb(120_40_10/.18)]" />
      </div>
    </div>
  );
}
