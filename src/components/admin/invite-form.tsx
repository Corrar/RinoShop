"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, BadgeCheck, Check, Copy, Loader2, Lock, MessageCircle, Store, Timer } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { Mascot } from "@/components/brand/mascot";
import { StoreLogo } from "@/components/brand/store-visuals";
import { pill } from "@/components/site/bits";
import { safeAction } from "@/lib/safe-action";
import { SERVED_CITIES } from "@/lib/served-cities";
import { cn, whatsappLink } from "@/lib/utils";
import { keepValuesOnError } from "./action-state";
import { inviteMessage } from "./invite-card";
import { PilotBadge } from "@/components/pilot/pilot";
import type { Invite, InviteState } from "./invite-types";
import { USUAL_LOGIN } from "./texts";

export type InviteCategory = { id: string; name: string; color: string; emoji: string };

type Values = {
  ownerName: string;
  ownerPhone: string;
  email: string;
  storeName: string;
  categoryId: string;
  cityId: string;
  address: string;
  neighborhood: string;
};

const EMPTY: Values = { ownerName: "", ownerPhone: "", email: "", storeName: "", categoryId: "", cityId: "", address: "", neighborhood: "" };

/**
 * Cadastro assistido de loja, no desenho da página inicial: pergunta grande em cinza com a
 * palavra-chave em preto, cartões brancos flutuantes, categorias em pílulas com emoji 3D e,
 * ao lado, a loja aparecendo no app enquanto o admin digita.
 */
export function InviteMerchantForm({
  action,
  categories,
  emailReady,
  liveStores,
}: {
  action: (prev: InviteState, fd: FormData) => Promise<InviteState>;
  categories: InviteCategory[];
  emailReady: boolean;
  liveStores: number;
}) {
  const [guard] = useState(() => keepValuesOnError(safeAction(action)));
  const [formKey, setFormKey] = useState(0);
  return (
    <InviteFormInner
      key={formKey}
      guard={guard}
      categories={categories}
      emailReady={emailReady}
      liveStores={liveStores}
      reset={() => setFormKey((k) => k + 1)}
    />
  );
}

