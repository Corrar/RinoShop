"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowLeft,
  AtSign,
  Check,
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  MessageCircle,
  PenLine,
  Pencil,
  Sparkles,
} from "lucide-react";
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
import {
  ACCOUNT_FIELDS,
  BUSINESS_FIELDS,
  MAX_CATEGORIES,
  OTHER_MAX,
  checkAccount,
  checkBusiness,
  firstError,
  toggleCategory,
  type FieldErrors,
} from "./onboarding-validate";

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

/* campos do cadastro no estilo das telas de conta: rótulo forte, caixa cinza sem borda; erro = borda vermelha */
const wInput =
  "h-[52px] w-full min-w-0 rounded-[16px] border-[1.5px] border-transparent bg-sunken px-4 text-[16px] text-ink outline-none " +
  "placeholder:text-fg-3 transition-[background-color,border-color,box-shadow] focus:border-ink focus:bg-card focus:ring-4 focus:ring-ink/[.06] " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger/[.04] aria-[invalid=true]:focus:ring-danger/10";

function WInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(wInput, className)} {...props} />;
}

/** props de acessibilidade de um campo: inválido + mensagem ligada a ele */
const invalidProps = (id: string, error?: string | null) => ({
  "aria-invalid": error ? true : undefined,
  "aria-describedby": `${id}-msg`,
});

function WField({
  label,
  hint,
  error,
  htmlFor,
  optional,
  group,
  labelFor,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  htmlFor: string;
  optional?: boolean;
  /** grupo de botões (categorias): o rótulo não aponta para um input */
  group?: boolean;
  /** input do rótulo, quando não é o mesmo id da mensagem */
  labelFor?: string;
  children: React.ReactNode;
}) {
  const Label = group ? "p" : "label";
  return (
    <div className="grid min-w-0 gap-2">
      <Label
        {...(group ? { id: `${htmlFor}-label` } : { htmlFor: labelFor ?? htmlFor })}
        className="flex items-center gap-2 text-[14.5px] font-semibold text-ink"
      >
        {label}
        {optional && <span className="rounded-full border border-line-2 px-2 text-[11.5px] font-medium text-fg-2">opcional</span>}
      </Label>
      {children}
      <p id={`${htmlFor}-msg`} className={cn("min-w-0 text-[12.5px] leading-snug", error ? "flex items-start gap-1.5 font-medium text-danger" : "text-fg-2", !error && !hint && "hidden")}>
        {error ? (
          <>
            <CircleAlert className="mt-px size-3.5 shrink-0" strokeWidth={2.4} aria-hidden />
            {error}
          </>
        ) : (
          hint
        )}
      </p>
    </div>
  );
}

type StepKey = "account" | "business" | "review";
const STEP_LABEL: Record<StepKey, string> = { account: "Sua conta", business: "Seu negócio", review: "Revisão" };
/** campos que o servidor devolve por passo (data.step: 0 = conta, 1 = negócio) */
const SERVER_KEY: Record<string, string> = { categoryId: "categories", categoryIds: "categories" };

