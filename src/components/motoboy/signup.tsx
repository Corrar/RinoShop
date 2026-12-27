"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, MailCheck, ShieldCheck, X } from "lucide-react";
import { confirmCodeAction, savePartAction, sendCodeAction, submitAction } from "@/app/(site)/motoboys/actions";
import { Logo } from "@/components/brand/logo";
import type { ActionResult } from "@/components/painel/action-state";
import { useStepBack } from "@/components/ui/use-step-back";
import type { SignupView } from "@/lib/courier/profile";
import { dayText, openAsks } from "@/lib/courier/rules";
import { focusFirstError } from "@/lib/form-focus";
import { lockPage } from "@/lib/page-lock";
import { runAction } from "@/lib/safe-action";
import { cn, whatsappLink } from "@/lib/utils";
import { AboutFields, aboutForm, aboutOf, type About } from "./about-fields";
import { Consent } from "./consent";
import { FileField, type FileKind } from "./file-field";
import { AskPerson } from "./profile-panel";
import { Pick, Tick } from "./sheets";
import { dateKey, FieldError, Help, maskDate, Part, Question, said, SField, SInput, SSelect } from "./signup-kit";
import { inkButton, Note, softButton } from "./ui";

type Errors = Record<string, string[]>;
type City = { slug: string; name: string };
type YesNo = "yes" | "no";
const YES_NO = [
  { key: "yes", label: "Sim" },
  { key: "no", label: "Não" },
] as const;
const STEPS = 4;

/**
 * Cadastro em quatro telas, no molde do cadastro da loja: cada "Continuar" guarda no servidor, e quem fecha volta para a
 * tela em que parou. Nada daqui fica no navegador: tem CPF e documento. O Voltar do celular volta uma tela.
 */
