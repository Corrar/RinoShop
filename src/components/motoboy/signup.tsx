"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, useTransition, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, Paperclip, ReceiptText, ShieldCheck, X } from "lucide-react";
import { savePartAction, submitAction } from "@/app/(site)/motoboys/actions";
import type { ActionResult } from "@/components/painel/action-state";
import { deviceAccount } from "@/components/site/cart/device-account";
import { useStepBack } from "@/components/ui/use-step-back";
import { type Place, PLACES } from "@/lib/courier/places";
import type { SignupView } from "@/lib/courier/profile";
import { dayText, LAW, NO_EAR, openAsks, refusedText } from "@/lib/courier/rules";
import { focusFirstError } from "@/lib/form-focus";
import { lockPage } from "@/lib/page-lock";
import { runAction } from "@/lib/safe-action";
import { cn, whatsappLink } from "@/lib/utils";
import { aboutForm, aboutOf, BikeFields, ContactFields, COURSE_TEXT, CourseFields, MeiField, NameFields, PriceFields, type About } from "./about-fields";
import { Consent } from "./consent";
import { docArt, SelfieGuide } from "./doc-art";
import { DocField } from "./doc-field";
import { dateKey, docProblem, maskCnpj } from "./doc-mask";
import { EarSheet } from "./ear-sheet";
import { FileField, type FileKind } from "./file-field";
import { AskPerson } from "./profile-panel";
import { Tick } from "./sheets";
import { clearSignupDrafts, readSignupDraft, saveSignupDraft, type One } from "./signup-draft";
import { DutyStep, FilesGlass, MailCode, NextUp, Summary } from "./signup-review";
import { resumeStep, SIGNUP_STEPS, stepErrors, stepNo, stepOf, type StepKey } from "./signup-steps";
import { Box, FieldError, FoldPart, Help, Question, said, SField, SSelect } from "./signup-kit";
import { inkButton, Note, textButton } from "./ui";

type Errors = Record<string, string[]>;
type City = { slug: string; name: string };
type YesNo = "yes" | "no";
const YES_NO = [
  { key: "yes", label: "Sim" },
  { key: "no", label: "Não" },
] as const;
const STEPS = SIGNUP_STEPS.length;
/** o servidor guarda os dados em duas partes: a primeira ao passar da CNH, a segunda a cada tela a partir da moto */
const PART_TWO: readonly StepKey[] = ["name", "contact", "bike", "course", "pay"];
const NEED = ["CNH", "SELFIE", "PHOTO"] as const;

/**
 * Cadastro com uma coisa por tela, no molde do cadastro da loja. Quem fecha volta para a tela em que parou (signup-steps.ts).
 * O que ainda não foi para o servidor fica no aparelho, sem CPF nem documento (signup-draft.ts). O Voltar do celular volta
 * uma tela. "Mudar", no resumo, volta ao resumo.
 */
export function Signup(props: Omit<ComponentProps<typeof Steps>, "onDevice">) {
  // o servidor não vê o rascunho: a primeira pintura é a dele, e a tela recomeça já com o que estava no aparelho
  const onDevice = useSyncExternalStore(noChange, () => true, () => false);
  return <Steps key={String(onDevice)} {...props} onDevice={onDevice} />;
}
const noChange = () => () => {};