function InviteFormInner({
  guard,
  categories,
  emailReady,
  liveStores,
  reset,
}: {
  guard: ReturnType<typeof keepValuesOnError>;
  categories: InviteCategory[];
  emailReady: boolean;
  liveStores: number;
  reset: () => void;
}) {
  const [state, formAction] = useActionState<InviteState, FormData>(guard.action, null);
  // erro do servidor: o React limparia o formulário depois do envio, e a categoria marcada e as
  // chaves (loja de teste, convite por e-mail) voltariam ao começo sem ninguém ver
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    form.addEventListener("reset", guard.onReset);
    return () => form.removeEventListener("reset", guard.onReset);
  }, [guard]);
  // campos controlados: um erro de validação não apaga o que já foi digitado
  const [v, setV] = useState<Values>(EMPTY);
  // o erro de um campo some assim que ele é corrigido (volta no próximo envio, se ainda valer)
  const [shown, setShown] = useState(state);
  const [fixed, setFixed] = useState<string[]>([]);
  if (shown !== state) {
    setShown(state);
    setFixed([]);
  }
  const set = (k: keyof Values) => (value: string) => {
    setV((p) => ({ ...p, [k]: value }));
    setFixed((f) => (f.includes(k) ? f : [...f, k]));
  };
  const category = categories.find((c) => c.id === v.categoryId) ?? null;
  const city = SERVED_CITIES.find((c) => String(c.id) === v.cityId) ?? null;

  if (state?.ok && state.invite) return <InviteDone invite={state.invite} message={state.message} category={category} onAgain={reset} />;

  const e = state?.errors ? Object.fromEntries(Object.entries(state.errors).filter(([k]) => !fixed.includes(k))) : undefined;
  const first = v.ownerName.trim().split(/\s+/)[0] ?? "";

  return (
    <>
      <Hero liveStores={liveStores} />

      <form ref={formRef} action={formAction} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_372px] xl:items-start xl:gap-8">
        <div className="grid min-w-0 gap-5">
          {state && !state.ok && state.message && (!state.errors || Object.keys(e ?? {}).length > 0) && (
            <p role="alert" className="rounded-[18px] bg-danger/10 px-4 py-3 text-[14px] font-medium text-danger-deep">
              {state.message}
            </p>
          )}

          <Step n={1} title="Quem cuida da loja" caption="É quem recebe o convite e entra no painel do lojista.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
              <TextField label="Nome completo" name="ownerName" value={v.ownerName} onValue={set("ownerName")} error={e?.ownerName} placeholder="Ex.: Ana Souza" autoComplete="off" required />
              <TextField label="WhatsApp" name="ownerPhone" value={v.ownerPhone} onValue={set("ownerPhone")} error={e?.ownerPhone} hint="Com DDD. O convite vai por aqui." placeholder="(18) 99999-9999" inputMode="tel" required />
              <TextField className="sm:col-span-2" label="E-mail de login" name="email" type="email" value={v.email} onValue={set("email")} error={e?.email} placeholder="ana@email.com" inputMode="email" autoComplete="off" required />
            </div>
          </Step>

          <Step n={2} title="A loja" caption="Fotos, horários e cardápio o lojista completa depois, no painel.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
              <TextField label="Nome da loja" name="storeName" value={v.storeName} onValue={set("storeName")} error={e?.storeName} placeholder="Ex.: Lanchonete da Ana" required />

              <fieldset aria-describedby={e?.categoryId ? "nf-categoryId-m" : undefined}>
                <legend className="px-1 text-[13px] font-medium text-fg-2">Categoria</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {categories.map((c) => {
                    const on = c.id === v.categoryId;
                    return (
                      <label
                        key={c.id}
                        className={cn(
                          pill(on),
                          "h-11 cursor-pointer pl-1.5 pr-4 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10",
                          on && "bg-card",
                        )}
                      >
                        <input type="radio" name="categoryId" value={c.id} checked={on} onChange={() => set("categoryId")(c.id)} className="sr-only" required />
                        <span className="grid size-8 place-items-center rounded-full bg-bg text-[19px]">
                          <Emoji char={c.emoji} />
                        </span>
                        {c.name}
                        {on && <Check className="-mr-1 size-4 text-ink" strokeWidth={2.6} />}
                      </label>
                    );
                  })}
                </div>
                {e?.categoryId && (
                  <p id="nf-categoryId-m" className="mt-2 px-1 text-[12.5px] font-medium text-danger">
                    {e.categoryId[0]}
                  </p>
                )}
              </fieldset>

              <div className="grid content-start gap-1.5">
                <label htmlFor="nf-cityId" className="px-1 text-[13px] font-medium text-fg-2">
                  Cidade
                </label>
                <select
                  id="nf-cityId"
                  name="cityId"
                  value={v.cityId}
                  onChange={(ev) => set("cityId")(ev.target.value)}
                  aria-invalid={e?.cityId ? true : undefined}
                  aria-describedby="nf-cityId-m"
                  className={cn(box, !v.cityId && "text-fg-3")}
                  required
                >
                  <option value="" disabled>
                    Escolha a cidade
                  </option>
                  {SERVED_CITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.uf}
                    </option>
                  ))}
                </select>
                <p id="nf-cityId-m" className={cn("px-1 text-[12.5px]", e?.cityId ? "font-medium text-danger" : "text-fg-3")}>
                  {e?.cityId?.[0] ?? "A loja aparece para os clientes dessa cidade."}
                </p>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <TextField label="Endereço" name="address" value={v.address} onValue={set("address")} error={e?.address} placeholder="Rua, número" required />
                <TextField label="Bairro" name="neighborhood" value={v.neighborhood} onValue={set("neighborhood")} error={e?.neighborhood} placeholder="Centro" required />
              </div>
            </div>
          </Step>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[22px] bg-card px-5 py-4 shadow-float">
            <span className="grid gap-0.5">
              <span className="text-[14.5px] font-semibold text-ink">Loja de teste</span>
              <span className="text-[13px] text-fg-2">Para testar o app: abre pelo link, mas não aparece para os clientes nem pega vaga do piloto.</span>
            </span>
            <span className="relative inline-flex shrink-0">
              <input type="checkbox" name="testStore" className="peer sr-only" />
              <span className="h-7 w-12 rounded-full bg-raised transition-colors peer-checked:bg-ink peer-focus-visible:ring-4 peer-focus-visible:ring-ink/10" />
              <span className="absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
            </span>
          </label>

          {emailReady && (
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[22px] bg-card px-5 py-4 shadow-float">
              <span className="grid gap-0.5">
                <span className="text-[14.5px] font-semibold text-ink">Mandar o convite também por e-mail</span>
                <span className="text-[13px] text-fg-2">Além do link para enviar no WhatsApp.</span>
              </span>
              <span className="relative inline-flex shrink-0">
                <input type="checkbox" name="sendEmail" defaultChecked className="peer sr-only" />
                <span className="h-7 w-12 rounded-full bg-raised transition-colors peer-checked:bg-ink peer-focus-visible:ring-4 peer-focus-visible:ring-ink/10" />
                <span className="absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </span>
            </label>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 px-1 text-[13px] text-fg-2">
              <Lock className="size-4 shrink-0 text-fg-3" />
              Ninguém vê senha: {first || "o lojista"} cria a própria pelo link.
            </p>
            <Submit />
          </div>
        </div>

        <aside className="grid min-w-0 gap-5 xl:sticky xl:top-6" aria-label="Prévia da loja no app">
          <Preview name={v.storeName} neighborhood={v.neighborhood} city={city?.name} category={category} />
          <AfterSteps first={first} />
        </aside>
      </form>
    </>
  );
}