export function Signup({ view, first, name, email, cities, openCities, store, supportPhone, docsText }: {
  view: SignupView; first: number; name: string; email: string;
  /** todas as cidades do Vitraa, para "Também atendo" */
  cities: City[]; openCities: City[];
  store: { slug: string; name: string } | null; supportPhone: string; docsText: string;
}) {
  const p = view.profile;
  const router = useRouter();
  const [step, setStep] = useState(first);
  const [busy, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [refused, setRefused] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const [one, setOne] = useState({
    birth: p?.birth ? dayText(p.birth) : "", expires: p?.expires ? dayText(p.expires) : "", citySlug: p?.citySlug || (openCities.length === 1 ? openCities[0].slug : ""),
    catA: (p ? "yes" : null) as YesNo | null, twoYears: (p ? "yes" : null) as YesNo | null, ear: (p ? "yes" : null) as YesNo | null,
  });
  const [about, setAbout] = useState<About>(() => (p ? aboutOf(p, name) : { ...EMPTY_ABOUT, publicName: name.trim().split(/\s+/)[0] ?? "" }));
  const [sent, setSent] = useState<FileKind[]>(() => (p?.files ?? []).map((f) => f.kind as FileKind));
  // correção: o arquivo que já foi mandado de novo não é mais assunto
  const asked = openAsks(p?.asks ?? [], sent);
  const [mailOk, setMailOk] = useState(view.emailConfirmed);
  const [mail, setMail] = useState<{ asked: boolean; code: string }>({ asked: false, code: "" });
  const [boxes, setBoxes] = useState({ truth: false, documents: false, terms: false });
  // abriu direto no envio: a autorização é pedida ali e, marcada, continua à vista
  const [direct, setDirect] = useState(first === 4);

  // tela cheia por cima da moldura do site: ela não rola nem recebe o teclado enquanto isso
  useEffect(() => {
    const unlock = lockPage();
    const behind = [...document.querySelectorAll<HTMLElement>("header, nav, aside, footer")].filter((el) => !root.current?.contains(el) && !el.contains(root.current) && !el.inert);
    behind.forEach((el) => (el.inert = true));
    return () => {
      unlock();
      behind.forEach((el) => (el.inert = false));
    };
  }, []);

  const go = (to: number) => {
    setStep(to);
    setErrors({});
    setRefused(null);
    window.requestAnimationFrame(() => {
      root.current?.scrollTo({ top: 0 });
      document.getElementById("cadastro-pergunta")?.focus({ preventScroll: true });
    });
  };
  useStepBack({ step: step - 1, busy, onBack: () => go(Math.max(1, step - 1)) });

  const fail = (r: ActionResult | null) => {
    if (!r) return;
    setErrors(r.errors ?? {});
    window.setTimeout(() => form.current && focusFirstError(form.current, r.errors), 60);
  };
  const clear = (...keys: string[]) => {
    // a recusa vale para as respostas de antes: mudou uma, ela sai da tela
    setRefused(null);
    setErrors((e) => (keys.some((k) => e[k]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))) : e));
  };
  const e = (k: string) => errors[k]?.[0];
  /** os erros de campo aparecem nos campos; o aviso do alto fica para o resto */
  const quiet = (r: ActionResult | null): ActionResult => {
    const x = r ?? { ok: false };
    return !x.ok && x.errors ? { ...x, message: undefined } : x;
  };

  function next() {
    if (busy) return;
    setRefused(null);
    start(async () => {
      if (step === 1) {
        // data pela metade nem sai daqui: o servidor só diria "inválida"
        const empty: Errors = {};
        if (!dateKey(one.birth)) empty.birth = ["Informe a data completa, como 10/05/1990."];
        if (!one.citySlug) empty.citySlug = ["Escolha a cidade."];
        for (const k of ["catA", "twoYears", "ear"] as const) if (!one[k]) empty[k] = ["Responda sim ou não."];
        if (!dateKey(one.expires)) empty.expires = ["Informe a data completa, como está na CNH."];
        if (Object.keys(empty).length) return fail({ ok: false, errors: empty });
        const fd = new FormData();
        fd.set("birth", dateKey(one.birth));
        fd.set("expires", dateKey(one.expires));
        fd.set("citySlug", one.citySlug);
        for (const k of ["catA", "twoYears", "ear"] as const) if (one[k]) fd.set(k, one[k]);
        if (store) fd.set("store", store.slug);
        // a recusa fica escrita na tela: a pessoa precisa ler com calma
        const r = await runAction(async () => {
          const x = await savePartAction(1, null, fd);
          return x?.ok ? { ...x, message: undefined } : { ...x, ok: false, message: undefined, why: x?.message, errors: x?.errors };
        });
        if (!r) return;
        if (r.ok) return go(2);
        if (r.errors) return fail(r);
        setRefused("why" in r ? (r.why ?? null) : null);
        window.setTimeout(() => document.getElementById("cadastro-recusa")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
        return;
      }
      if (step === 2) {
        const r = await runAction(async () => quiet(await savePartAction(2, null, aboutForm(about))));
        if (r?.ok) go(3);
        else fail(r);
        return;
      }
      if (step === 3) {
        if (!boxes.documents) return fail({ ok: false, errors: { documents: ["Autorize a conferência para mandar os documentos."] } });
        const missing = (["CNH", "SELFIE", "PHOTO"] as const).filter((k) => !sent.includes(k));
        if (!missing.length) return setDirect(false), go(4);
        setErrors(Object.fromEntries(missing.map((k) => [k, [MISSING[k]]])));
        root.current?.querySelector(`[data-kind="${missing[0]}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      const fd = new FormData();
      for (const k of ["truth", "documents", "terms"] as const) if (boxes[k]) fd.set(k, "yes");
      const r = await runAction(async () => {
        const x = (await submitAction(null, fd)) ?? { ok: false };
        return x.ok ? { ...x, message: undefined } : x;
      });
      if (r?.ok) return router.replace("/motoboys/meu");
      const back = Object.keys(r?.errors ?? {});
      // o que falta pode estar numa tela de antes
      const to = back.some((k) => ["birth", "expires"].includes(k)) ? 1 : back.some((k) => ["legalName", "publicName", "cpf", "phone"].includes(k)) ? 2 : back.some((k) => k in FILE_KEYS) ? 3 : 4;
      if (to !== 4) {
        setSent((s) => s.filter((k) => !back.includes(k)));
        go(to);
      }
      fail(r);
    });
  }

  const consent = <Consent byPerson={p?.byPerson} checked={boxes.documents} error={e("documents")} onChange={(documents) => (setBoxes((b) => ({ ...b, documents })), clear("documents"))} />;
  const label = ["Pode trabalhar?", "Você e sua moto", "Documentos e fotos", "E-mail e envio"][step - 1];
  const file = (kind: FileKind, title: string, more: Partial<Parameters<typeof FileField>[0]> = {}) => (
    <FileField key={kind} kind={kind} title={title} sent={sent.includes(kind)} error={e(kind)} onSent={() => (setSent((s) => (s.includes(kind) ? s : [...s, kind])), clear(kind))} {...more} />
  );

  return (
    <div ref={root} className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-card">
      <div className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 bg-card/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="mx-auto flex h-14 w-full max-w-[720px] items-center justify-between gap-3 px-2 sm:h-16 sm:px-5">
            {step > 1 ? (
              <button type="button" onClick={() => go(step - 1)} disabled={busy} aria-label="Voltar para a tela anterior" className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken active:scale-[.96]">
                <ArrowLeft className="size-[22px]" strokeWidth={2.2} />
              </button>
            ) : (
              <Link href="/motoboys" aria-label="Sair do cadastro" className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken">
                <X className="size-[22px]" strokeWidth={2.2} />
              </Link>
            )}
            <Logo />
            <Help href={whatsappLink(supportPhone, "Olá! Preciso de ajuda com o cadastro de motoboy.")} />
          </div>
          <div className="h-1 w-full bg-sunken" role="progressbar" aria-label="Progresso do cadastro" aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step} aria-valuetext={`Passo ${step} de ${STEPS}: ${label}`}>
            <span className="block h-full bg-ink transition-[width] duration-500 ease-soft" style={{ width: `${(step / STEPS) * 100}%` }} />
          </div>
        </header>

        <form
          ref={form}
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            next();
          }}
          className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-5 pt-5 sm:pt-10"
        >
          <p className="mb-2 text-[13px] font-semibold text-fg-2">
            Passo {step} de {STEPS}
            {store && step === 1 && <span className="font-medium"> · convite de {store.name}</span>}
          </p>
          <div key={step} className="stagger grid grid-cols-[minmax(0,1fr)] gap-5 pb-6">
            {asked.length > 0 && <Note>{asked.map((a) => a.text).join(" ")}</Note>}
            {asked.length > 0 && p?.canAskPerson && <AskPerson />}
            {step === 1 && (
              <>
                <Question id="cadastro-pergunta" title="Pode trabalhar?" text="O Vitraa só aproxima você da loja. Quem contrata e paga é a loja. O cadastro é grátis." />
                <SField id="birth" label="Data de nascimento" error={e("birth")}>
                  <SInput id="birth" name="birth" value={one.birth} onChange={(x) => (setOne((o) => ({ ...o, birth: maskDate(x.target.value) })), clear("birth"))} inputMode="numeric" autoComplete="bday" placeholder="dia/mês/ano" {...said("birth", e("birth"))} />
                </SField>
                <SField id="citySlug" label="Sua cidade" error={e("citySlug")}>
                  <SSelect id="citySlug" name="citySlug" value={one.citySlug} onChange={(x) => (setOne((o) => ({ ...o, citySlug: x.target.value })), clear("citySlug"))} {...said("citySlug", e("citySlug"))}>
                    <option value="" disabled>
                      Escolha
                    </option>
                    {openCities.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </SSelect>
                </SField>
                <Ask name="catA" label="Sua CNH tem a categoria A?" value={one.catA} error={e("catA")} onChange={(catA) => (setOne((o) => ({ ...o, catA })), clear("catA"))} />
                <Ask name="twoYears" label="Há 2 anos ou mais?" value={one.twoYears} error={e("twoYears")} onChange={(twoYears) => (setOne((o) => ({ ...o, twoYears })), clear("twoYears"))} />
                <Ask name="ear" label="Tem a observação EAR?" hint="Vem escrito na CNH: exerce atividade remunerada." value={one.ear} error={e("ear")} onChange={(ear) => (setOne((o) => ({ ...o, ear })), clear("ear"))} />
                <SField id="expires" label="A CNH vale até" error={e("expires")}>
                  <SInput id="expires" name="expires" value={one.expires} onChange={(x) => (setOne((o) => ({ ...o, expires: maskDate(x.target.value) })), clear("expires"))} inputMode="numeric" autoComplete="off" placeholder="dia/mês/ano" {...said("expires", e("expires"))} />
                </SField>
                {refused && (
                  <div id="cadastro-recusa" role="alert">
                    <Note>{refused}</Note>
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <Question id="cadastro-pergunta" title="Você e sua moto" />
                <AboutFields value={about} set={(part) => (setAbout((a) => ({ ...a, ...part })), clear(...Object.keys(part)))} errors={errors} cities={cities.filter((c) => c.slug !== one.citySlug)} cpfSaved={p?.cpf ?? ""} />
              </>
            )}

            {step === 3 && (
              <>
                <Question id="cadastro-pergunta" title="Documentos e fotos" text="Um de cada vez. Se fechar o app, o que já foi fica guardado." />
                {consent}
                {/* antes de autorizar, nenhum arquivo sai do celular */}
                <div inert={!boxes.documents} className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 transition-opacity", !boxes.documents && "opacity-45")}>
                  {file("CNH", "CNH", { pdf: true, hint: "Melhor o PDF do app da CNH. Ou foto dela aberta, com o QR. Não mande print." })}
                  {p?.phoneCode && (
                    <div className="flex items-center gap-3 rounded-[18px] bg-sunken px-3.5 py-3">
                      <p className="min-w-0 flex-1 text-[13px] leading-snug text-fg">
                        Escreva num papel, com letra grande, <b className="font-semibold text-ink">Vitraa</b> e este código. Segure o papel na selfie.
                      </p>
                      <b className="shrink-0 rounded-[12px] bg-card px-3 py-1.5 text-[22px] font-bold tabular-nums tracking-[0.08em] text-ink shadow-float">{p.phoneCode}</b>
                    </div>
                  )}
                  {file("SELFIE", "Selfie com o papel", { camera: "user", hint: "Rosto e papel bem visíveis." })}
                  {file("PHOTO", "Foto do perfil", { camera: "user", hint: "Só o rosto. É com ela que a loja confere você na porta." })}
                  <p className="px-1 pt-1 text-[13px] font-semibold text-fg-2">Se tiver</p>
                  {file("CNH_BACK", "Verso da CNH", { camera: "environment", optional: true, hint: "Só se você mandou foto e a observação EAR está no verso." })}
                  {file("COURSE", "Certificado do curso", { pdf: true, optional: true, hint: "Foto ou PDF." })}
                  {about.hasBike === "yes" && file("BIKE_DOC", "Documento da moto", { pdf: true, optional: true, hint: "Foto ou PDF." })}
                </div>
                <p className="flex items-start gap-2 text-[12.5px] leading-snug text-fg-2">
                  <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
                  Sua CNH e sua selfie só servem para conferir o cadastro. {docsText} A loja nunca recebe esses arquivos.
                </p>
              </>
            )}

            {step === 4 && (
              <>
                <Question id="cadastro-pergunta" title="Falta pouco" text="Confirme seu e-mail e mande para a conferência." />
                <Part title="Seu e-mail">
                  {mailOk ? (
                    <Done>{email} confirmado</Done>
                  ) : mail.asked ? (
                    <div className="grid gap-2.5">
                      <SField id="code" label="Código de 6 números" hint={`Mandamos para ${email}. Vale por 15 minutos.`} error={e("code")}>
                        <SInput id="code" name="code" value={mail.code} onChange={(x) => (setMail((m) => ({ ...m, code: x.target.value.replace(/\D/g, "").slice(0, 6) })), clear("code"))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="text-center text-[22px]! font-bold tracking-[0.3em]" {...said("code", e("code"), 1)} />
                      </SField>
                      <div className="flex gap-2">
                        <button type="button" disabled={busy} onClick={() => start(async () => void (await runAction(sendCodeAction)))} className={cn(softButton, "flex-1")}>
                          Mandar outro
                        </button>
                        <button
                          type="button"
                          disabled={busy || mail.code.length !== 6}
                          onClick={() =>
                            start(async () => {
                              const fd = new FormData();
                              fd.set("code", mail.code);
                              const r = await runAction(async () => quiet(await confirmCodeAction(null, fd)));
                              if (r?.ok) {
                                setMailOk(true);
                                clear("email");
                              } else fail(r);
                            })
                          }
                          className={cn(inkButton, "flex-1")}
                        >
                          Confirmar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          start(async () => {
                            const r = await runAction(sendCodeAction);
                            if (r?.ok) setMail({ asked: true, code: "" });
                          })
                        }
                        className={cn(softButton, "w-full")}
                      >
                        <MailCheck className="size-[18px]" aria-hidden /> Receber o código por e-mail
                      </button>
                      {e("email") && <FieldError>{e("email")}</FieldError>}
                    </div>
                  )}
                </Part>

                {/* quem volta direto para esta tela com os arquivos já guardados */}
                {direct && consent}
                <Part title="Para terminar">
                  <div className="grid gap-1">
                    <Tick name="truth" checked={boxes.truth} onChange={(truth) => (setBoxes((b) => ({ ...b, truth })), clear("truth"))} error={e("truth")}>
                      Os dados são meus e são verdadeiros. Trabalho com capacete e colete.
                    </Tick>
                    <Tick name="terms" checked={boxes.terms} onChange={(terms) => (setBoxes((b) => ({ ...b, terms })), clear("terms"))} error={e("terms")}>
                      Aceito os{" "}
                      <a href="/termos#motoboys" target="_blank" className="font-semibold text-ink underline underline-offset-2">
                        termos da rede
                      </a>{" "}
                      e a{" "}
                      <a href="/privacidade#motoboys" target="_blank" className="font-semibold text-ink underline underline-offset-2">
                        privacidade
                      </a>
                      .
                    </Tick>
                  </div>
                </Part>
              </>
            )}
          </div>

          <div className="sticky bottom-0 z-20 -mx-5 mt-auto bg-card/95 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
            <button type="submit" disabled={busy} className={cn(inkButton, "h-12! w-full text-[15.5px]!")}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {step === STEPS ? "Enviar cadastro" : "Continuar"}
              {!busy && step < STEPS && <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const FILE_KEYS = { CNH: 1, CNH_BACK: 1, SELFIE: 1, PHOTO: 1, COURSE: 1, BIKE_DOC: 1 };
const MISSING = { CNH: "Mande a CNH.", SELFIE: "Mande a selfie com o papel.", PHOTO: "Mande a foto do perfil." };
const EMPTY_ABOUT: About = {
  legalName: "", publicName: "", cpf: "", phone: "", alsoCities: [], meiCnpj: "", hasBike: null, bikeModel: "", bikeColor: "", bikeYear: "", plate: "", hasBag: false, course: null, redPlate: null, inspection: null, dailyFrom: "", deliveryFrom: "",
};

function Ask({ name, label, hint, value, error, onChange }: { name: string; label: string; hint?: string; value: YesNo | null; error?: string; onChange: (v: YesNo) => void }) {
  return (
    <div className="grid gap-1.5">
      <Pick name={name} label={label} hint={hint} value={value} options={YES_NO} onChange={onChange} />
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

const Done = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-2.5 text-[14px] font-semibold text-ink">
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
      <Check className="size-3.5" strokeWidth={3} />
    </span>
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </p>
);
