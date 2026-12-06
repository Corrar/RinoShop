"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Rocket } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { Field, Input } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ColorField, PendingButton, scrollToTopOf, useActionForm, useHiddenInputValue } from "./fields";
import { StoreListingPreview } from "./store-preview";

type Category = { id: string; name: string; icon: string; color: string; emoji: string };
type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export type LookStore = {
  name: string;
  tagline: string;
  brandColor: string;
  logoUrl: string | null;
  categoryName: string;
  categoryIcon: string;
  neighborhood: string;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function maskDocument(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11)
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function Steps({ labels, current }: { labels: string[]; current: number }) {
  const pct = ((current + 1) / labels.length) * 100;
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-3 text-[12.5px]">
        <span className="font-semibold text-coral">
          Passo {current + 1} de {labels.length}
        </span>
        <span className="text-fg-2">{labels[current]}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <div className="h-full rounded-full bg-coral transition-[width] duration-500 ease-soft" style={{ width: `${pct}%` }} />
      </div>
      <ol className="flex items-center gap-2">
        {labels.map((l, i) => (
          <li key={l} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold transition-colors",
                i < current
                  ? "bg-coral text-white"
                  : i === current
                    ? "bg-white text-coral ring-2 ring-coral"
                    : "bg-sunken text-fg-3",
              )}
            >
              {i < current ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span
              className={cn(
                "truncate text-[12.5px] font-medium",
                i === current ? "text-ink" : i < current ? "text-fg" : "text-fg-3",
                "hidden sm:inline",
              )}
            >
              {l}
            </span>
            {i < labels.length - 1 && <span className={cn("h-px min-w-3 flex-1", i < current ? "bg-coral" : "bg-line-2")} />}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Título de cada passo, com ilustração 3D */
function StepTitle({ emoji, title, text }: { emoji: string; title: string; text: string }) {
  return (
    <div className="flex items-center gap-3.5">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-coral-soft">
        <Emoji char={emoji} className="text-[32px]" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[23px]">{title}</h2>
        <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{text}</p>
      </div>
    </div>
  );
}

function PlanNote({ plan }: { plan: { headline: string; detail: string } }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-mint/30 bg-mint-soft p-4 text-[13px]">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white">
        <Emoji char="🎁" className="text-[26px]" />
      </span>
      <div>
        <p className="font-semibold text-[#2e7d4f]">{plan.headline}</p>
        <p className="mt-0.5 leading-relaxed text-fg">{plan.detail}</p>
      </div>
    </div>
  );
}

/** Passos 1 (conta) e 2 (negócio) */
export function OnboardingWizard({
  loggedUser,
  categories,
  neighborhoods,
  plan,
  action,
}: {
  loggedUser: { name: string; email: string } | null;
  categories: Category[];
  neighborhoods: string[];
  plan: { headline: string; detail: string };
  action: Action;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const labels = loggedUser ? ["Seu negócio", "Visual"] : ["Sua conta", "Seu negócio", "Visual"];
  const firstBizStep = loggedUser ? 0 : 1;
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);

  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [document, setDocument] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("Centro");

  // erro do servidor: volta para o passo do campo com problema
  const serverStep = typeof state?.data?.step === "number" ? state.data.step : null;
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (serverStep != null) setStep(loggedUser ? Math.max(0, serverStep - 1) : serverStep);
  }

  const category = categories.find((c) => c.id === categoryId);
  const isAccountStep = !loggedUser && step === 0;

  function validateAccount() {
    if (ownerName.trim().length < 3) return "Informe seu nome completo.";
    if (!EMAIL.test(email.trim())) return "Informe um e-mail válido.";
    if (password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
    if (ownerPhone.replace(/\D/g, "").length < 10) return "Informe seu celular com DDD.";
    return null;
  }
  function validateBusiness() {
    if (storeName.trim().length < 2) return "Informe o nome da sua loja.";
    if (!categoryId) return "Escolha a categoria da sua loja.";
    if (whatsapp.replace(/\D/g, "").length < 10) return "Informe o WhatsApp da loja com DDD.";
    if (address.trim().length < 3) return "Informe o endereço (rua e número).";
    if (neighborhood.trim().length < 2) return "Informe o bairro.";
    const doc = document.replace(/\D/g, "");
    if (doc && doc.length !== 11 && doc.length !== 14) return "CPF tem 11 dígitos e CNPJ tem 14.";
    return null;
  }

  const topRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) scrollToTopOf(topRef.current);
    mounted.current = true;
  }, [step]);

  return (
    <div ref={topRef} className="grid scroll-mt-6 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <form
        onSubmit={(e) => {
          if (isAccountStep) {
            e.preventDefault();
            const msg = validateAccount();
            setStepError(msg);
            if (!msg) setStep(firstBizStep);
            return;
          }
          const msg = validateBusiness();
          if (msg) {
            e.preventDefault();
            setStepError(msg);
            return;
          }
          setStepError(null);
          onSubmit(e);
        }}
        className="grid gap-6 rounded-2xl border border-line bg-white p-5 sm:p-8"
      >
        <Steps labels={labels} current={step} />

        {/* CONTA */}
        <section className={cn("grid gap-4", !isAccountStep && "hidden")} aria-hidden={!isAccountStep}>
          <StepTitle emoji="👋" title="Primeiro, sua conta" text="É com ela que você entra no painel da loja." />
          {!loggedUser && (
            <>
              <Field label="Seu nome" htmlFor="ownerName" error={err("ownerName")}>
                <Input id="ownerName" name="ownerName" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} autoComplete="name" placeholder="Maria da Silva" />
              </Field>
              <Field label="E-mail" htmlFor="email" error={err("email")}>
                <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="voce@email.com" />
              </Field>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <Field label="Crie uma senha" htmlFor="password" error={err("password")} hint="Mínimo de 8 caracteres.">
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      className="pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:text-fg"
                      aria-label={showPass ? "Esconder senha" : "Mostrar senha"}
                    >
                      {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </Field>
                <Field label="Seu celular" htmlFor="ownerPhone" error={err("ownerPhone")}>
                  <Input id="ownerPhone" name="ownerPhone" inputMode="tel" value={ownerPhone} onChange={(e) => setOwnerPhone(maskPhone(e.target.value))} autoComplete="tel" placeholder="(18) 99876-5432" />
                </Field>
              </div>
              <p className="text-[13px] text-fg-2">
                Já tem conta no RinoShop?{" "}
                <Link href="/entrar?next=/cadastro/empresa" className="font-semibold text-coral underline-offset-4 hover:underline">
                  Entre
                </Link>{" "}
                e continue daqui.
              </p>
            </>
          )}
        </section>

        {/* NEGÓCIO */}
        <section className={cn("grid gap-4", isAccountStep && "hidden")} aria-hidden={isAccountStep}>
          <StepTitle
            emoji="🏪"
            title="Agora, seu negócio"
            text={`${loggedUser ? `Olá, ${loggedUser.name.split(" ")[0]}! ` : ""}Conte como os clientes conhecem a sua loja.`}
          />
          <Field label="Nome da loja (nome fantasia)" htmlFor="storeName" error={err("storeName")}>
            <Input id="storeName" name="storeName" value={storeName} onChange={(e) => setStoreName(e.target.value)} maxLength={60} placeholder="Ex.: Padaria Pão Quente" />
          </Field>
          <Field label="Categoria" error={err("categoryId")}>
            <input type="hidden" name="categoryId" value={categoryId} />
            <div className="grid max-h-[332px] grid-cols-2 gap-2 overflow-y-auto rounded-2xl border border-line p-2 sm:grid-cols-3">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(c.id)}
                  aria-pressed={c.id === categoryId}
                  className={cn(
                    "flex min-h-14 items-center gap-2.5 rounded-xl border-2 px-2.5 py-2 text-left text-[13px] font-semibold transition-colors",
                    c.id === categoryId
                      ? "border-coral bg-coral-soft text-coral"
                      : "border-transparent bg-sunken text-ink hover:border-line-2",
                  )}
                >
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white">
                    <Emoji char={c.emoji} className="text-[24px]" />
                    {c.id === categoryId && (
                      <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-coral text-white ring-2 ring-white">
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 leading-tight">{c.name}</span>
                </button>
              ))}
            </div>
          </Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="WhatsApp da loja" htmlFor="whatsapp" error={err("whatsapp")} hint="Os clientes vão chamar neste número.">
              <Input id="whatsapp" name="whatsapp" inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(maskPhone(e.target.value))} placeholder="(18) 99876-5432" />
            </Field>
            <Field label="CNPJ ou CPF (opcional)" htmlFor="document" error={err("document")} hint="Não aparece para os clientes.">
              <Input id="document" name="document" inputMode="numeric" value={document} onChange={(e) => setDocument(maskDocument(e.target.value))} placeholder="00.000.000/0000-00" />
            </Field>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-[1fr_200px]">
            <Field label="Endereço" htmlFor="address" error={err("address")} hint="Rua e número, em Rinópolis - SP.">
              <Input id="address" name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Rua XV de Novembro, 250" />
            </Field>
            <Field label="Bairro" htmlFor="neighborhood" error={err("neighborhood")}>
              <Input id="neighborhood" name="neighborhood" list="onb-bairros" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} />
              <datalist id="onb-bairros">
                {neighborhoods.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </Field>
          </div>
          <PlanNote plan={plan} />
        </section>

        {(stepError || (state && !state.ok)) && (
          <div className="grid gap-2">
            {stepError && <FormMessage state={{ ok: false, message: stepError }} />}
            {!stepError && <FormMessage state={state} />}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          {step > 0 && !loggedUser ? (
            <Button type="button" variant="ghost" size="lg" onClick={() => setStep(0)}>
              <ArrowLeft className="size-4" /> Voltar
            </Button>
          ) : (
            <span />
          )}
          {isAccountStep ? (
            <Button type="submit" size="lg">
              Continuar <ArrowRight className="size-4" />
            </Button>
          ) : (
            <PendingButton pending={pending} variant="coral" size="lg" pendingText="Criando sua loja…">
              <Rocket className="size-4" /> Criar minha loja
            </PendingButton>
          )}
        </div>
      </form>

      <aside className="hidden gap-3 lg:sticky lg:top-24 lg:grid">
        <span className="eyebrow">Assim sua loja aparece no app</span>
        <StoreListingPreview
          store={{
            name: storeName,
            tagline: "",
            logoUrl: null,
            coverUrl: null,
            brandColor: category?.color ?? "#EA1D2C",
            categoryName: category?.name ?? "Categoria",
            categoryIcon: category?.icon ?? "Store",
            neighborhood,
            openingHours: "{}",
            ratingAvg: 0,
            ratingCount: 0,
            priceLevel: 2,
            deliveryAvailable: false,
            pickupAvailable: true,
            deliveryFee: null,
            deliveryTimeMin: null,
            deliveryTimeMax: null,
            tags: [],
          }}
        />
        <NextSteps />
      </aside>
    </div>
  );
}

/** Passo 3: visual (a loja já existe e a sessão já é de lojista) */
export function OnboardingLook({
  store,
  hasAccountStep,
  action,
}: {
  store: LookStore;
  hasAccountStep: boolean;
  action: Action;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const ref = useRef<HTMLFormElement>(null);
  const [tagline, setTagline] = useState(store.tagline);
  const [color, setColor] = useState(store.brandColor);
  const logoUrl = useHiddenInputValue(ref, "logoUrl", store.logoUrl ?? "");
  const labels = hasAccountStep ? ["Sua conta", "Seu negócio", "Visual"] : ["Seu negócio", "Visual"];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <form ref={ref} onSubmit={onSubmit} className="grid gap-6 rounded-2xl border border-line bg-white p-5 sm:p-8">
        <Steps labels={labels} current={labels.length - 1} />
        <div className="flex items-center gap-3 rounded-2xl border border-mint/30 bg-mint-soft p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white">
            <Emoji char="🎉" className="text-[26px]" />
          </span>
          <p className="text-[13.5px] leading-relaxed text-fg">
            <b className="text-[#2e7d4f]">{store.name} foi criada!</b> Agora deixe ela com a sua cara — leva 1 minuto.
          </p>
        </div>
        <StepTitle emoji="🎨" title="Deixe sua loja bonita" text="Dá para mudar tudo isso depois em “Como aparece”." />
        <Field
          label="Frase de destaque"
          htmlFor="tagline"
          error={err("tagline")}
          hint={`Uma frase que resume sua loja. Ex.: “Pão quentinho toda hora”. ${tagline.length}/80`}
        >
          <Input id="tagline" name="tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Logo" hint="PNG ou JPG, quadrado de preferência. Sem logo? Usamos as iniciais na cor da marca." error={err("logoUrl")}>
          <ImageInput name="logoUrl" defaultValue={store.logoUrl} aspect="square" label="Enviar logo" />
        </Field>
        <Field label="Cor da marca" error={err("brandColor")}>
          <ColorField name="brandColor" value={color} onChange={setColor} />
        </Field>
        <FormMessage state={state} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/painel?bem-vindo=1" className="text-center text-[13px] font-semibold text-fg-2 hover:text-coral">
            Pular por enquanto
          </Link>
          <PendingButton pending={pending} variant="coral" size="lg" pendingText="Salvando…">
            Ir para o meu painel <ArrowRight className="size-4" />
          </PendingButton>
        </div>
      </form>
      <aside className="grid gap-3 lg:sticky lg:top-24">
        <span className="eyebrow">Assim sua loja aparece no app</span>
        <StoreListingPreview
          store={{
            name: store.name,
            tagline,
            logoUrl: logoUrl || null,
            coverUrl: null,
            brandColor: color,
            categoryName: store.categoryName,
            categoryIcon: store.categoryIcon,
            neighborhood: store.neighborhood,
            openingHours: "{}",
            ratingAvg: 0,
            ratingCount: 0,
            priceLevel: 2,
            deliveryAvailable: store.deliveryAvailable,
            pickupAvailable: store.pickupAvailable,
            deliveryFee: null,
            deliveryTimeMin: null,
            deliveryTimeMax: null,
            tags: [],
          }}
        />
      </aside>
    </div>
  );
}

const NEXT_STEPS = [
  { emoji: "🎨", text: "Logo, cor e frase da loja" },
  { emoji: "🛍️", text: "Produtos e preços" },
  { emoji: "🎟️", text: "Seu primeiro cupom" },
  { emoji: "📣", text: "Destaque na página inicial" },
];

/** O que vem depois do cadastro (mostrado ao lado da prévia) */
function NextSteps() {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-[14px] font-bold text-ink">Depois, no seu painel</p>
      <ul className="mt-3 grid gap-2.5">
        {NEXT_STEPS.map((s) => (
          <li key={s.text} className="flex items-center gap-3 text-[13.5px] text-fg">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken">
              <Emoji char={s.emoji} className="text-[20px]" />
            </span>
            {s.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
