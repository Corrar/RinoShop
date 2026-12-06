"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  House,
  LayoutGrid,
  Loader2,
  QrCode,
  Search,
  Sparkles,
} from "lucide-react";
import { Field, Input, Select } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ColorField, PendingButton, useActionForm, useHiddenInputValue } from "./fields";
import { PlacementPreview } from "./ad-preview";
import type { PreviewStore } from "./store-preview";

export type WizardAd = {
  id: string;
  type: string;
  name: string;
  description: string;
  pricePerDay: number;
  maxActive: number;
  remainingNow: number;
};

type Availability = {
  ok: boolean;
  message?: string;
  remaining?: number;
  maxActive?: number;
  total?: number;
  endDay?: string;
};

const ICONS: Record<string, typeof House> = {
  HOME_HERO: House,
  HOME_FEATURED: Sparkles,
  CATEGORY_TOP: LayoutGrid,
  SEARCH_TOP: Search,
};

const AD_SWATCHES = ["#FFB938", "#C9B8FF", "#12B886", "#EE5641", "#DE48AD", "#6CC4FF", "#E8E6E1", "#FF7A45", "#5A67D8", "#2D2D2B"];
const CTAS = ["Ver loja", "Pegar cupom", "Pedir agora", "Ver ofertas", "Chamar no WhatsApp", "Agendar"];
const DAY_OPTIONS = [3, 7, 15, 30];
const STEPS = ["Onde aparecer", "Seu anúncio", "Período", "Pagamento"];

