"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  House,
  LayoutGrid,
  Loader2,
  Package,
  QrCode,
  Search,
  Sparkles,
  Ticket,
  Type,
} from "lucide-react";
import { Field, Input, Select } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ColorField, scrollToTopOf, useActionForm, useHiddenInputValue } from "./fields";
import { PlacementPreview } from "./ad-preview";
import type { PreviewStore } from "./store-preview";
import type { AdTemplate } from "@/lib/ad-templates";
import { parseAdDraft, type AdDraft } from "@/lib/ad-draft";
import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";

/** Guarda o rascunho com a hora (para expirar depois de alguns dias) */
function saveDraft(store: LocalStore<AdDraft | null>, d: Omit<AdDraft, "savedAt">) {
  store.set({ ...d, savedAt: Date.now() });
}

/** Anúncio vindo de "Repetir" / "Renovar" um destaque anterior */
export type WizardInitial = {
  type: string;
  title: string;
  subtitle: string;
  bgColor: string;
  imageUrl: string;
  ctaLabel: string;
  couponId: string;
  days: number;
  startDay: string;
};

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

const AD_SWATCHES = ["#EA1D2C", "#FF5A1F", "#FCBB00", "#50A773", "#2F80ED", "#8C3FE6", "#E0457B", "#1A1A1A", "#F5F5F5"];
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
  initial,
  storeId,
  templates,
  findNextFreeStart,
}: {
  ads: WizardAd[];
  initialType?: string;
  initial?: WizardInitial;
  storeId: string;
  templates: AdTemplate[];
  findNextFreeStart: (input: { adProductId: string; startDay: string; days: number }) => Promise<string | null>;
  store: PreviewStore & { logoUrl: string | null };
  coupons: { id: string; code: string; title: string }[];
  today: string;
  maxDay: string;
  checkAvailability: (input: { adProductId: string; startDay: string; days: number }) => Promise<Availability>;
  checkout: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(checkout);
  const formRef = useRef<HTMLFormElement>(null);
  const firstAd = ads.find((a) => a.type === (initial?.type ?? initialType)) ?? ads[0];
  // repetir: o anúncio já está pronto, vai direto para as datas
  const [step, setStep] = useState(initial && firstAd ? 2 : initialType && firstAd ? 1 : 0);
  const [adId, setAdId] = useState(firstAd?.id ?? "");
  const ad = ads.find((a) => a.id === adId);

  const brand = /^#[0-9a-fA-F]{6}$/.test(store.brandColor ?? "") ? store.brandColor! : "#EA1D2C";
  const [title, setTitle] = useState(initial?.title ?? store.name.slice(0, 40));
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? store.tagline.slice(0, 70));
  const [bgColor, setBgColor] = useState(initial?.bgColor ?? brand);
  const [cta, setCta] = useState(initial?.ctaLabel ?? "Ver loja");
  const [couponId, setCouponId] = useState(initial?.couponId ?? "");
  const [startDay, setStartDay] = useState(initial?.startDay ?? today);
  const [days, setDays] = useState(initial?.days ?? 7);
  const [stepError, setStepError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // imagem pré-preenchida (modelo, rascunho ou repetir): remonta o campo com ela
  const [imgSeed, setImgSeed] = useState({ key: 0, url: initial?.imageUrl ?? "" });
  const imageUrl = useHiddenInputValue(formRef, "imageUrl", initial?.imageUrl ?? "");

  /* rascunho no aparelho: sair no meio não perde o anúncio */
  const draftStore = useMemo(() => createLocalStore(`vitraa:destaque:${storeId}`, null, (v) => parseAdDraft(v)), [storeId]);
  const draft = useSyncExternalStore(draftStore.subscribe, draftStore.get, draftStore.getServer);
  const [touched, setTouched] = useState(false);
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setTouched(true);
      set(v);
    };
  const adType = ad?.type ?? "";
  useEffect(() => {
    if (!touched) return;
    saveDraft(draftStore, { adType, title, subtitle, bgColor, ctaLabel: cta, couponId, imageUrl, days });
  }, [touched, draftStore, adType, title, subtitle, bgColor, cta, couponId, imageUrl, days]);
  const offerDraft = !touched && !initial && draft && draft.title.trim().length >= 3 ? draft : null;

  function applyTemplate(t: AdTemplate) {
    setTouched(true);
    setPicked(t.id);
    setTitle(t.title);
    setSubtitle(t.subtitle);
    setCta(t.ctaLabel);
    setCouponId(t.couponId ?? "");
    setImgSeed((s) => ({ key: s.key + 1, url: t.imageUrl ?? "" }));
    setStepError(null);
  }
  function resumeDraft() {
    if (!draft) return;
    setTouched(true);
    const a = ads.find((x) => x.type === draft.adType);
    if (a) setAdId(a.id);
    setTitle(draft.title);
    setSubtitle(draft.subtitle);
    setBgColor(draft.bgColor);
    setCta(CTAS.includes(draft.ctaLabel) ? draft.ctaLabel : "Ver loja");
    setCouponId(coupons.some((c) => c.id === draft.couponId) ? draft.couponId : "");
    setDays(draft.days);
    setImgSeed((s) => ({ key: s.key + 1, url: draft.imageUrl }));
    setStepError(null);
    setStep(a ? 1 : 0);
  }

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

  // período lotado: procura a próxima data que cabe o período inteiro
  const [nextFree, setNextFree] = useState<{ key: string; day: string | null } | null>(null);
  const full = availability != null && !availability.ok && availability.remaining === 0;
  useEffect(() => {
    if (!full) return;
    let alive = true;
    findNextFreeStart({ adProductId: adId, startDay, days })
      .then((day) => alive && setNextFree({ key: `${adId}|${startDay}|${days}`, day }))
      .catch(() => alive && setNextFree({ key: `${adId}|${startDay}|${days}`, day: null }));
    return () => {
      alive = false;
    };
  }, [full, adId, startDay, days, findNextFreeStart]);
  const suggestion = full && nextFree?.key === key ? nextFree : null;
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
    scrollToTopOf(formRef.current);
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
        // pagamento: o rascunho já virou destaque
        draftStore.remove();
        onSubmit(e);
      }}
      className="grid scroll-mt-20 gap-6"
    >
      <input type="hidden" name="adProductId" value={adId} />
      <input type="hidden" name="startDay" value={startDay} />
      <input type="hidden" name="days" value={days} />
      <input type="hidden" name="ctaLabel" value={cta} />
      <input type="hidden" name="couponId" value={couponId} />

      {offerDraft && (
        <div className="flex flex-wrap items-center gap-3 rounded-[22px] bg-card p-4 shadow-float sm:px-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink">
            <CalendarDays className="size-[18px]" />
          </span>
          <p className="min-w-0 flex-1 text-[14px] leading-snug text-fg-2">
            <b className="block truncate font-semibold text-ink">Continuar o anúncio “{offerDraft.title}”?</b>
            Você começou a montar e não terminou. Está guardado neste aparelho.
          </p>
          <div className="flex gap-2 max-sm:w-full">
            <button
              type="button"
              onClick={() => draftStore.remove()}
              className="h-10 rounded-full border-[1.5px] border-line-2 px-4 text-[13.5px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink max-sm:flex-1"
            >
              Descartar
            </button>
            <button
              type="button"
              onClick={resumeDraft}
              className="h-10 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-opacity hover:opacity-90 max-sm:flex-1"
            >
              Continuar
            </button>
          </div>
        </div>
      )}

      {/* progresso */}
      <ol className="grid grid-cols-4 gap-2 rounded-[28px] bg-card p-4 shadow-float sm:p-5">
        {STEPS.map((label, i) => (
          <li key={label}>
            {/* no celular o rótulo some: o nome vai no aria-label e o toque ganha altura */}
            <button
              type="button"
              onClick={() => go(i)}
              aria-label={`Passo ${i + 1}: ${label}`}
              aria-current={i === step ? "step" : undefined}
              className="grid min-h-11 w-full content-center gap-2 text-left sm:min-h-0"
            >
              <span className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-ink" : "bg-sunken")} />
              <span
                className={cn(
                  "hidden items-center gap-1.5 text-[13px] font-semibold sm:flex",
                  i <= step ? "text-ink" : "text-fg-3",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold",
                    i < step ? "bg-ink text-on-ink" : i === step ? "border-[1.5px] border-ink text-ink" : "border-[1.5px] border-line-2 text-fg-3",
                  )}
                >
                  {i < step ? <Check className="size-3" /> : i + 1}
                </span>
                {label}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="-mt-3 px-1 text-[13px] font-medium text-fg-3 sm:hidden">
        Passo {step + 1} de 4 · {STEPS[step]}
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          {/* PASSO 1 */}
          <section className={cn("grid gap-3", step !== 0 && "hidden")}>
            <h2 className="px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">Onde você quer aparecer?</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {ads.map((a) => {
                const Icon = ICONS[a.type] ?? Sparkles;
                const active = a.id === adId;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setTouched(true);
                      setAdId(a.id);
                      setStepError(null);
                    }}
                    className={cn(
                      "grid content-start gap-3 rounded-[24px] border-[1.5px] bg-card p-5 text-left shadow-float transition-[border-color,transform] duration-200 active:scale-[.99]",
                      active ? "border-ink" : "border-transparent hover:border-line-2",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={cn("grid size-11 place-items-center rounded-full border-[1.5px]", active ? "border-ink bg-ink text-on-ink" : "border-ink text-ink")}>
                        <Icon className="size-[18px]" />
                      </span>
                      {active && (
                        <span className="grid size-6 place-items-center rounded-full bg-ink text-on-ink">
                          <Check className="size-3.5" />
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-[16px] font-semibold text-ink">{a.name}</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-fg-2">{a.description}</p>
                    </div>
                    <div className="flex flex-wrap items-end justify-between gap-2 border-t border-line pt-3">
                      <span className="whitespace-nowrap">
                        <b className="text-[22px] font-bold tracking-[-0.03em] text-ink">{money(a.pricePerDay)}</b>
                        <span className="text-[12px] text-fg-3"> /dia</span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
                          a.remainingNow > 0 ? "border-ink text-ink" : "border-line-2 text-fg-3",
                        )}
                      >
                        <span className={cn("size-1.5 rounded-full", a.remainingNow > 0 ? "bg-mint" : "bg-amber")} aria-hidden />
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
          <section className={cn("grid gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6", step !== 1 && "hidden")}>
            <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Monte seu anúncio</h2>
            {templates.length > 0 && (
              <div className="grid gap-2">
                <p className="text-[13.5px] font-medium text-fg-2">Comece com um modelo pronto e ajuste se quiser</p>
                <ul className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6" aria-label="Modelos de anúncio">
                  {templates.map((t) => {
                    const on = picked === t.id;
                    const Icon = t.kind === "coupon" ? Ticket : t.kind === "product" ? Package : Type;
                    return (
                      <li key={t.id} className="shrink-0">
                        <button
                          type="button"
                          onClick={() => applyTemplate(t)}
                          aria-pressed={on}
                          className={cn(
                            "flex h-14 max-w-[220px] items-center gap-2.5 rounded-[16px] border-[1.5px] bg-card py-1.5 pl-1.5 pr-3.5 text-left transition-[border-color,transform] active:scale-[.98]",
                            on ? "border-ink" : "border-line hover:border-line-2",
                          )}
                        >
                          {t.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={t.imageUrl} alt="" className="size-10 shrink-0 rounded-[11px] object-cover" />
                          ) : (
                            <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-sunken text-ink">
                              <Icon className="size-[18px]" />
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-[13.5px] font-semibold text-ink">{t.label}</span>
                            <span className="block text-[11.5px] text-fg-3">
                              {t.kind === "product" ? "Produto" : t.kind === "coupon" ? "Cupom" : "Texto pronto"}
                            </span>
                          </span>
                          {on && <Check className="size-4 shrink-0 text-ink" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <Field label="Título" htmlFor="ad-title" error={err("title")} hint={`Curto e direto. Ex.: “Smash duplo por R$ 24,90”. ${title.length}/40`}>
              <Input id="ad-title" name="title" value={title} onChange={(e) => edit(setTitle)(e.target.value)} maxLength={40} />
            </Field>
            <Field label="Subtítulo (opcional)" htmlFor="ad-subtitle" error={err("subtitle")} hint={`${subtitle.length}/70`}>
              <Input id="ad-subtitle" name="subtitle" value={subtitle} onChange={(e) => edit(setSubtitle)(e.target.value)} maxLength={70} placeholder="Só esta semana, entrega grátis no Centro" />
            </Field>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field label="Texto do botão" htmlFor="ad-cta">
                <Select id="ad-cta" value={cta} onChange={(e) => edit(setCta)(e.target.value)}>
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
                    edit(setCouponId)(e.target.value);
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
              <ColorField name="bgColor" value={bgColor} onChange={edit(setBgColor)} swatches={[...new Set([brand, ...AD_SWATCHES])]} />
            </Field>
            <div className={cn(ad?.type !== "HOME_HERO" && "hidden")}>
              <Field label="Imagem de fundo (opcional)" hint="Foto do produto ou da fachada. Se enviar, ela substitui a cor de fundo." error={err("imageUrl")}>
                <ImageInput key={imgSeed.key} name="imageUrl" defaultValue={imgSeed.url} aspect="banner" label="Enviar imagem do banner" crop />
              </Field>
            </div>
          </section>

          {/* PASSO 3 */}
          <section className={cn("grid gap-5 rounded-[28px] bg-card p-5 shadow-float sm:p-6", step !== 2 && "hidden")}>
            <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Quando e por quanto tempo?</h2>
            <div className="grid items-start gap-4 sm:grid-cols-[200px_1fr]">
              <Field label="Começa em" htmlFor="ad-start" error={err("startDay")}>
                <Input
                  id="ad-start"
                  type="date"
                  value={startDay}
                  min={today}
                  max={maxDay}
                  onChange={(e) => edit(setStartDay)(e.target.value || today)}
                />
              </Field>
              <Field label="Quantos dias" error={err("days")}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DAY_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => edit(setDays)(d)}
                      className={cn(
                        "h-11 rounded-full border-[1.5px] px-4 text-[14px] font-semibold transition-colors",
                        days === d ? "border-ink bg-ink text-on-ink" : "border-line-2 text-fg-2 hover:border-ink hover:text-ink",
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
                    onChange={(e) => edit(setDays)(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                    className="w-20 text-center"
                    aria-label="Outro número de dias"
                  />
                </div>
              </Field>
            </div>

            <div className="grid gap-3 rounded-[20px] bg-sunken/70 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 text-[13.5px]">
                <span className="text-fg">
                  {money(ad?.pricePerDay ?? 0)} × {days} {days === 1 ? "dia" : "dias"}
                </span>
                <b className="text-[28px] font-bold tracking-[-0.03em] text-ink tabular-nums">{money(total)}</b>
              </div>
              <div className="flex items-center gap-2 border-t border-line pt-3 text-[13px]">
                {checking ? (
                  <>
                    <Loader2 className="size-4 animate-spin text-fg-3" />
                    <span className="text-fg-3">Verificando vagas…</span>
                  </>
                ) : availability?.ok ? (
                  <>
                    <Check className="size-4 text-mint" />
                    <span>
                      <b className="text-[#2e7d4f]">
                        {availability.remaining} {availability.remaining === 1 ? "vaga livre" : "vagas livres"}
                      </b>{" "}
                      <span className="text-fg-2">
                        de {date(`${startDay}T12:00:00`, { day: "2-digit", month: "short" })} até{" "}
                        {date(`${availability.endDay}T12:00:00`, { day: "2-digit", month: "short" })}
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="grid min-w-0 flex-1 gap-2">
                    <span className="flex items-start gap-2">
                      <CircleAlert className="mt-px size-4 shrink-0 text-[#946200]" />
                      <span className="text-[#946200]">{availability?.message}</span>
                    </span>
                    {full &&
                      (!suggestion ? (
                        <span className="flex items-center gap-2 text-fg-3">
                          <Loader2 className="size-4 animate-spin" /> Procurando a próxima data com vaga…
                        </span>
                      ) : suggestion.day ? (
                        <button
                          type="button"
                          onClick={() => edit(setStartDay)(suggestion.day!)}
                          className="inline-flex h-10 w-fit items-center gap-2 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-opacity hover:opacity-90"
                        >
                          <CalendarDays className="size-4" />
                          Começar em {date(`${suggestion.day}T12:00:00`, { day: "2-digit", month: "short" })}, que tem vaga
                        </button>
                      ) : (
                        <span className="text-fg-2">Sem vaga para {days} dias nos próximos 90 dias. Tente menos dias ou outro lugar.</span>
                      ))}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* PASSO 4 */}
          <section className={cn("grid gap-4 rounded-[28px] bg-card p-5 shadow-float sm:p-6", step !== 3 && "hidden")}>
            <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Confira e pague com PIX</h2>
            <dl className="grid gap-2 text-[13.5px]">
              {[
                ["Onde", ad?.name ?? "—"],
                ["Título", title],
                ["Período", availability?.endDay ? `${date(`${startDay}T12:00:00`)} a ${date(`${availability.endDay}T12:00:00`)} (${days} dias)` : `${days} dias`],
                ["Cupom", coupon ? coupon.code : "Nenhum"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line pb-2">
                  <dt className="text-fg-2">{k}</dt>
                  <dd className="text-right font-medium text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 pt-1">
                <dt className="font-medium text-ink">Total</dt>
                <dd className="text-[30px] font-bold tracking-[-0.03em] text-ink tabular-nums">{money(total)}</dd>
              </div>
            </dl>
            <p className="flex items-start gap-3 rounded-[20px] bg-sunken/70 p-4 text-[13px] leading-relaxed text-fg-2">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-ink" />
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
              <button
                type="button"
                onClick={() => go(step - 1)}
                aria-label="Voltar"
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink text-[15px] font-semibold text-ink transition-colors hover:bg-sunken/60 max-sm:w-12 sm:px-5"
              >
                <ArrowLeft className="size-[18px]" /> <span className="max-sm:hidden">Voltar</span>
              </button>
            ) : (
              <span />
            )}
            {step < 3 ? (
              <button key="next" type="button" onClick={() => go(step + 1)} className="max-sm:flex-1 inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-40">
                Continuar <ArrowRight className="size-[18px]" />
              </button>
            ) : (
              <button key="pay" type="submit" disabled={pending || !availability?.ok} className="max-sm:flex-1 inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-40">
                {pending ? <Loader2 className="size-[18px] animate-spin" /> : <QrCode className="size-[18px]" />}
                {pending ? "Gerando PIX…" : <>Pagar {money(total)}<span className="max-[400px]:hidden"> com PIX</span></>}
              </button>
            )}
          </div>
        </div>

        <aside className="grid gap-3 lg:sticky lg:top-6">
          <p className="px-1 text-[13.5px] font-medium text-fg-3">Prévia de como vai aparecer</p>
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