function Steps({ view, first, name, email, cities, openCities, store, supportPhone, docsText, at, account, base, onDevice, asked: chosen }: {
  /** o botão da correção trouxe a este passo */
  asked: boolean;
  /** `base`: quando o cadastro mudou no servidor */
  account: string; base: string; onDevice: boolean;
  at: Place; view: SignupView; first: number; name: string; email: string;
  /** todas as cidades do Vitraa, para "Também atendo" */
  cities: City[]; openCities: City[];
  store: { slug: string; name: string } | null; supportPhone: string; docsText: string;
}) {
  const p = view.profile;
  const router = useRouter();
  const [draft] = useState(() => (onDevice ? readSignupDraft(account, base) : null));
  const [opened] = useState(() => (draft && !chosen ? resumeStep(draft.step, p) : first));
  const [step, setStep] = useState(opened);
  const [busy, start] = useTransition();
  const [errors, setErrors] = useState<Errors>({});
  const [refused, setRefused] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const [one, setOne] = useState<One>(() => draft?.one ?? {
    birth: p?.birth ? dayText(p.birth) : "", expires: p?.expires ? dayText(p.expires) : "", citySlug: p?.citySlug || (openCities.length === 1 ? openCities[0].slug : ""),
    catA: p ? "yes" : null, twoYears: p ? "yes" : null, ear: p ? "yes" : null,
  });
  const [about, setAbout] = useState<About>(() => ({ ...(p ? aboutOf(p, name) : { ...EMPTY_ABOUT, publicName: name.trim().split(/\s+/)[0] ?? "" }), ...draft?.about }));
  const savedMei = maskCnpj(p?.meiCnpj ?? "");
  // digitado antes de sair e que não ficou no aparelho
  const again = { cpf: Boolean(draft?.again.cpf) && !p?.cpf && !about.cpf, mei: Boolean(draft?.again.mei) && about.meiCnpj === savedMei };
  const [sent, setSent] = useState<FileKind[]>(() => (p?.files ?? []).map((f) => f.kind as FileKind));
  // correção: o arquivo que já foi mandado de novo não é mais assunto
  const asked = openAsks(p?.asks ?? [], sent);
  const [mailOk, setMailOk] = useState(view.emailConfirmed);
  // confirmar atualiza a página: o cartão continua à vista, agora dizendo que deu certo
  const [mailAsked] = useState(!view.emailConfirmed);
  const [boxes, setBoxes] = useState({ truth: false, documents: false, terms: false, liability: false });
  // abriu depois dos documentos: a autorização é pedida no envio e, marcada, continua à vista
  const [direct, setDirect] = useState(opened > stepNo("files"));
  /** documento que a pessoa abriu fora da ordem */
  const [picked, setPicked] = useState<FileKind | null>(null);
  /** veio do resumo para mudar uma coisa só */
  const [editing, setEditing] = useState(false);
  const { key, label } = SIGNUP_STEPS[step - 1];

  // um "Não" que a lei não deixa passar: ele lê o porquê na hora, sem preencher o resto
  const blocked = one.catA === "no" || one.twoYears === "no" ? refusedText(LAW, Boolean(p)) : one.ear === "no" ? NO_EAR : null;
  /** CNH: quantas perguntas já aparecem. A próxima vem com o Sim da anterior */
  const asks = one.catA !== "yes" ? 1 : one.twoYears !== "yes" ? 2 : one.ear !== "yes" ? 3 : 4;
  const answers = { step, one, about, again: { cpf: !p?.cpf && (again.cpf || about.cpf !== ""), mei: again.mei || about.meiCnpj !== savedMei } };
  const [untouched] = useState(() => JSON.stringify(answers));
  /** enviou, ou está enviando: nada volta para o aparelho */
  const sending = useRef(false);
  /** a data e a CNH que a lei não deixou passar: "não guardamos seus dados" vale também para o aparelho */
  const no = useRef("");
  const keep = useEffectEvent(() => {
    // outra aba pode ter saído ou trocado de conta com esta aberta
    if (!onDevice || sending.current || deviceAccount() !== account) return;
    if (blocked || no.current === JSON.stringify(one)) return clearSignupDrafts();
    if (draft || JSON.stringify(answers) !== untouched) saveSignupDraft(account, base, answers);
  });
  // a cada tela, a cada vez que o servidor guarda, e quando o app vai para o fundo ou a pessoa sai
  useEffect(() => keep(), [step, base]);
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && keep();
    const onLeave = () => keep();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onLeave);
      onLeave();
    };
  }, []);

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

  const go = (to: number, edit = false) => {
    setStep(to);
    setEditing(edit);
    setErrors({});
    setRefused(null);
    window.requestAnimationFrame(() => {
      root.current?.scrollTo({ top: 0 });
      document.getElementById("cadastro-pergunta")?.focus({ preventScroll: true });
    });
  };
  const goBack = () => go(editing ? STEPS : Math.max(1, step - 1));
  const goOn = () => go(editing ? STEPS : step + 1);
  useStepBack({ step: step - 1, busy, onBack: goBack });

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
  // o aviso fica embaixo do cartão: a tela vai até ele, e o leitor de tela também
  const peekWhy = (v: YesNo) => v === "no" && window.setTimeout(() => document.getElementById("cadastro-recusa")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  const showWhy = () =>
    window.setTimeout(() => {
      const el = document.getElementById("cadastro-recusa");
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
  /** os erros de campo aparecem nos campos; o aviso do alto fica para o resto */
  const quiet = (r: ActionResult | null): ActionResult => {
    const x = r ?? { ok: false };
    return !x.ok && x.errors ? { ...x, message: undefined } : x;
  };

  /** mostra os erros na tela deles, que pode ser uma de antes */
  const failAt = (r: ActionResult) => {
    const to = stepOf(r.errors ?? {});
    if (to !== step) go(to, editing || step === STEPS);
    fail(r);
  };

  async function saveOne() {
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
    if (r.ok) return goOn();
    if (r.errors) return failAt(r);
    setRefused("why" in r ? (r.why ?? null) : null);
    no.current = JSON.stringify(one);
    clearSignupDrafts();
    showWhy();
  }

  async function saveTwo() {
    let later = false;
    const r = await runAction(async (): Promise<ActionResult> => {
      const x = quiet(await savePartAction(2, null, aboutForm(about)));
      if (x.ok || !x.errors) return x;
      const errors = stepErrors(x.errors, step);
      // falta só o que ainda vai ser perguntado
      later = Object.keys(errors).length === 0;
      return { ...x, errors };
    });
    if (!r) return;
    if (r.ok || later) return goOn();
    if (r.errors) failAt(r);
  }

  /** o cadastro está em conferência: enviado aqui, ou pelo servidor quando chegou o último arquivo da correção */
  function finished() {
    sending.current = true;
    clearSignupDrafts();
    router.replace(at === "app" ? PLACES.app.profile : "/motoboys/meu");
  }

  async function submit() {
    const fd = new FormData();
    for (const [k, on] of Object.entries(boxes)) if (on) fd.set(k, "yes");
    sending.current = true;
    const r = await runAction(async () => {
      const x = (await submitAction(null, fd)) ?? { ok: false };
      return x.ok ? { ...x, message: undefined } : x;
    });
    if (r?.ok) return finished();
    sending.current = false;
    if (!r?.errors) return;
    setSent((s) => s.filter((k) => !r.errors?.[k]));
    failAt(r);
  }

  function next() {
    if (busy) return;
    if (key === "cnh" && blocked) return void showWhy();
    setRefused(null);
    // data pela metade nem sai daqui: o servidor só diria "inválida"
    const empty: Errors = {};
    if (key === "you") {
      if (!dateKey(one.birth)) empty.birth = ["Informe a data completa, como 10/05/1990."];
      else if (docProblem("date", one.birth)) empty.birth = [docProblem("date", one.birth)!];
      if (!one.citySlug) empty.citySlug = ["Escolha a cidade."];
    }
    if (key === "cnh") {
      const k = (["catA", "twoYears", "ear"] as const)[asks - 1];
      if (k) empty[k] = ["Responda sim ou não."];
      else if (!dateKey(one.expires)) empty.expires = ["Informe a data completa, como está na CNH."];
      else if (docProblem("date", one.expires)) empty.expires = [docProblem("date", one.expires)!];
    }
    if (key === "duty" && !boxes.liability) empty.liability = ["Leia e marque para continuar."];
    if (key === "files" && !boxes.documents) empty.documents = ["Autorize a conferência para mandar os documentos."];
    if (Object.keys(empty).length) return fail({ ok: false, errors: empty });
    if (key === "files") {
      const missing = NEED.filter((k) => !sent.includes(k));
      if (!missing.length) return setDirect(false), goOn();
      setPicked(missing[0]);
      setErrors({ [missing[0]]: [MISSING[missing[0]]] });
      root.current?.querySelector(`[data-kind="${missing[0]}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    // a data e a cidade só são guardadas junto com a CNH: antes dela não se sabe se a pessoa pode
    if (key === "cnh" || (key === "you" && editing)) return start(saveOne);
    if (PART_TWO.includes(key)) return start(saveTwo);
    if (key === "review") return start(submit);
    goOn();
  }

  const fields = { value: about, set: (part: Partial<About>) => (setAbout((a) => ({ ...a, ...part })), clear(...Object.keys(part))), errors };
  const consent = <Consent own short={key === "files"} byPerson={p?.byPerson} checked={boxes.documents} error={e("documents")} onChange={(documents) => (setBoxes((b) => ({ ...b, documents })), clear("documents"))} />;
  // celular simples: no máximo duas camadas de desfoque. Com os cartões de vidro, o topo e o rodapé ficam lisos
  const solid = key === "files" || key === "review";
  const skip = key === "pay" && !about.dailyFrom && !about.deliveryFrom && !about.meiCnpj;
  const got = NEED.filter((k) => sent.includes(k)).length;
  /** um documento de cada vez: o que a pessoa abriu ou, senão, o primeiro que falta */
  const turnOf = picked && !sent.includes(picked) ? picked : NEED.find((k) => !sent.includes(k));
  const turn = (kind: FileKind) => ({ folded: kind !== turnOf, onOpen: () => setPicked(kind) });
  const extra: FileKind[] = ["CNH_BACK", "COURSE", "BIKE_DOC"];
  const city = cities.find((c) => c.slug === one.citySlug)?.name;
  const also = new Intl.ListFormat("pt-BR").format(cities.filter((c) => c.slug !== one.citySlug && about.alsoCities.includes(c.slug)).map((c) => c.name));
  const file = (kind: FileKind, title: string, more: Partial<Parameters<typeof FileField>[0]> = {}) => (
    <FileField key={kind} look="card" art={docArt(kind)} kind={kind} title={title} sent={sent.includes(kind)} error={e(kind)} onSent={(resent) => (resent ? finished() : (setSent((s) => (s.includes(kind) ? s : [...s, kind])), clear(kind)))} {...more} />
  );

  return (
    <div ref={root} className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-bg">
      <div className="flex min-h-full flex-col">
        <header className={cn("sticky top-0 z-30 pt-[env(safe-area-inset-top)]", solid ? "bg-bg" : "bg-bg/90 backdrop-blur-md")}>
          <div className="mx-auto flex h-14 w-full max-w-[720px] items-center justify-between gap-3 px-2 sm:h-16 sm:px-5">
            {step > 1 ? (
              <button type="button" onClick={goBack} disabled={busy} aria-label={editing ? "Voltar para o resumo" : "Voltar para a tela anterior"} className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken active:scale-[.96]">
                <ArrowLeft className="size-[22px]" strokeWidth={2.2} />
              </button>
            ) : (
              <Link href={at === "app" ? PLACES.app.profile : "/motoboys"} aria-label="Sair do cadastro" className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken">
                <X className="size-[22px]" strokeWidth={2.2} />
              </Link>
            )}
            <Help href={whatsappLink(supportPhone, "Olá! Preciso de ajuda com o cadastro de motoboy.")} />
          </div>
          <div className="mx-auto w-full max-w-[480px] px-4 pb-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Progresso do cadastro" aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step} aria-valuetext={`Passo ${step} de ${STEPS}: ${label}`}>
              <span className="block h-full rounded-full bg-brand transition-[width] duration-500 ease-soft" style={{ width: `${(step / STEPS) * 100}%` }} />
            </div>
          </div>
        </header>

        <form
          ref={form}
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault();
            next();
          }}
          className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pt-3 sm:pt-7"
        >
          <p className="mb-1.5 text-[13px] font-semibold text-fg-2">
            {editing ? "Mudar" : `Passo ${step} de ${STEPS}`}
            {store && step === 1 && <span className="font-medium"> · convite de {store.name}</span>}
          </p>
          <div key={step} className="stagger grid grid-cols-[minmax(0,1fr)] gap-3 pb-6">
            {asked.length > 0 && <Note>{asked.map((a) => a.text).join(" ")}</Note>}
            {asked.length > 0 && p?.canAskPerson && <AskPerson />}
            {(again.cpf || again.mei) && (
              <Note tone="plain">
                Você continua de onde parou. Por segurança, {again.cpf && again.mei ? "o CPF e o CNPJ do MEI não ficam" : again.cpf ? "o CPF não fica" : "o CNPJ do MEI não fica"} no aparelho.{" "}
                {key === (again.cpf ? "name" : "pay") ? (
                  "Digite de novo."
                ) : (
                  <button type="button" onClick={() => go(stepNo(again.cpf ? "name" : "pay"))} className="font-semibold text-ink underline underline-offset-2">
                    Digitar de novo
                  </button>
                )}
              </Note>
            )}
            {key === "you" && (
              <>
                <Question id="cadastro-pergunta" title="Quem vai rodar?" text="Deixe a CNH por perto. Quem contrata e paga é a loja." />
                <Box>
                <DocField kind="date" id="birth" label="Data de nascimento" value={one.birth} onChange={(birth) => (setOne((o) => ({ ...o, birth })), clear("birth"))} autoComplete="bday" error={e("birth")} />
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
                </Box>
              </>
            )}

            {key === "cnh" && (
              <>
                <Question id="cadastro-pergunta" title="Sua CNH" text="Responda com ela na mão." />
                <Box>
                  <div className="-my-2.5 grid divide-y divide-line">
                    <Ask name="catA" label="Tem a categoria A?" value={one.catA} error={e("catA")} onChange={(catA) => (setOne((o) => ({ ...o, catA })), clear("catA"), peekWhy(catA))} />
                    {asks > 1 && <Ask name="twoYears" label="Categoria A há 2 anos ou mais?" value={one.twoYears} error={e("twoYears")} onChange={(twoYears) => (setOne((o) => ({ ...o, twoYears })), clear("twoYears"), peekWhy(twoYears))} />}
                    {asks > 2 && <Ask name="ear" label="Tem EAR escrito nela?" more={<EarSheet label="O que é EAR?" className={cn(textButton, "-my-1.5 justify-self-start")} />} value={one.ear} error={e("ear")} onChange={(ear) => (setOne((o) => ({ ...o, ear })), clear("ear"), peekWhy(ear))} />}
                  </div>
                  {asks > 3 && <DocField kind="date" id="expires" label="A CNH vale até" value={one.expires} onChange={(expires) => (setOne((o) => ({ ...o, expires })), clear("expires"))} error={e("expires")} />}
                </Box>
                {(blocked ?? refused) && (
                  <div id="cadastro-recusa" role="alert" tabIndex={-1} className="scroll-mb-28 outline-none">
                    <Note>{blocked ?? refused}</Note>
                  </div>
                )}
              </>
            )}

            {key === "name" && (
              <>
                <Question id="cadastro-pergunta" title="Seus dados" text="Do jeito que estão na CNH." />
                <Box>
                  <NameFields {...fields} cpfSaved={p?.cpf ?? ""} />
                </Box>
              </>
            )}

            {key === "contact" && (
              <>
                <Question id="cadastro-pergunta" title="Contato e cidades" />
                <Box>
                  <ContactFields {...fields} cities={cities.filter((c) => c.slug !== one.citySlug)} />
                </Box>
              </>
            )}

            {key === "bike" && (
              <>
                <Question id="cadastro-pergunta" title="Moto e bag" />
                <Box>
                  <BikeFields {...fields} />
                </Box>
              </>
            )}

            {key === "course" && (
              <>
                <Question id="cadastro-pergunta" title={about.hasBike === "yes" ? "Curso e placa" : "Curso de motofrete"} text={COURSE_TEXT} />
                <Box>
                  <CourseFields {...fields} />
                </Box>
              </>
            )}

            {key === "pay" && (
              <>
                <Question id="cadastro-pergunta" title="Quanto você cobra?" text="O mínimo, se quiser. A loja vê antes de te chamar, e o valor de cada trabalho vocês combinam." />
                <Box>
                  <PriceFields {...fields} />
                </Box>
                <FoldPart title="Tenho MEI" text="Só se você tiver CNPJ." icon={<ReceiptText />} start={Boolean(about.meiCnpj) || again.mei} force={Boolean(e("meiCnpj"))}>
                  <MeiField {...fields} />
                </FoldPart>
              </>
            )}

            {key === "files" && (
              <>
                <Question id="cadastro-pergunta" title="Documentos e fotos" text={boxes.documents ? "Um de cada vez. O que já foi fica guardado." : "São três: CNH, selfie e foto do perfil."} />
                {consent}
                {/* antes de autorizar, nenhum arquivo sai do celular */}
                <div hidden={!boxes.documents}>
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    <FilesGlass got={sent} />
                    {file("CNH", "CNH", { pdf: true, ...turn("CNH"), hint: "Melhor o PDF do app da CNH. Ou foto dela aberta, com o QR. Não mande print." })}
                    {file("SELFIE", "Selfie com o papel", { camera: "user", ...turn("SELFIE"), ...(p?.phoneCode ? { sentText: `Recebido. Código ${p.phoneCode}`, children: <SelfieGuide code={p.phoneCode} /> } : { hint: "Rosto e papel bem visíveis." }) })}
                    {file("PHOTO", "Foto do perfil", { camera: "user", ...turn("PHOTO"), hint: "Só o rosto. É com ela que a loja confere você na porta." })}
                    <FoldPart title="Outros documentos" text="Só se tiver. Não precisa para enviar." icon={<Paperclip />} start={extra.some((k) => sent.includes(k))} force={extra.some((k) => Boolean(e(k)) || asked.some((a) => a.files.some((f) => f === k)))}>
                      <div className="-my-3 grid grid-cols-[minmax(0,1fr)] divide-y divide-line">
                        {file("CNH_BACK", "Verso da CNH", { look: "row", camera: "environment", hint: "Só se você mandou foto e a observação EAR está no verso." })}
                        {file("COURSE", "Certificado do curso", { look: "row", pdf: true, hint: "Foto ou PDF." })}
                        {about.hasBike === "yes" && file("BIKE_DOC", "Documento da moto", { look: "row", pdf: true, hint: "Foto ou PDF." })}
                      </div>
                    </FoldPart>
                    <p className="flex items-start gap-2 px-1 pt-1 text-[12.5px] leading-snug text-fg-2">
                      <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
                      Só para conferir o cadastro. {docsText} A loja nunca recebe sua CNH nem sua selfie.
                    </p>
                  </div>
                </div>
              </>
            )}

            {key === "duty" && <DutyStep id="cadastro-pergunta" checked={boxes.liability} error={e("liability")} onChange={(liability) => (setBoxes((b) => ({ ...b, liability })), clear("liability"))} />}

            {key === "review" && (
              <>
                <Question id="cadastro-pergunta" title="Confira e envie" text="Algo errado? Toque em Mudar e volte para cá." />
                <Summary
                  rows={[
                    ["you", "Você", [one.birth, city]],
                    ["cnh", "CNH", [`Vale até ${one.expires}`]],
                    ["name", "Nome", [about.legalName, `A loja vê: ${about.publicName}`]],
                    ["contact", "Contato", [about.phone, also ? `Também ${also}` : "Só a minha cidade"]],
                    ["bike", "Moto", [about.hasBike === "yes" ? [about.bikeModel, about.bikeColor, about.plate].filter(Boolean).join(", ") : "Só com a da loja", about.hasBag ? "Com bag" : "Sem bag"]],
                    ["course", "Curso", [{ DECLARED: "Tenho", NO: "Não tenho", UNKNOWN: "Não sei" }[about.course ?? "UNKNOWN"]]],
                    ["pay", "Valores", [[about.dailyFrom && `Diária R$ ${about.dailyFrom}`, about.deliveryFrom && `Entrega R$ ${about.deliveryFrom}`].filter(Boolean).join(", ") || "Não informados"]],
                    ["files", "Documentos", [`${got} de ${NEED.length} enviados`]],
                  ]}
                  onEdit={(k) => go(stepNo(k), true)}
                />
                {got < NEED.length && <FilesGlass got={sent} onMissing={() => go(stepNo("files"), true)} />}
                {mailAsked && <MailCode email={email} done={mailOk || view.emailConfirmed} error={e("email")} onDone={() => (setMailOk(true), clear("email"))} />}

                {/* quem volta direto para esta tela com os arquivos já guardados */}
                {direct && consent}
                <Box>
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
                </Box>
                <NextUp byPerson={p?.byPerson} at={at} />
              </>
            )}
          </div>

          <div className={cn("sticky bottom-0 z-20 -mx-4 mt-auto px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3", solid ? "bg-bg" : "bg-bg/95 backdrop-blur-md")}>
            <button type="submit" disabled={busy} className={cn(inkButton, "min-h-13! w-full text-[16px]!")}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {step === STEPS ? "Enviar cadastro" : editing ? "Guardar e voltar ao resumo" : skip ? "Pular por agora" : "Continuar"}
              {!busy && step < STEPS && !editing && <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const MISSING = { CNH: "Mande a CNH.", SELFIE: "Mande a selfie com o papel.", PHOTO: "Mande a foto do perfil." };
const EMPTY_ABOUT: About = {
  legalName: "", publicName: "", cpf: "", phone: "", alsoCities: [], meiCnpj: "", hasBike: null, bikeModel: "", bikeColor: "", bikeYear: "", plate: "", hasBag: false, course: null, redPlate: null, inspection: null, dailyFrom: "", deliveryFrom: "",
};

/** Pergunta de sim ou não numa linha: a resposta fica à direita */
function Ask({ name, label, more, value, error, onChange }: { name: string; label: string; /** ajuda, embaixo da pergunta */ more?: ReactNode; value: YesNo | null; error?: string; onChange: (v: YesNo) => void }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} aria-describedby={error ? `${id}-msg` : undefined} aria-invalid={error ? true : undefined} className="grid gap-1.5 py-2.5">
      <div className="flex items-center gap-3">
        <p id={id} className="min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink">
          {label}
        </p>
        <div className={cn("flex shrink-0 rounded-full bg-sunken p-1", error && "ring-[1.5px] ring-danger")}>
          {YES_NO.map((o) => (
            <label
              key={o.key}
              className={cn(
                "hit-y relative grid h-10 w-[58px] cursor-pointer place-items-center rounded-full text-[14px] font-semibold transition-colors has-focus-visible:ring-4 has-focus-visible:ring-ink/15",
                value === o.key ? "bg-ink text-on-ink" : "text-ink hover:bg-raised",
              )}
            >
              <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onChange(o.key)} className="sr-only" />
              {o.label}
            </label>
          ))}
        </div>
      </div>
      {more}
      {error && <FieldError id={`${id}-msg`}>{error}</FieldError>}
    </div>
  );
}