/* ---------------------------------------------------------------- topo */

function Hero({ liveStores }: { liveStores: number }) {
  const pills = [
    { icon: Timer, label: "1 minuto" },
    { icon: BadgeCheck, label: "Já entra no ar" },
    { icon: MessageCircle, label: "Convite pelo WhatsApp" },
  ];
  return (
    <header className="rise pb-2 pt-2 text-center md:pt-6">
      <h1 className="mx-auto max-w-[14ch] text-[34px] font-bold leading-[1.02] tracking-[-0.05em] text-muted md:max-w-[17ch] md:text-[52px]">
        Mais uma loja na <span className="text-ink">vitrine</span> da Região.
      </h1>
      <p className="mx-auto mt-3 max-w-[44ch] text-[14px] text-fg-2 md:text-[15px]">
        {liveStores > 0 ? (
          <>
            {liveStores === 1 ? "Há " : "São "}
            <b className="font-semibold text-ink">{liveStores}</b> {liveStores === 1 ? "loja" : "lojas"} no ar. Cadastre a próxima em 1 minuto.
          </>
        ) : (
          "Cadastre a primeira loja da Região em 1 minuto."
        )}
      </p>
      <ul className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0 md:mt-7">
        {pills.map(({ icon: Icon, label }) => (
          <li key={label} className={cn(pill(), "h-10 cursor-default pl-3.5 pr-4 font-medium text-ink max-sm:first:ml-auto max-sm:last:mr-auto")}>
            <Icon className="size-[18px] text-coral" aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </header>
  );
}

/* ------------------------------------------------------------ formulário */

function Step({ n, title, caption, children }: { n: number; title: string; caption: string; children: ReactNode }) {
  return (
    <section className="rounded-[28px] bg-card p-5 shadow-float sm:p-7" aria-labelledby={`nf-step-${n}`}>
      <header className="mb-5 flex items-start gap-3.5">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[14px] font-bold tabular-nums text-on-ink">
          {n}
        </span>
        <div className="min-w-0 pt-0.5">
          <h2 id={`nf-step-${n}`} className="text-[21px] font-bold leading-tight tracking-[-0.025em] text-ink">
            {title}
          </h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{caption}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

const box =
  "h-12 w-full min-w-0 rounded-[16px] bg-sunken px-4 text-[15px] text-ink outline-none placeholder:text-fg-3 " +
  "transition-[background-color,box-shadow] duration-150 hover:bg-raised focus:bg-card " +
  "focus:shadow-[0_0_0_1.5px_var(--color-ink),0_0_0_5px_rgb(30_28_24/.06)] " +
  "aria-[invalid=true]:bg-card aria-[invalid=true]:shadow-[0_0_0_1.5px_var(--color-danger)]";

function TextField({
  label,
  name,
  value,
  onValue,
  error,
  hint,
  className,
  ...rest
}: Omit<ComponentProps<"input">, "value" | "onChange" | "name"> & {
  label: string;
  name: keyof Values;
  value: string;
  onValue: (v: string) => void;
  error?: string[];
  hint?: string;
}) {
  const id = `nf-${name}`;
  const err = error?.[0];
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="px-1 text-[13px] font-medium text-fg-2">
        {label}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={(ev) => onValue(ev.target.value)}
        aria-invalid={err ? true : undefined}
        aria-describedby={err || hint ? `${id}-m` : undefined}
        className={box}
        {...rest}
      />
      {err ? (
        <p id={`${id}-m`} className="px-1 text-[12.5px] font-medium text-danger">
          {err}
        </p>
      ) : hint ? (
        <p id={`${id}-m`} className="px-1 text-[12.5px] text-fg-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="group inline-flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-7 text-[15.5px] font-semibold text-on-ink transition-[transform,background-color,opacity] duration-150 hover:bg-ink/90 active:scale-[.97] disabled:opacity-60"
    >
      {pending ? (
        <>
          <Loader2 className="size-[18px] animate-spin" /> Criando loja…
        </>
      ) : (
        <>
          Criar loja e gerar convite
          <ArrowRight className="size-[18px] transition-transform group-hover:translate-x-0.5" />
        </>
      )}
    </button>
  );
}

/* ---------------------------------------------------------------- prévia */

function Preview({ name, neighborhood, city, category }: { name: string; neighborhood: string; city?: string; category: InviteCategory | null }) {
  const color = category?.color ?? "#C8381F";
  const title = name.trim() || "Nome da loja";
  const hood = neighborhood.trim() || city || "sua cidade";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <p className="px-1 text-[13px] font-semibold text-fg-2">Assim ela aparece no app</p>

      {/* banner no desenho dos destaques da página inicial */}
      <div
        className="relative isolate flex h-[176px] overflow-hidden rounded-[22px] p-5 text-white shadow-[0_18px_40px_-22px_rgb(30_28_24/.55)] transition-[background] duration-500"
        style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 62%, black))` }}
      >
        <div className="relative z-10 flex min-w-0 max-w-[58%] flex-col">
          <p className="truncate text-[11.5px] font-bold uppercase tracking-[.06em] text-white/85">Novidade em {hood}</p>
          <p className={cn("mt-1.5 line-clamp-2 break-words text-[23px] font-extrabold leading-[1.05] tracking-[-0.03em]", !name.trim() && "text-white/55")}>
            {title}
          </p>
          <span className="mt-auto inline-flex h-7 w-fit items-center rounded-[6px] bg-white px-3 text-[12.5px] font-bold" style={{ color }}>
            ver loja
          </span>
        </div>
        <span aria-hidden className="absolute -right-5 top-1/2 grid size-[164px] -translate-y-1/2 place-items-center rounded-full bg-white shadow-[inset_0_0_0_10px_rgb(255_255_255),inset_0_0_0_11px_rgb(0_0_0/.06)]">
          {category ? <Emoji key={category.id} char={category.emoji} className="flow-pop text-[78px]" eager /> : <Store className="size-14 text-fg-3" strokeWidth={1.6} />}
        </span>
      </div>

      {/* linha da loja como na lista "Lojas" da página inicial */}
      <div className="flex items-center gap-3.5 rounded-[22px] bg-card p-4 shadow-float">
        <StoreLogo name={title} color={color} size={52} className="shrink-0" />
        <div className="min-w-0">
          <p className={cn("truncate text-[15.5px] font-semibold text-ink", !name.trim() && "text-fg-3")}>{title}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-fg-2">
            <span className="font-semibold text-coral">Novidade</span>
            <span className="text-fg-3">•</span>
            <span className="truncate">{category?.name ?? "Categoria"}</span>
            <span className="text-fg-3">•</span>
            <span className="truncate">{hood}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

function AfterSteps({ first }: { first: string }) {
  const steps = [
    { icon: BadgeCheck, title: "Loja no ar", text: "Já aparece na busca e na categoria." },
    { icon: MessageCircle, title: "Convite no WhatsApp", text: `${first || "O lojista"} recebe o link para criar a senha.` },
    { icon: Store, title: "Vitrine completa", text: "Fotos, horários e cardápio pelo painel." },
  ];
  return (
    <section className="relative mt-12 rounded-[28px] theme-ink bg-ink px-5 pb-5 pt-6 text-on-ink shadow-[0_24px_48px_-24px_rgb(0_0_0/.5)]" aria-labelledby="nf-after">
      <span aria-hidden className="pointer-events-none absolute -top-[54px] right-5">
        <Mascot className="w-[84px] drop-shadow-[0_8px_10px_rgb(0_0_0/.22)]" />
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-16 size-[240px] rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.34),transparent)]"
      />
      <p className="relative text-[13px] font-semibold text-[#ff8a70]">Depois de criar</p>
      <h2 id="nf-after" className="relative mt-1 max-w-[16ch] text-[22px] font-semibold leading-[1.15]">
        Em 3 passos a loja está vendendo.
      </h2>
      <ol className="relative mt-4 grid gap-2 text-[14px]">
        {steps.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3 rounded-[18px] bg-white/[.06] px-3 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10">
              <Icon className="size-[17px]" />
            </span>
            <span className="min-w-0">
              <b className="block font-semibold">{title}</b>
              <span className="block text-[12.5px] text-white/60">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------------- pronto */

export function InviteDone({ invite, message, category, onAgain }: { invite: Invite; message?: string; category: InviteCategory | null; onAgain: () => void }) {
  const [copied, setCopied] = useState(false);
  const first = invite.name.split(" ")[0];
  const wa = whatsappLink(invite.phone, inviteMessage(invite));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* navegador sem permissão: o campo continua selecionável */
    }
  };
  return (
    <section className="rise mx-auto grid w-full max-w-[620px] justify-items-center pt-4 text-center md:pt-10" aria-labelledby="nf-done">
      <span className="grid size-[112px] place-items-center rounded-full bg-card shadow-float">
        <Emoji char={category?.emoji ?? "🎉"} className="flow-pop text-[64px]" eager />
      </span>
      <h1 id="nf-done" className="mt-6 max-w-[16ch] text-[34px] font-bold leading-[1.02] tracking-[-0.05em] text-muted md:text-[48px]">
        <span className="text-ink">{invite.storeName}</span> já está no ar.
      </h1>
      {invite.pilotNumber ? <PilotBadge number={invite.pilotNumber} className="mt-4" /> : null}
      <p className="mt-3 max-w-[46ch] text-[14.5px] text-fg-2 md:text-[15px]">
        {invite.existingAccount
          ? `Este e-mail já tinha conta: ${first} entra ${USUAL_LOGIN}. Mande o link abaixo para abrir o login.`
          : `Agora é só mandar o convite para ${first}. O link vale por 7 dias e funciona uma vez.`}
        {!invite.existingAccount && message?.includes("por e-mail") ? " Também mandamos o convite por e-mail." : ""}
      </p>

      <div className="mt-7 grid w-full gap-3 rounded-[28px] bg-card p-4 text-left shadow-float sm:p-5">
        <div className="flex items-center gap-2 rounded-full bg-sunken py-1.5 pl-4 pr-1.5">
          <input
            readOnly
            value={invite.url}
            onFocus={(ev) => ev.currentTarget.select()}
            aria-label="Link do convite"
            className="min-w-0 flex-1 bg-transparent font-mono text-[12.5px] text-ink outline-none"
          />
          <button
            type="button"
            onClick={copy}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-[13px] font-semibold text-ink shadow-float transition-transform active:scale-[.96]"
          >
            {copied ? <Check className="size-4 text-mint-deep" /> : <Copy className="size-4" />}
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
        {wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex h-[52px] items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15.5px] font-semibold text-on-ink transition-[transform,background-color] hover:bg-ink/90 active:scale-[.98]"
          >
            <MessageCircle className="size-[18px]" />
            Enviar convite para {first} no WhatsApp
          </a>
        )}
        {!invite.existingAccount && (
          <p className="flex items-center justify-center gap-2 text-[12.5px] text-fg-3">
            <Lock className="size-3.5" /> Quem abrir o link cria a senha: envie só para a pessoa.
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {invite.storeId && (
          <Link href={`/admin/lojas/${invite.storeId}`} className={cn(pill(), "h-10 px-4 font-medium text-ink")}>
            <Store className="size-[17px] text-coral" /> Ver loja no admin
          </Link>
        )}
        <button type="button" onClick={onAgain} className={cn(pill(), "h-10 px-4 font-medium text-ink")}>
          <ArrowRight className="size-[17px] text-coral" /> Cadastrar outra loja
        </button>
      </div>
    </section>
  );
}