export function OnboardingWizard({
  loggedUser,
  categories,
  neighborhoods,
  plan,
  action,
  pilotNumber = null,
  support,
  afterNote,
}: {
  loggedUser: { name: string; email: string; phone?: string | null } | null;
  categories: Category[];
  neighborhoods: string[];
  plan: { headline: string; detail: string };
  action: Action;
  /** próxima vaga do projeto piloto (null = piloto fechado, cadastro normal) */
  pilotNumber?: number | null;
  /** contato do suporte (Configurações do admin) */
  support: { phone: string; email: string };
  /** o que acontece depois do piloto/lançamento */
  afterNote: string;
}) {
  const { state, pending, onSubmit } = useActionForm(action);
  const keys: StepKey[] = loggedUser ? ["business", "review"] : ["account", "business", "review"];
  const [step, setStep] = useState(0);
  const current = keys[step];

  const [showPass, setShowPass] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [otherOn, setOtherOn] = useState(false);
  const [categoryOther, setCategoryOther] = useState("");
  const [document, setDocument] = useState("");
  const [sameNumber, setSameNumber] = useState(true);
  const [whatsappOwn, setWhatsappOwn] = useState("");
  const [address, setAddress] = useState("");
  const [hoodChoice, setHoodChoice] = useState("");
  const [hoodText, setHoodText] = useState("");

  // um telefone só: o WhatsApp da loja começa igual ao celular do passo 1 (ou da conta)
  const ownerNumber = loggedUser ? maskPhone(loggedUser.phone ?? "") : ownerPhone;
  const canShare = ownerNumber.replace(/\D/g, "").length >= 10;
  const whatsapp = sameNumber && canShare ? ownerNumber : whatsappOwn;
  const hasHoodList = neighborhoods.length > 0;
  const hoodIsOther = !hasHoodList || hoodChoice === OTHER_HOOD;
  const neighborhood = hoodIsOther ? hoodText : hoodChoice;

  const accountValues = { ownerName, email, password, ownerPhone };
  const businessValues = { storeName, categoryIds, otherOn, categoryOther, whatsapp, document, address, neighborhood };
  const live: FieldErrors = { ...(loggedUser ? {} : checkAccount(accountValues)), ...checkBusiness(businessValues) };

  // campos marcados na última tentativa de avançar: a mensagem some assim que o campo fica certo
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  // erros que só o servidor sabe (ex.: e-mail já cadastrado): somem quando o campo muda
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState<string | null>(null);
  const errorOf = (k: string) => serverErrors[k] ?? (flagged.has(k) ? live[k] : undefined) ?? null;
  const [focusKey, setFocusKey] = useState<{ key: string } | null>(null);

  /** muda um campo e apaga o erro do servidor daquele campo */
  function edit<T>(key: string, set: (v: T) => void) {
    return (v: T) => {
      set(v);
      if (serverErrors[key]) setServerErrors((e) => without(e, key));
    };
  }

  // erro do servidor: volta para o passo do campo e mostra a mensagem embaixo dele
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state && !state.ok) {
      const fe: FieldErrors = {};
      for (const [k, v] of Object.entries(state.errors ?? {})) {
        const msg = Array.isArray(v) ? v[0] : v;
        if (msg) fe[SERVER_KEY[k] ?? k] = msg;
      }
      setServerErrors(fe);
      const order = [...(loggedUser ? [] : ACCOUNT_FIELDS), ...BUSINESS_FIELDS];
      const first = firstError(fe, order);
      if (first) {
        setGeneral(null);
        const target: StepKey = (ACCOUNT_FIELDS as readonly string[]).includes(first) ? "account" : "business";
        setStep(Math.max(0, keys.indexOf(target)));
        setFocusKey({ key: first });
      } else setGeneral(state.message ?? "Não conseguimos concluir o cadastro. Tente de novo.");
    }
  }

  function goTo(i: number) {
    setFlagged(new Set());
    setGeneral(null);
    setStep(i);
  }

  /** valida o passo inteiro de uma vez; avança só sem erros */
  function advance(): boolean {
    const fields: readonly string[] = current === "account" ? ACCOUNT_FIELDS : current === "business" ? BUSINESS_FIELDS : [];
    const errs = current === "account" ? checkAccount(accountValues) : current === "business" ? checkBusiness(businessValues) : {};
    const bad = fields.filter((k) => errs[k] || serverErrors[k]);
    if (bad.length) {
      setFlagged(new Set(bad));
      setFocusKey({ key: bad[0] });
      return false;
    }
    goTo(step + 1);
    return true;
  }

  // leva o foco (e a tela) até o primeiro campo com erro
  useEffect(() => {
    if (!focusKey) return;
    const id = focusKey.key === "neighborhood" && hoodIsOther ? "neighborhoodOther" : focusKey.key;
    const el = window.document.getElementById(id);
    const target = (el?.matches("input,select,textarea,button") ? el : el?.querySelector<HTMLElement>("button,input")) ?? el;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const topRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) scrollToTopOf(topRef.current);
    mounted.current = true;
  }, [step]);

  const chosen = categoryIds.map((id) => categories.find((c) => c.id === id)).filter((c): c is Category => Boolean(c));
  const primary = chosen[0];
  const picked = categoryIds.length + (otherOn ? 1 : 0);
  const full = picked >= MAX_CATEGORIES;
  const categoryLabel = [...chosen.map((c) => c.name), ...(otherOn ? [categoryOther.trim() || "Outro"] : [])].join(" · ");
  const seat = pilotNumber != null ? pilotLabel(pilotNumber) : null;

  return (
    <div
      ref={topRef}
      id="cadastro"
      className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"
    >
      <form
        noValidate
        onSubmit={(e) => {
          if (current !== "review") {
            e.preventDefault();
            advance();
            return;
          }
          // revisão: confere tudo de novo antes de enviar (dados podem ter mudado ao voltar)
          const acc = loggedUser ? {} : checkAccount(accountValues);
          const biz = checkBusiness(businessValues);
          const firstAcc = firstError(acc, ACCOUNT_FIELDS);
          const firstBiz = firstError(biz, BUSINESS_FIELDS);
          if (firstAcc || firstBiz) {
            e.preventDefault();
            const target: StepKey = firstAcc ? "account" : "business";
            setStep(keys.indexOf(target));
            setFlagged(new Set(Object.keys(firstAcc ? acc : biz)));
            setFocusKey({ key: (firstAcc ?? firstBiz)! });
            return;
          }
          setGeneral(null);
          onSubmit(e);
        }}
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-7 rounded-[28px] bg-card p-5 shadow-float sm:p-8"
      >
        {pilotNumber != null && <PilotRibbon number={pilotNumber} />}
        <Steps labels={keys.map((k) => STEP_LABEL[k])} current={step} />

        {/* CONTA */}
        {!loggedUser && (
          <section className={cn("grid gap-5", current !== "account" && "hidden")} aria-hidden={current !== "account"}>
            <StepTitle title="Primeiro, sua conta" text="É com ela que você entra no painel da loja." />
            <WField label="Seu nome" htmlFor="ownerName" error={errorOf("ownerName")}>
              <WInput
                id="ownerName"
                name="ownerName"
                value={ownerName}
                onChange={(e) => edit("ownerName", setOwnerName)(e.target.value)}
                autoComplete="name"
                placeholder="Maria da Silva"
                {...invalidProps("ownerName", errorOf("ownerName"))}
              />
            </WField>
            <WField label="E-mail" htmlFor="email" error={errorOf("email")}>
              <WInput
                id="email"
                name="email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => edit("email", setEmail)(e.target.value)}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="voce@email.com"
                {...invalidProps("email", errorOf("email"))}
              />
            </WField>
            <div className="grid items-start gap-5 sm:grid-cols-2 sm:gap-4">
              <WField label="Crie uma senha" htmlFor="password" error={errorOf("password")} hint="Mínimo de 8 caracteres.">
                <div className="relative">
                  <WInput
                    id="password"
                    name="password"
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => edit("password", setPassword)(e.target.value)}
                    autoComplete="new-password"
                    className="pr-12"
                    {...invalidProps("password", errorOf("password"))}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:text-fg"
                    aria-label={showPass ? "Esconder senha" : "Mostrar senha"}
                  >
                    {showPass ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </WField>
              <WField label="Seu celular" htmlFor="ownerPhone" error={errorOf("ownerPhone")} hint="Com DDD. Vira o WhatsApp da loja, se quiser.">
                <WInput
                  id="ownerPhone"
                  name="ownerPhone"
                  type="tel"
                  inputMode="tel"
                  value={ownerPhone}
                  onChange={(e) => edit("ownerPhone", setOwnerPhone)(maskPhone(e.target.value))}
                  autoComplete="tel-national"
                  placeholder="(18) 99876-5432"
                  {...invalidProps("ownerPhone", errorOf("ownerPhone"))}
                />
              </WField>
            </div>
            <p className="text-[13px] text-fg-2">
              Já tem conta no Vitraa?{" "}
              <Link href="/entrar?next=/cadastro/empresa" className="font-semibold text-coral underline-offset-4 hover:underline">
                Entre
              </Link>{" "}
              e continue daqui.
            </p>
          </section>
        )}

        {/* NEGÓCIO */}
        <section className={cn("grid gap-5", current !== "business" && "hidden")} aria-hidden={current !== "business"}>
          <StepTitle
            title="Agora, seu negócio"
            text={`${loggedUser ? `Olá, ${loggedUser.name.split(" ")[0]}! ` : ""}Conte como os clientes conhecem a sua loja.`}
          />
          <WField label="Nome da loja" hint="O nome que os clientes conhecem." htmlFor="storeName" error={errorOf("storeName")}>
            <WInput
              id="storeName"
              name="storeName"
              value={storeName}
              onChange={(e) => edit("storeName", setStoreName)(e.target.value)}
              maxLength={60}
              placeholder="Ex.: Padaria Pão Quente"
              {...invalidProps("storeName", errorOf("storeName"))}
            />
          </WField>

          <WField
            group
            label="Categoria"
            htmlFor="categories"
            error={errorOf("categories")}
            hint={full ? "Pronto: 2 escolhidas. Toque numa escolhida para trocar." : `Escolha até ${MAX_CATEGORIES}. Se não achar a sua, use “Outro”.`}
          >
            <input type="hidden" name="categoryIds" value={categoryIds.join(",")} />
            <input type="hidden" name="otherOn" value={otherOn ? "1" : ""} />
            <div
              id="categories"
              className={cn("-m-1 flex flex-wrap gap-2 rounded-[18px] p-1", errorOf("categories") && "ring-[1.5px] ring-danger")}
              role="group"
              aria-labelledby="categories-label"
              aria-describedby="categories-msg"
            >
              {categories.map((c) => {
                const on = categoryIds.includes(c.id);
                const off = !on && full;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => edit("categories", setCategoryIds)(toggleCategory(categoryIds, c.id, otherOn))}
                    aria-pressed={on}
                    aria-disabled={off || undefined}
                    className={cn(
                      "inline-flex h-11 max-w-full items-center gap-2 rounded-full border-[1.5px] pl-2.5 pr-4 text-[14px] font-semibold transition-[color,background-color,border-color,opacity] active:scale-[.98]",
                      on ? "border-ink bg-ink text-white" : "border-line-2 bg-card text-ink hover:border-ink/40",
                      off && "opacity-40",
                    )}
                  >
                    <Emoji char={c.emoji} className="text-[19px]" />
                    <span className="truncate">{c.name}</span>
                    {on && <Check className="-mr-1 size-4 shrink-0" strokeWidth={2.6} />}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  if (!otherOn && full) return;
                  edit("categories", setOtherOn)(!otherOn);
                }}
                aria-pressed={otherOn}
                aria-disabled={(!otherOn && full) || undefined}
                className={cn(
                  "inline-flex h-11 items-center gap-2 rounded-full border-[1.5px] border-dashed pl-2.5 pr-4 text-[14px] font-semibold transition-[color,background-color,border-color,opacity] active:scale-[.98]",
                  otherOn ? "border-solid border-ink bg-ink text-white" : "border-line-2 bg-card text-ink hover:border-ink/40",
                  !otherOn && full && "opacity-40",
                )}
              >
                <span className={cn("grid size-[22px] place-items-center rounded-full", otherOn ? "bg-white/15" : "bg-sunken")}>
                  <PenLine className="size-3" strokeWidth={2.4} />
                </span>
                Outro
                {otherOn && <Check className="-mr-1 size-4" strokeWidth={2.6} />}
              </button>
            </div>
          </WField>
          {otherOn && (
            <WField label="Qual é o seu ramo?" htmlFor="categoryOther" error={errorOf("categoryOther")} hint={`Em poucas palavras · ${categoryOther.length}/${OTHER_MAX}`}>
              <WInput
                id="categoryOther"
                name="categoryOther"
                value={categoryOther}
                onChange={(e) => edit("categoryOther", setCategoryOther)(e.target.value)}
                maxLength={OTHER_MAX}
                placeholder="Ex.: Artesanato, Bicicletaria"
                {...invalidProps("categoryOther", errorOf("categoryOther"))}
              />
            </WField>
          )}

          <div className="grid items-start gap-5 sm:grid-cols-2 sm:gap-4">
            <WField label="WhatsApp da loja" htmlFor="whatsapp" error={errorOf("whatsapp")} hint="Os clientes vão chamar neste número.">
              <WInput
                id="whatsapp"
                name="whatsapp"
                type="tel"
                inputMode="tel"
                value={whatsapp}
                onChange={(e) => {
                  // mexeu no número: deixa de ser "o mesmo" e vira um número próprio da loja
                  setSameNumber(false);
                  edit("whatsapp", setWhatsappOwn)(maskPhone(e.target.value));
                }}
                placeholder="(18) 99876-5432"
                {...invalidProps("whatsapp", errorOf("whatsapp"))}
              />
              {canShare && (
                <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={sameNumber}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setSameNumber(on);
                      // desligou: o campo fica com o número atual, pronto para editar
                      if (!on) setWhatsappOwn(whatsapp);
                      if (serverErrors.whatsapp) setServerErrors((e) => without(e, "whatsapp"));
                    }}
                    className="size-[18px] shrink-0 accent-[var(--color-coral)]"
                  />
                  Usar o mesmo número do meu celular
                </label>
              )}
            </WField>
            <WField label="CNPJ ou CPF" optional htmlFor="document" error={errorOf("document")} hint="Não aparece para os clientes.">
              <WInput
                id="document"
                name="document"
                inputMode="numeric"
                value={document}
                onChange={(e) => edit("document", setDocument)(maskDocument(e.target.value))}
                placeholder="00.000.000/0000-00"
                {...invalidProps("document", errorOf("document"))}
              />
            </WField>
          </div>
          <div className="grid items-start gap-5 sm:grid-cols-[minmax(0,1fr)_220px] sm:gap-4">
            <WField label="Endereço" htmlFor="address" error={errorOf("address")} hint="Rua e número, em Rinópolis - SP.">
              <WInput
                id="address"
                name="address"
                value={address}
                onChange={(e) => edit("address", setAddress)(e.target.value)}
                autoComplete="street-address"
                placeholder="Rua XV de Novembro, 250"
                {...invalidProps("address", errorOf("address"))}
              />
            </WField>
            <WField label="Bairro" htmlFor="neighborhood" labelFor={hasHoodList ? "neighborhood" : "neighborhoodOther"} error={errorOf("neighborhood")}>
              <input type="hidden" name="neighborhood" value={neighborhood} />
              {hasHoodList && (
                <div className="relative">
                  <select
                    id="neighborhood"
                    value={hoodChoice}
                    required
                    onChange={(e) => edit("neighborhood", setHoodChoice)(e.target.value)}
                    className={cn(wInput, "cursor-pointer appearance-none pr-11", !hoodChoice && "text-fg-3")}
                    {...invalidProps("neighborhood", errorOf("neighborhood"))}
                  >
                    <option value="" disabled>
                      Selecione o bairro
                    </option>
                    {neighborhoods.map((n) => (
                      <option key={n} value={n} className="text-ink">
                        {n}
                      </option>
                    ))}
                    <option value={OTHER_HOOD} className="text-ink">
                      Outro bairro…
                    </option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-fg-2" aria-hidden />
                </div>
              )}
              {hoodIsOther && (
                <WInput
                  id="neighborhoodOther"
                  aria-label={hasHoodList ? "Nome do bairro" : undefined}
                  value={hoodText}
                  onChange={(e) => edit("neighborhood", setHoodText)(e.target.value)}
                  maxLength={40}
                  placeholder="Nome do bairro"
                  {...invalidProps("neighborhood", errorOf("neighborhood"))}
                />
              )}
            </WField>
          </div>
        </section>

        {/* REVISÃO */}
        <section className={cn("grid gap-5", current !== "review" && "hidden")} aria-hidden={current !== "review"}>
          <StepTitle title="Confira antes de concluir" text="Toque em Editar para corrigir. Nada vai para o app antes de você concluir." />
          {seat && (
            <div className="flex items-center gap-3.5 rounded-[20px] bg-coral-soft p-4">
              <span className="grid h-12 shrink-0 place-items-center rounded-[14px] bg-coral px-2.5 text-[17px] font-bold tabular-nums leading-none text-white">
                {seat}
                <span className="text-[10.5px] font-semibold text-white/75">/{PILOT_SEATS}</span>
              </span>
              <p className="min-w-0 text-[13.5px] leading-snug text-fg">
                <b className="block font-semibold text-ink">
                  Vaga do piloto nº {seat} de {PILOT_SEATS}
                </b>
                Fica confirmada quando você concluir. Se outra empresa concluir antes, sua loja fica com a próxima vaga livre.
              </p>
            </div>
          )}
          <div className="grid overflow-hidden rounded-[20px] border border-line">
            <ReviewGroup title="Seu negócio" onEdit={() => goTo(keys.indexOf("business"))}>
              <ReviewRow label="Loja" value={storeName.trim()} />
              <ReviewRow label={chosen.length + (otherOn ? 1 : 0) > 1 ? "Categorias" : "Categoria"} value={categoryLabel} />
              <ReviewRow label="WhatsApp" value={whatsapp} />
              <ReviewRow label="Endereço" value={[address.trim(), neighborhood.trim()].filter(Boolean).join(" · ")} />
              <ReviewRow label="CNPJ ou CPF" value={document || "Não informado"} muted={!document} />
            </ReviewGroup>
            {!loggedUser && (
              <ReviewGroup title="Sua conta" onEdit={() => goTo(keys.indexOf("account"))}>
                <ReviewRow label="Nome" value={ownerName.trim()} />
                <ReviewRow label="E-mail" value={email.trim()} />
                <ReviewRow label="Celular" value={ownerPhone} />
              </ReviewGroup>
            )}
          </div>
          <PlanNote plan={plan} />
          <p className="text-[13px] leading-snug text-fg-2">
            Ao concluir, você aceita os{" "}
            <Link href="/termos" target="_blank" className="font-semibold text-ink underline underline-offset-2">
              termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" target="_blank" className="font-semibold text-ink underline underline-offset-2">
              política de privacidade
            </Link>{" "}
            do Vitraa.
          </p>
        </section>

        {general && current === "review" && <FormMessage state={{ ok: false, message: general }} />}

        <div className="flex items-center gap-2.5">
          {step > 0 && (
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              className="grid size-12 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink/40 active:scale-[.97]"
              aria-label="Voltar"
            >
              <ArrowLeft className="size-[18px]" />
            </button>
          )}
          {current !== "review" ? (
            <Button type="submit" size="lg" className="ml-auto min-w-0 flex-1 font-semibold sm:flex-none sm:px-8">
              {current === "business" ? "Revisar cadastro" : "Continuar"} <ArrowRight className="size-4" />
            </Button>
          ) : (
            <button
              type="submit"
              disabled={pending}
              className="ml-auto inline-flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 text-balance rounded-full bg-coral px-5 py-2.5 text-center text-[15px] font-semibold leading-tight text-white transition-[filter,transform,opacity] hover:brightness-95 active:scale-[.98] disabled:opacity-60 sm:flex-none sm:px-7"
            >
              {pending ? (
                <>
                  <Loader2 className="size-4 shrink-0 animate-spin" /> Concluindo cadastro…
                </>
              ) : (
                <>
                  <Check className="size-4 shrink-0" strokeWidth={2.6} /> Concluir cadastro e aceitar os termos
                </>
              )}
            </button>
          )}
        </div>

        <TrustNote support={support} afterNote={afterNote} />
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
            brandColor: primary?.color ?? "#EA1D2C",
            categoryName: primary?.name ?? (otherOn && categoryOther.trim() ? categoryOther.trim() : "Categoria"),
            categoryIcon: primary?.icon ?? "Store",
            neighborhood: neighborhood || "Bairro",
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

