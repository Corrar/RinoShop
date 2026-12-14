"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Rocket, Sparkles, Ticket } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ColorField, PendingButton, scrollToTopOf, useActionForm, useHiddenInputValue } from "./fields";
import { StoreListingPreview } from "./store-preview";
import { PilotTicket } from "@/components/pilot/pilot";
import { PILOT_SEATS, pilotLabel } from "@/lib/pilot-shared";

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

/** "Passo 1 de 2 · Seu negócio" com segmentos finos, um por passo */
function Steps({ labels, current }: { labels: string[]; current: number }) {
  return (
    <div className="grid gap-2.5">
      <p className="flex items-center justify-between gap-3 text-[13px]">
        <span className="font-semibold text-coral">
          Passo {current + 1} de {labels.length}
        </span>
        <span className="font-medium text-fg-2">{labels[current]}</span>
      </p>
      <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }} aria-hidden>
        {labels.map((l, i) => (
          <li key={l} className="h-1.5 overflow-hidden rounded-full bg-sunken">
            <span
              className={cn("block h-full rounded-full bg-coral transition-[width] duration-500 ease-soft", i <= current ? "w-full" : "w-0")}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepTitle({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid gap-1">
      <h2 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[30px]">{title}</h2>
      <p className="text-[14.5px] leading-snug text-fg-2">{text}</p>
    </div>
  );
}

function PlanNote({ plan }: { plan: { headline: string; detail: string } }) {
  return (
    <div className="flex items-start gap-3 rounded-[20px] bg-mint-soft p-4">
      <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-[#2e7d4f] text-white">
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      <div className="text-[13.5px] leading-snug">
        <p className="font-semibold text-ink">{plan.headline}</p>
        <p className="mt-0.5 text-fg">{plan.detail}</p>
      </div>
    </div>
  );
}

/* campos do cadastro no estilo das telas de conta: rótulo forte, caixa cinza sem borda */
const wInput =
  "h-[52px] w-full min-w-0 rounded-[16px] border border-transparent bg-sunken px-4 text-[16px] text-ink outline-none " +
  "placeholder:text-fg-3 transition-[background-color,border-color,box-shadow] focus:border-ink focus:bg-card focus:ring-4 focus:ring-ink/[.06] " +
  "aria-[invalid=true]:border-danger";

function WInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(wInput, className)} {...props} />;
}

function WField({
  label,
  hint,
  error,
  htmlFor,
  optional,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | string[] | null;
  htmlFor?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  const e = Array.isArray(error) ? error[0] : error;
  return (
    <div className="grid gap-2">
      <label htmlFor={htmlFor} className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
        {label}
        {optional && <span className="rounded-full border border-line-2 px-2 text-[11.5px] font-medium text-fg-2">opcional</span>}
      </label>
      {children}
      {e ? <p className="text-[12.5px] text-danger">{e}</p> : hint ? <p className="text-[12.5px] text-fg-2">{hint}</p> : null}
    </div>
  );
}

export function OnboardingWizard({
  loggedUser,
  categories,
  neighborhoods,
  plan,
  action,
  pilotNumber = null,
}: {
  loggedUser: { name: string; email: string } | null;
  categories: Category[];
  neighborhoods: string[];
  plan: { headline: string; detail: string };
  action: Action;
  /** próxima vaga do projeto piloto (null = piloto fechado, cadastro normal) */
  pilotNumber?: number | null;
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
    <div ref={topRef} className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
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
        className="grid gap-7 rounded-[28px] bg-card p-5 shadow-float sm:p-8"
      >
        {pilotNumber != null && <PilotRibbon number={pilotNumber} />}
        <Steps labels={labels} current={step} />

        {/* CONTA */}
        <section className={cn("grid gap-5", !isAccountStep && "hidden")} aria-hidden={!isAccountStep}>
          <StepTitle title="Primeiro, sua conta" text="É com ela que você entra no painel da loja." />
          {!loggedUser && (
            <>
              <WField label="Seu nome" htmlFor="ownerName" error={err("ownerName")}>
                <WInput id="ownerName" name="ownerName" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} autoComplete="name" placeholder="Maria da Silva" />
              </WField>
              <WField label="E-mail" htmlFor="email" error={err("email")}>
                <WInput id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="voce@email.com" />
              </WField>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <WField label="Crie uma senha" htmlFor="password" error={err("password")} hint="Mínimo de 8 caracteres.">
                  <div className="relative">
                    <WInput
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
                      className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:text-fg"
                      aria-label={showPass ? "Esconder senha" : "Mostrar senha"}
                    >
                      {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </WField>
                <WField label="Seu celular" htmlFor="ownerPhone" error={err("ownerPhone")}>
                  <WInput id="ownerPhone" name="ownerPhone" inputMode="tel" value={ownerPhone} onChange={(e) => setOwnerPhone(maskPhone(e.target.value))} autoComplete="tel" placeholder="(18) 99876-5432" />
                </WField>
              </div>
              <p className="text-[13px] text-fg-2">
                Já tem conta no Vitraa?{" "}
                <Link href="/entrar?next=/cadastro/empresa" className="font-semibold text-coral underline-offset-4 hover:underline">
                  Entre
                </Link>{" "}
                e continue daqui.
              </p>
            </>
          )}
        </section>

        {/* NEGÓCIO */}
        <section className={cn("grid gap-5", isAccountStep && "hidden")} aria-hidden={isAccountStep}>
          <StepTitle
            title="Agora, seu negócio"
            text={`${loggedUser ? `Olá, ${loggedUser.name.split(" ")[0]}! ` : ""}Conte como os clientes conhecem a sua loja.`}
          />
          <WField label="Nome da loja" hint="O nome que os clientes conhecem." htmlFor="storeName" error={err("storeName")}>
            <WInput id="storeName" name="storeName" value={storeName} onChange={(e) => setStoreName(e.target.value)} maxLength={60} placeholder="Ex.: Padaria Pão Quente" />
          </WField>
          <WField label="Categoria" error={err("categoryId")}>
            <input type="hidden" name="categoryId" value={categoryId} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Categoria">
              {categories.map((c) => {
                const on = c.id === categoryId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryId(c.id)}
                    aria-pressed={on}
                    className={cn(
                      "inline-flex h-11 items-center gap-2 rounded-full border-[1.5px] pl-2.5 pr-4 text-[14px] font-semibold transition-colors active:scale-[.98]",
                      on ? "border-ink bg-ink text-white" : "border-line-2 bg-card text-ink hover:border-ink/40",
                    )}
                  >
                    <Emoji char={c.emoji} className="text-[19px]" />
                    {c.name}
                    {on && <Check className="-mr-1 size-4" strokeWidth={2.6} />}
                  </button>
                );
              })}
            </div>
          </WField>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <WField label="WhatsApp da loja" htmlFor="whatsapp" error={err("whatsapp")} hint="Os clientes vão chamar neste número.">
              <WInput id="whatsapp" name="whatsapp" inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(maskPhone(e.target.value))} placeholder="(18) 99876-5432" />
            </WField>
            <WField label="CNPJ ou CPF" optional htmlFor="document" error={err("document")} hint="Não aparece para os clientes.">
              <WInput id="document" name="document" inputMode="numeric" value={document} onChange={(e) => setDocument(maskDocument(e.target.value))} placeholder="00.000.000/0000-00" />
            </WField>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-[1fr_200px]">
            <WField label="Endereço" htmlFor="address" error={err("address")} hint="Rua e número, em Rinópolis - SP.">
              <WInput id="address" name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Rua XV de Novembro, 250" />
            </WField>
            <WField label="Bairro" htmlFor="neighborhood" error={err("neighborhood")}>
              <WInput id="neighborhood" name="neighborhood" list="onb-bairros" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} />
              <datalist id="onb-bairros">
                {neighborhoods.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </WField>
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
              <ArrowLeft className="size-4" /> <span className="max-[359px]:sr-only">Voltar</span>
            </Button>
          ) : (
            <span />
          )}
          {isAccountStep ? (
            <Button type="submit" size="lg">
              Continuar <ArrowRight className="size-4" />
            </Button>
          ) : (
            <PendingButton
              pending={pending}
              variant="coral"
              size="lg"
              pendingText={pilotNumber != null ? "Garantindo sua vaga…" : "Criando sua loja…"}
              className="min-w-0"
            >
              {pilotNumber != null ? (
                <>
                  <Ticket className="size-4" /> Garantir a vaga nº {pilotLabel(pilotNumber)}
                </>
              ) : (
                <>
                  <Rocket className="size-4" /> Criar minha loja
                </>
              )}
            </PendingButton>
          )}
        </div>
      </form>

      <aside className="hidden gap-3 lg:sticky lg:top-24 lg:grid">
        {pilotNumber != null && (
          <div className="mb-3 grid justify-items-center gap-3">
            {/* o ingresso vai ganhando o nome da loja enquanto a pessoa digita */}
            <PilotTicket number={pilotNumber} storeName={storeName.trim()} reserved className="max-w-[320px]" />
          </div>
        )}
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
  pilotNumber = null,
}: {
  store: LookStore;
  hasAccountStep: boolean;
  action: Action;
  /** vaga do projeto piloto que a loja acabou de ganhar */
  pilotNumber?: number | null;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const ref = useRef<HTMLFormElement>(null);
  const [tagline, setTagline] = useState(store.tagline);
  const [color, setColor] = useState(store.brandColor);
  const logoUrl = useHiddenInputValue(ref, "logoUrl", store.logoUrl ?? "");
  const labels = hasAccountStep ? ["Sua conta", "Seu negócio", "Visual"] : ["Seu negócio", "Visual"];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <form ref={ref} onSubmit={onSubmit} className="grid gap-7 rounded-[28px] bg-card p-5 shadow-float sm:p-8">
        <Steps labels={labels} current={labels.length - 1} />
        {pilotNumber != null ? (
          <div className="flex items-start gap-3 rounded-[20px] bg-coral-soft p-4">
            <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-coral text-white">
              <Sparkles className="size-3.5" strokeWidth={2.6} />
            </span>
            <p className="text-[13.5px] leading-snug text-fg">
              <b className="font-semibold text-ink">
                Vaga garantida! {store.name} é a empresa piloto nº {pilotNumber} de {PILOT_SEATS}.
              </b>{" "}
              Agora deixe a loja com a sua cara. Leva 1 minuto.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-[20px] bg-mint-soft p-4">
            <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-[#2e7d4f] text-white">
              <Check className="size-3.5" strokeWidth={3} />
            </span>
            <p className="text-[13.5px] leading-snug text-fg">
              <b className="font-semibold text-ink">{store.name} foi criada!</b> Agora deixe ela com a sua cara. Leva 1 minuto.
            </p>
          </div>
        )}
        <StepTitle title="Deixe sua loja bonita" text="Dá para mudar tudo isso depois em “Como aparece”." />
        <WField label="Frase de destaque" htmlFor="tagline" error={err("tagline")} optional hint={`Resume sua loja em poucas palavras · ${tagline.length}/80`}>
          <WInput
            id="tagline"
            name="tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={80}
            placeholder="Ex.: Pão quentinho toda hora"
          />
        </WField>
        <WField label="Logo" optional hint="PNG ou JPG, de preferência quadrado. Sem logo, usamos as iniciais na cor da marca." error={err("logoUrl")}>
          <ImageInput name="logoUrl" defaultValue={store.logoUrl} aspect="square" label="Enviar logo" />
        </WField>
        <WField label="Cor da marca" error={err("brandColor")}>
          <ColorField name="brandColor" value={color} onChange={setColor} />
        </WField>
        <FormMessage state={state} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/painel?bem-vindo=1" className="py-1 text-center text-[14px] font-semibold text-fg-2 hover:text-ink">
            Pular por enquanto
          </Link>
          <PendingButton pending={pending} variant="coral" size="lg" pendingText="Salvando…" className="w-full sm:w-auto">
            Ir para o meu painel <ArrowRight className="size-4" />
          </PendingButton>
        </div>
      </form>
      {/* no celular a prévia vem antes dos campos: cada mudança aparece na hora */}
      <aside className="-order-1 grid gap-2.5 lg:sticky lg:top-24 lg:order-none">
        {pilotNumber != null && (
          <div className="mb-4 hidden justify-items-center lg:grid">
            <PilotTicket number={pilotNumber} storeName={store.name} className="max-w-[320px]" />
          </div>
        )}
        <span className="px-1 text-[13px] font-semibold text-fg-2">Assim sua loja aparece no app</span>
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

/** Faixa no topo do formulário: a pessoa sabe que está entrando no piloto */
function PilotRibbon({ number }: { number: number }) {
  return (
    <div className="-mx-1 flex items-center gap-3 rounded-[20px] bg-ink px-4 py-3 text-white sm:mx-0">
      <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-coral text-[15px] font-bold tabular-nums">
        {pilotLabel(number)}
      </span>
      <p className="min-w-0 text-[13.5px] leading-snug">
        <b className="block font-semibold">Cadastro de empresa piloto</b>
        <span className="text-white/65">
          Você está entrando como empresa nº {number} de {PILOT_SEATS}.
        </span>
      </p>
      <Sparkles className="ml-auto size-5 shrink-0 text-[#ff8a70]" aria-hidden />
    </div>
  );
}

const NEXT_STEPS = ["Logo, cor e frase da loja", "Produtos e preços", "Seu primeiro cupom", "Destaque na página inicial"];

/** O que vem depois do cadastro (mostrado ao lado da prévia) */
function NextSteps() {
  return (
    <div className="rounded-[24px] bg-card p-5 shadow-float">
      <p className="text-[15px] font-semibold text-ink">Depois, no seu painel</p>
      <ol className="mt-3 grid gap-2.5">
        {NEXT_STEPS.map((text, i) => (
          <li key={text} className="flex items-center gap-3 text-[13.5px] text-fg">
            <span className="grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-[11.5px] font-semibold text-ink">
              {i + 1}
            </span>
            {text}
          </li>
        ))}
      </ol>
    </div>
  );
}
