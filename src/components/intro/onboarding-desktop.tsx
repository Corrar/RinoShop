"use client";


import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, MapPin, ShoppingBag, TicketPercent } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { Emoji } from "@/components/brand/emoji";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { cn } from "@/lib/utils";
import { CityArt, CouponsArt, OrderArt, SLIDES } from "./onboarding";

type Feature = { icon: ReactNode; title: string; body: string };
type Step = { eyebrow: string; title: string; body: string; art: ReactNode; tint: string; features?: Feature[] };

const ICON = "size-[20px] text-brand";

const STEPS: Step[] = [
  {
    eyebrow: "Boas-vindas",
    title: "Boas-vindas ao Vitraa.",
    body: "O app do comércio da Região. Tudo o que se vende por aqui, num só lugar.",
    art: <WelcomeArt />,
    tint: "rgb(235 59 37 / .16)",
    features: [
      { icon: <MapPin className={ICON} strokeWidth={2.2} />, title: "Lojas da Região", body: "Restaurantes, farmácias, moda e serviços, com horário e endereço." },
      { icon: <TicketPercent className={ICON} strokeWidth={2.2} />, title: "Cupons de quem é daqui", body: "O desconto entra na sacola na hora." },
      { icon: <ShoppingBag className={ICON} strokeWidth={2.2} />, title: "Pedido direto na loja", body: "Entrega ou retirada, falando com quem vende." },
    ],
  },
  { eyebrow: SLIDES[0].tag, title: SLIDES[0].title, body: SLIDES[0].body, art: <CityArt />, tint: "rgb(52 168 110 / .16)" },
  { eyebrow: SLIDES[1].tag, title: SLIDES[1].title, body: SLIDES[1].body, art: <CouponsArt />, tint: "rgb(242 110 80 / .18)" },
  { eyebrow: SLIDES[2].tag, title: SLIDES[2].title, body: SLIDES[2].body, art: <OrderArt />, tint: "rgb(37 211 102 / .14)" },
];

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * Boas-vindas no computador, no jeito das telas de apresentação da Apple: uma
 * folha grande e clara sobre o site desfocado. À esquerda, título grande, texto
 * curto e (na primeira) a lista de recursos com ícones; à direita, um palco que
 * troca de cena com profundidade e inclina de leve seguindo o mouse. Setas do
 * teclado, Enter e Esc funcionam; "Pular" fecha a qualquer momento.
 */