const OTHER_HOOD = "__outro";

function without(errors: FieldErrors, key: string): FieldErrors {
  const next = { ...errors };
  delete next[key];
  return next;
}

function ReviewGroup({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 border-line p-4 [&+&]:border-t sm:px-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12.5px] font-semibold uppercase tracking-[.08em] text-fg-2">{title}</p>
        <button
          type="button"
          onClick={onEdit}
          className="-my-1 -mr-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-coral hover:bg-coral-soft"
        >
          <Pencil className="size-3.5" strokeWidth={2.4} /> Editar
        </button>
      </div>
      <dl className="grid gap-2.5">{children}</dl>
    </div>
  );
}

function ReviewRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,104px)_minmax(0,1fr)] items-baseline gap-3 text-[14px] max-[359px]:grid-cols-1 max-[359px]:gap-0.5">
      <dt className="text-fg-2">{label}</dt>
      <dd className={cn("min-w-0 break-words font-semibold", muted ? "font-medium text-fg-3" : "text-ink")}>{value || "—"}</dd>
    </div>
  );
}

/** Rodapé do formulário: quem somos, o que vem depois do piloto e como falar com a equipe */
const INSTAGRAM = "vitraa.app";

function TrustNote({ support, afterNote }: { support: { phone: string; email: string }; afterNote: string }) {
  const phone = support.phone.replace(/\D/g, "");
  return (
    <footer className="grid gap-3.5 border-t border-line pt-6 text-[13px] leading-relaxed text-fg-2">
      <p>
        <b className="font-semibold text-ink">Quem somos. </b>
        O Vitraa é o app do comércio de Rinópolis: os clientes encontram sua loja e falam direto com você pelo WhatsApp.
      </p>
      <p>
        <b className="font-semibold text-ink">Depois do piloto. </b>
        {afterNote}
      </p>
      <div className="flex flex-wrap items-center gap-2">
          <b className="mr-1 font-semibold text-ink">Dúvidas?</b>
          {phone && (
            <a
              href={`https://wa.me/55${phone}?text=${encodeURIComponent("Olá! Tenho uma dúvida sobre o cadastro de empresa no Vitraa.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3 font-semibold text-ink transition-colors hover:border-ink/40"
            >
              <MessageCircle className="size-4 text-[#25a35a]" strokeWidth={2.2} /> WhatsApp {maskPhone(phone)}
            </a>
          )}
          {support.email && (
            <a
              href={`mailto:${support.email}?subject=${encodeURIComponent("Cadastro de empresa no Vitraa")}`}
              className="inline-flex h-9 min-w-0 max-w-full items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3 font-semibold text-ink transition-colors hover:border-ink/40"
            >
              <Mail className="size-4 shrink-0 text-coral" strokeWidth={2.2} /> <span className="truncate">{support.email}</span>
            </a>
          )}
          {/* Instagram sempre: o contato que existe mesmo sem WhatsApp/e-mail configurados */}
          <a
            href={`https://instagram.com/${INSTAGRAM}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3 font-semibold text-ink transition-colors hover:border-ink/40"
          >
            <AtSign className="size-4 text-coral" strokeWidth={2.2} /> {INSTAGRAM}
          </a>
      </div>
    </footer>
  );
}

/** Passo 3: visual (a loja já existe e a sessão já é de lojista) */
export function OnboardingLook({
  store,
  action,
  pilotNumber = null,
}: {
  store: LookStore;
  action: Action;
  /** vaga do projeto piloto que a loja acabou de ganhar */
  pilotNumber?: number | null;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const ref = useRef<HTMLFormElement>(null);
  const [tagline, setTagline] = useState(store.tagline);
  const [color, setColor] = useState(store.brandColor);
  const logoUrl = useHiddenInputValue(ref, "logoUrl", store.logoUrl ?? "");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <form ref={ref} onSubmit={onSubmit} className="grid gap-7 rounded-[28px] bg-card p-5 shadow-float sm:p-8">
        <DoneStrip />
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
        <WField label="Frase de destaque" htmlFor="tagline" error={err("tagline")?.[0]} optional hint={`Resume sua loja em poucas palavras · ${tagline.length}/80`}>
          <WInput
            id="tagline"
            name="tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={80}
            placeholder="Ex.: Pão quentinho toda hora"
          />
        </WField>
        <WField group htmlFor="logo" label="Logo" optional hint="PNG ou JPG, de preferência quadrado. Sem logo, usamos as iniciais na cor da marca." error={err("logoUrl")?.[0]}>
          <ImageInput name="logoUrl" defaultValue={store.logoUrl} aspect="square" label="Enviar logo" />
        </WField>
        <WField group htmlFor="brandColor" label="Cor da marca" error={err("brandColor")?.[0]}>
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

/** Depois de concluir: o cadastro está pronto; o visual é um toque final opcional, não um passo */
function DoneStrip() {
  return (
    <div className="grid gap-2.5">
      <p className="flex items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#2e7d4f]">
          <Check className="size-4" strokeWidth={2.8} /> Cadastro concluído
        </span>
        <span className="font-medium text-fg-2">Toque final · opcional</span>
      </p>
      <span className="block h-1.5 rounded-full bg-[#2e7d4f]" aria-hidden />
    </div>
  );
}