export function PromotionWizard({
  ads,
  initialType,
  store,
  coupons,
  today,
  maxDay,
  checkAvailability,
  checkout,
}: {
  ads: WizardAd[];
  initialType?: string;
  store: PreviewStore & { logoUrl: string | null };
  coupons: { id: string; code: string; title: string }[];
  today: string;
  maxDay: string;
  checkAvailability: (input: { adProductId: string; startDay: string; days: number }) => Promise<Availability>;
  checkout: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(checkout);
  const formRef = useRef<HTMLFormElement>(null);
  const initial = ads.find((a) => a.type === initialType) ?? ads[0];
  const [step, setStep] = useState(initialType && initial ? 1 : 0);
  const [adId, setAdId] = useState(initial?.id ?? "");
  const ad = ads.find((a) => a.id === adId);

  const [title, setTitle] = useState(store.name.slice(0, 40));
  const [subtitle, setSubtitle] = useState(store.tagline.slice(0, 70));
  const [bgColor, setBgColor] = useState(store.brandColor);
  const [cta, setCta] = useState("Ver loja");
  const [couponId, setCouponId] = useState("");
  const [startDay, setStartDay] = useState(today);
  const [days, setDays] = useState(7);
  const [stepError, setStepError] = useState<string | null>(null);
  const imageUrl = useHiddenInputValue(formRef, "imageUrl", "");

  const coupon = coupons.find((c) => c.id === couponId);
  const creative = {
    title,
    subtitle,
    bgColor,
    imageUrl: ad?.type === "HOME_HERO" && imageUrl ? imageUrl : null,
    ctaLabel: cta,
    couponCode: coupon?.code ?? null,
  };

  // disponibilidade ao vivo
  const key = `${adId}|${startDay}|${days}`;
  const [avail, setAvail] = useState<{ key: string; data: Availability } | null>(null);
  useEffect(() => {
    if (!adId || !startDay || !days) return;
    let alive = true;
    const t = window.setTimeout(() => {
      checkAvailability({ adProductId: adId, startDay, days })
        .then((data) => alive && setAvail({ key: `${adId}|${startDay}|${days}`, data }))
        .catch(() => alive && setAvail({ key: `${adId}|${startDay}|${days}`, data: { ok: false, message: "Não foi possível verificar agora." } }));
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [adId, startDay, days, checkAvailability]);
  const checking = !avail || avail.key !== key;
  const availability = checking ? null : avail.data;
  const total = (ad?.pricePerDay ?? 0) * days;

  function validate(s: number) {
    if (s === 0 && !ad) return "Escolha onde quer aparecer.";
    if (s === 1 && title.trim().length < 3) return "Escreva um título com pelo menos 3 letras.";
    if (s === 2) {
      if (checking) return "Aguarde a verificação das vagas…";
      if (!availability?.ok) return availability?.message ?? "Período indisponível.";
    }
    return null;
  }
  function go(to: number) {
    if (to > step) {
      for (let s = step; s < to; s++) {
        const e = validate(s);
        if (e) {
          setStepError(e);
          setStep(s);
          return;
        }
      }
    }
    setStepError(null);
    setStep(to);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        if (step < 3) {
          e.preventDefault();
          go(step + 1);
          return;
        }
        onSubmit(e);
      }}
      className="grid scroll-mt-20 gap-6"
    >
      <input type="hidden" name="adProductId" value={adId} />
      <input type="hidden" name="startDay" value={startDay} />
      <input type="hidden" name="days" value={days} />
      <input type="hidden" name="ctaLabel" value={cta} />
      <input type="hidden" name="couponId" value={couponId} />

      {/* progresso */}
      <ol className="grid grid-cols-4 gap-1.5">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => go(i)}
              className={cn("grid w-full gap-1.5 text-left", i > step && "opacity-50")}
            >
              <span className={cn("h-1.5 rounded-full", i <= step ? "bg-coral" : "bg-sunken")} />
              <span className="hidden text-[12px] font-medium text-fg-2 sm:block">
                {i + 1}. {label}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="-mt-3 text-[12.5px] text-fg-3 sm:hidden">
        Passo {step + 1} de 4 · {STEPS[step]}
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="grid gap-5">
          {/* PASSO 1 */}
          <section className={cn("grid gap-3", step !== 0 && "hidden")}>
            <h2 className="font-display text-xl font-semibold tracking-tight">Onde você quer aparecer?</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {ads.map((a) => {
                const Icon = ICONS[a.type] ?? Sparkles;
                const active = a.id === adId;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setAdId(a.id);
                      setStepError(null);
                    }}
                    className={cn(
                      "grid content-start gap-3 rounded-3xl border-[.5px] p-5 text-left transition-all duration-200 ease-spring",
                      active ? "border-fg bg-raised shadow-pop" : "border-line-2 bg-card shadow-mat hover:-translate-y-0.5",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={cn("grid size-10 place-items-center rounded-2xl", active ? "bg-coral text-white" : "bg-sunken text-fg-2")}>
                        <Icon className="size-5" />
                      </span>
                      {active && (
                        <span className="grid size-6 place-items-center rounded-full bg-fg text-ink">
                          <Check className="size-3.5" />
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="font-display text-[17px] font-semibold tracking-tight">{a.name}</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-fg-3">{a.description}</p>
                    </div>
                    <div className="flex items-end justify-between gap-2 border-t-[.5px] border-line pt-3">
                      <span>
                        <b className="font-display text-[22px] tracking-tight">{money(a.pricePerDay)}</b>
                        <span className="text-[12px] text-fg-3"> /dia</span>
                      </span>
                      <span className={cn("text-[12px] font-medium", a.remainingNow > 0 ? "text-mint" : "text-amber")}>
                        {a.remainingNow > 0
                          ? `${a.remainingNow} de ${a.maxActive} vagas livres hoje`
                          : "Lotado hoje — agende"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* PASSO 2 */}
          <section className={cn("grid gap-4 rounded-3xl border-[.5px] border-line-2 bg-card p-5 shadow-mat sm:p-6", step !== 1 && "hidden")}>
            <h2 className="font-display text-xl font-semibold tracking-tight">Monte seu anúncio</h2>
            <Field label="Título" htmlFor="ad-title" error={err("title")} hint={`Curto e direto. Ex.: “Smash duplo por R$ 24,90”. ${title.length}/40`}>
              <Input id="ad-title" name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} />
            </Field>
            <Field label="Subtítulo (opcional)" htmlFor="ad-subtitle" error={err("subtitle")} hint={`${subtitle.length}/70`}>
              <Input id="ad-subtitle" name="subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={70} placeholder="Só esta semana, entrega grátis no Centro" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Texto do botão" htmlFor="ad-cta">
                <Select id="ad-cta" value={cta} onChange={(e) => setCta(e.target.value)}>
                  {CTAS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Ligar a um cupom (opcional)" htmlFor="ad-coupon" hint={coupons.length ? "O código aparece no anúncio." : "Você ainda não tem cupons."}>
                <Select
                  id="ad-coupon"
                  value={couponId}
                  onChange={(e) => {
                    setCouponId(e.target.value);
                    if (e.target.value && cta === "Ver loja") setCta("Pegar cupom");
                  }}
                  disabled={!coupons.length}
                >
                  <option value="">Sem cupom</option>
                  {coupons.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Cor de fundo" error={err("bgColor")}>
              <ColorField name="bgColor" value={bgColor} onChange={setBgColor} swatches={AD_SWATCHES} />
            </Field>
            <div className={cn(ad?.type !== "HOME_HERO" && "hidden")}>
              <Field label="Imagem de fundo (opcional)" hint="Foto do produto ou da fachada. Se enviar, ela substitui a cor de fundo." error={err("imageUrl")}>
                <ImageInput name="imageUrl" aspect="banner" label="Enviar imagem do banner" />
              </Field>
            </div>
          </section>

          {/* PASSO 3 */}
          <section className={cn("grid gap-5 rounded-3xl border-[.5px] border-line-2 bg-card p-5 shadow-mat sm:p-6", step !== 2 && "hidden")}>
            <h2 className="font-display text-xl font-semibold tracking-tight">Quando e por quanto tempo?</h2>
            <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
              <Field label="Começa em" htmlFor="ad-start" error={err("startDay")}>
                <Input
                  id="ad-start"
                  type="date"
                  value={startDay}
                  min={today}
                  max={maxDay}
                  onChange={(e) => setStartDay(e.target.value || today)}
                />
              </Field>
              <Field label="Quantos dias" error={err("days")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DAY_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDays(d)}
                      className={cn(
                        "h-11 rounded-full px-4 text-[13.5px] font-medium transition-colors",
                        days === d ? "bg-fg text-ink shadow-key" : "bg-sunken text-fg-2 shadow-hi hover:text-fg",
                      )}
                    >
                      {d} dias
                    </button>
                  ))}
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={days}
                    onChange={(e) => setDays(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                    className="w-20 text-center"
                    aria-label="Outro número de dias"
                  />
                </div>
              </Field>
            </div>

            <div className="grid gap-3 rounded-2xl bg-sunken p-4">
              <div className="flex items-center justify-between gap-3 text-[13.5px]">
                <span className="text-fg-2">
                  {money(ad?.pricePerDay ?? 0)} × {days} {days === 1 ? "dia" : "dias"}
                </span>
                <b className="font-display text-[26px] tracking-tight">{money(total)}</b>
              </div>
              <div className="flex items-center gap-2 border-t-[.5px] border-line pt-3 text-[13px]">
                {checking ? (
                  <>
                    <Loader2 className="size-4 animate-spin text-fg-3" />
                    <span className="text-fg-3">Verificando vagas…</span>
                  </>
                ) : availability?.ok ? (
                  <>
                    <Check className="size-4 text-mint" />
                    <span>
                      <b className="text-mint">
                        {availability.remaining} {availability.remaining === 1 ? "vaga livre" : "vagas livres"}
                      </b>{" "}
                      <span className="text-fg-3">
                        de {date(`${startDay}T12:00:00`, { day: "2-digit", month: "short" })} até{" "}
                        {date(`${availability.endDay}T12:00:00`, { day: "2-digit", month: "short" })}
                      </span>
                    </span>
                  </>
                ) : (
                  <>
                    <CircleAlert className="size-4 text-amber" />
                    <span className="text-amber">{availability?.message}</span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* PASSO 4 */}
          <section className={cn("grid gap-4 rounded-3xl border-[.5px] border-line-2 bg-card p-5 shadow-mat sm:p-6", step !== 3 && "hidden")}>
            <h2 className="font-display text-xl font-semibold tracking-tight">Confira e pague com PIX</h2>
            <dl className="grid gap-2 text-[13.5px]">
              {[
                ["Onde", ad?.name ?? "—"],
                ["Título", title],
                ["Período", availability?.endDay ? `${date(`${startDay}T12:00:00`)} a ${date(`${availability.endDay}T12:00:00`)} (${days} dias)` : `${days} dias`],
                ["Cupom", coupon ? coupon.code : "Nenhum"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b-[.5px] border-line pb-2">
                  <dt className="text-fg-3">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 pt-1">
                <dt className="text-fg-2">Total</dt>
                <dd className="font-display text-[28px] font-bold tracking-tight">{money(total)}</dd>
              </div>
            </dl>
            <p className="flex items-start gap-2 rounded-2xl bg-sunken p-3 text-[12.5px] leading-relaxed text-fg-3">
              <CalendarDays className="mt-0.5 size-4 shrink-0" />
              Depois do pagamento, nossa equipe confere o anúncio (normalmente em poucas horas) e ele entra no ar na data
              escolhida. Se for recusado, devolvemos o valor.
            </p>
          </section>

          {(stepError || state?.message) && (
            <div className="grid gap-2">
              {stepError && <FormMessage state={{ ok: false, message: stepError }} />}
              <FormMessage state={state} />
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {step > 0 ? (
              <Button type="button" variant="ghost" size="lg" onClick={() => go(step - 1)}>
                <ArrowLeft className="size-4" /> Voltar
              </Button>
            ) : (
              <span />
            )}
            {step < 3 ? (
              <Button type="button" size="lg" onClick={() => go(step + 1)}>
                Continuar <ArrowRight className="size-4" />
              </Button>
            ) : (
              <PendingButton pending={pending} variant="coral" size="lg" pendingText="Gerando PIX…" disabled={!availability?.ok}>
                <QrCode className="size-4" /> Pagar {money(total)} com PIX
              </PendingButton>
            )}
          </div>
        </div>

        <aside className="grid gap-3 lg:sticky lg:top-6">
          <span className="eyebrow">Prévia de como vai aparecer</span>
          {ad ? (
            <PlacementPreview type={ad.type} creative={creative} store={store} />
          ) : (
            <p className="text-sm text-fg-3">Escolha um lugar para ver a prévia.</p>
          )}
        </aside>
      </div>
    </form>
  );
}