export function OnboardingDesktop({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [leaving, setLeaving] = useState(false);
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  // foco no próprio diálogo (leitor de tela anuncia as boas-vindas), Tab preso nele e Esc de onde o foco estiver
  useModal(dialog, close);
  // "Entrar" fecha e abre a página no lugar das boas-vindas
  useBackToClose(!leaving, close, { links: { box: dialog, visit: (to) => router.replace(to) } });

  function close() {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onDone, 320);
  }

  function go(i: number) {
    if (i < 0 || i >= STEPS.length || i === step) return;
    setDir(i > step ? 1 : -1);
    setStep(i);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") go(step + 1);
    else if (e.key === "ArrowLeft") go(step - 1);
    else if (e.key === "Enter" && e.target === dialog.current) (last ? close() : go(step + 1));
  }

  // o palco inclina alguns graus na direção do mouse
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const el = stage.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`);
  }
  function onPointerLeave() {
    stage.current?.style.setProperty("--ry", "0deg");
    stage.current?.style.setProperty("--rx", "0deg");
  }

  return (
    <div
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Boas-vindas ao Vitraa"
      onKeyDown={onKeyDown}
      className={cn("theme-light onboard obd fixed inset-0 z-[120] grid place-items-center p-6 outline-none short:p-4", leaving && "onboard-out")}
    >
      <div className="obd-sheet relative grid h-[min(660px,calc(100dvh-48px))] w-[min(1100px,100%)] short:h-[calc(100dvh-32px)] short:rounded-[28px] huge:h-[min(760px,calc(100dvh-96px))] huge:w-[1260px] grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] overflow-hidden rounded-[34px] bg-white">
        {/* texto */}
        <div className="flex min-h-0 flex-col px-12 pb-10 pt-9 xl:px-14 short:pb-6 short:pt-6 huge:px-16 huge:pb-12 huge:pt-11">
          <div className="flex items-center justify-between">
            <Wordmark className="h-[18px] text-brand" />
            <button
              type="button"
              onClick={close}
              className="rounded-full px-3 py-1.5 text-[13.5px] font-medium text-fg-2 transition-colors hover:bg-bg hover:text-ink"
            >
              Pular
            </button>
          </div>

          <div key={step} className="no-scrollbar my-auto min-h-0 overflow-y-auto py-6 short:py-3" aria-live="polite">
            <p className="obd-in text-[14px] font-semibold text-brand" style={d(0)}>
              {s.eyebrow}
            </p>
            <h2
              className="obd-in mt-2.5 text-balance text-[clamp(38px,4.1vw,54px)] font-bold short:text-[clamp(32px,3.4vw,44px)] huge:text-[62px] leading-[1.02] tracking-[-0.045em] text-ink"
              style={d(60)}
            >
              {s.title}
            </h2>
            <p className="obd-in mt-4 max-w-[420px] text-pretty text-[17.5px] leading-[1.5] text-fg-2 short:mt-3 short:text-[16px] huge:max-w-[480px] huge:text-[19px]" style={d(130)}>
              {s.body}
            </p>
            {s.features && (
              <ul className="mt-8 grid max-w-[440px] gap-5 [@media(max-height:720px)]:mt-5 [@media(max-height:720px)]:gap-3.5 short:gap-3">
                {s.features.map((f, i) => (
                  <li key={f.title} className="obd-in flex items-start gap-4" style={d(220 + i * 80)}>
                    <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-brand/[.08] short:size-9 short:rounded-xl">{f.icon}</span>
                    <span className="min-w-0 pt-0.5">
                      <span className="block text-[16px] font-semibold tracking-[-0.01em] text-ink">{f.title}</span>
                      <span className="mt-0.5 block text-[14px] leading-snug text-fg-2 [@media(max-height:620px)]:hidden">{f.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2" role="tablist" aria-label="Telas">
              {STEPS.map((x, i) => (
                <button
                  key={x.eyebrow}
                  type="button"
                  role="tab"
                  aria-selected={i === step}
                  aria-label={`${i + 1} de ${STEPS.length}: ${x.eyebrow}`}
                  onClick={() => go(i)}
                  className="group grid h-6 place-items-center"
                >
                  <span
                    className={cn(
                      "block h-[7px] rounded-full transition-[width,background-color] duration-500 ease-[var(--ease-out-quint)]",
                      i === step ? "w-6 bg-ink" : "w-[7px] bg-ink/15 group-hover:bg-ink/35",
                    )}
                  />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {step > 0 && !last && (
                <button
                  type="button"
                  onClick={() => go(step - 1)}
                  aria-label="Voltar"
                  className="grid size-12 place-items-center rounded-full bg-bg text-ink transition-[background-color,transform] duration-150 hover:bg-sunken active:scale-95"
                >
                  <ArrowLeft className="size-[18px]" strokeWidth={2.4} />
                </button>
              )}
              {last && (
                <Link
                  href="/entrar"
                  onClick={close}
                  className="inline-flex h-12 items-center whitespace-nowrap rounded-full px-5 text-[15px] font-semibold text-ink transition-colors hover:bg-bg"
                >
                  Entrar
                </Link>
              )}
              <button
                type="button"
                onClick={() => (last ? close() : go(step + 1))}
                className="group inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full bg-ink pl-6 pr-5 text-[15px] font-semibold text-on-ink transition-[background-color,transform] duration-150 hover:bg-black active:scale-[.98]"
              >
                {last ? "Começar a explorar" : "Continuar"}
                <ArrowRight className="size-[17px] transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
              </button>
            </div>
          </div>
        </div>

        {/* palco */}
        <div
          className="obd-stage-wrap relative m-3 ml-0 overflow-hidden rounded-[26px] bg-bg"
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          style={{ "--tint": s.tint } as CSSProperties}
        >
          <div className="obd-tint absolute inset-0" aria-hidden />
          <div className="obd-dots absolute inset-0" aria-hidden />
          <div ref={stage} className="obd-tilt absolute inset-0 grid place-items-center">
            <div
              key={step}
              className="obd-scene onboard-slide"
              data-active="true"
              style={{ "--dir": dir } as CSSProperties}
              aria-hidden
            >
              {step === 0 ? (
                s.art
              ) : (
                <div className="w-[340px] origin-center scale-[1.12] rounded-[30px] bg-white p-6 xl:scale-[1.22] [@media(max-height:720px)]:scale-100 shadow-[0_30px_80px_-24px_rgb(30_28_24/.28),0_0_0_1px_rgb(30_28_24/.04)]">
                  {s.art}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const FLOATERS = [
  { char: "🍕", cls: "left-[6%] top-[14%] text-[46px]", d: 200, f: "0s" },
  { char: "👗", cls: "right-[8%] top-[10%] text-[40px]", d: 280, f: "-1.2s" },
  { char: "💊", cls: "left-[2%] bottom-[22%] text-[36px]", d: 360, f: "-2.1s" },
  { char: "🛒", cls: "right-[4%] bottom-[18%] text-[44px]", d: 440, f: "-0.6s" },
];

/** Primeira cena: o Rino no centro, com a cidade flutuando em volta */
function WelcomeArt() {
  return (
    <div className="relative grid h-[400px] w-[420px] place-items-center">
      <span className="obd-halo absolute left-1/2 top-1/2 size-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
      {FLOATERS.map((f) => (
        <span key={f.char} className={cn("ob-item absolute", f.cls)} style={d(f.d)}>
          <span
            className="obd-float grid size-[1.7em] place-items-center rounded-[0.5em] bg-white shadow-[0_14px_30px_-12px_rgb(30_28_24/.3)]"
            style={{ animationDelay: f.f }}
          >
            <Emoji char={f.char} eager className="size-[1em]" />
          </span>
        </span>
      ))}
      <div className="ob-item relative w-[230px]" style={d(0)}>
        <Mascot sizes="230px" className="w-full drop-shadow-[0_24px_26px_rgb(120_40_10/.22)]" />
      </div>
      <span
        className="ob-item absolute bottom-[6%] left-1/2 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-[13.5px] font-semibold text-ink shadow-[0_10px_24px_-10px_rgb(30_28_24/.3)]"
        style={d(520)}
      >
        <MapPin className="size-3.5 text-brand" strokeWidth={2.6} />
        Comércio da Região
      </span>
    </div>
  );
}
