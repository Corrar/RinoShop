"use client";

import { useEffect, useRef, useState } from "react";
import { useFormDraft } from "@/components/ui/use-draft";
import { DraftNotice } from "@/components/ui/draft-notice";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Car, Check, CircleAlert, CircleHelp, ClipboardList, Eye, EyeOff, Loader2, PenLine, Pencil, Wrench, X } from "lucide-react";
import { SERVICE_CATEGORY_SLUGS, storeKindOf, type StoreKind } from "@/lib/verticals";
import { ON_REQUEST_SUGGESTED } from "@/lib/catalog-mode";
import { Logo } from "@/components/brand/logo";
import { CategoryIcon } from "@/components/brand/category-icon";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { weakPassword } from "@/lib/password-strength";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { ColorField, PendingButton, useActionForm, useHiddenInputValue } from "./fields";
import { StoreListingPreview } from "./store-preview";
import { HoodPicker, exactHood } from "./hood-picker";
import { hoodAfterCity } from "./hood-after-city";
import { maskPhone } from "./phone-mask";
import { CityPicker } from "./city-picker";
import { StoreLocationButton, type FoundResult, type StoreLocated } from "./store-location-button";
import { keepsGps, nearestServedCity, streetLine } from "@/lib/store-location";
import { HOME_CITY, type City } from "@/lib/city-search";
import { useStepBack } from "@/components/ui/use-step-back";
import type { Provider } from "@/lib/oauth";
import { SocialLinks } from "@/app/(auth)/social-links";
import { asksTrade, isCarServiceNiche, isGarageNiche, kindHint as kindHintOf, kindTyping, signupTrade, tradeTyping, type KindHint } from "@/lib/niche-search";
import { saysPhoto, teachesByName } from "@/lib/service-kinds";
import type { TradeChoice } from "@/lib/store-save";
import { cleanTrade } from "@/lib/trade-kits";
import { cleanPack, cleanTradeKey, tradeLabel, type TradeKey } from "@/lib/trade-packs";
import { TradePicker } from "./trade-picker";
import { NicheSearchInput, NicheSearchStatus, useNicheSearch } from "./niche-search-box";
import {
  ACCOUNT_FIELDS,
  BUSINESS_FIELDS,
  MAX_CATEGORIES,
  OTHER_MAX,
  checkAccount,
  checkBusiness,
  firstError,
  searchPick,
  toggleCategory,
  type FieldErrors,
} from "./onboarding-validate";

type Category = { id: string; name: string; icon: string; color: string; slug?: string; keywords?: string };
type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export type LookStore = {
  name: string;
  kind: StoreKind;
  tagline: string;
  /** exemplo de frase do ramo desta loja */
  example: string;
  brandColor: string;
  logoUrl: string | null;
  categoryName: string;
  categoryIcon: string;
  neighborhood: string;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
};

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

function StepTitle({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid gap-1">
      <h2 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[30px]">{title}</h2>
      <p className="text-[14.5px] leading-snug text-fg-2">{text}</p>
    </div>
  );
}

/** Pergunta de cada tela do cadastro (uma por vez, como nos apps de banco) */
function Question({ title, text, id }: { title: string; text?: React.ReactNode; id: string }) {
  return (
    <div className="grid gap-2">
      <h1 id={id} className="text-balance text-[28px] font-bold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[32px]">
        {title}
      </h1>
      {text && <p className="text-[15px] leading-snug text-fg-2">{text}</p>}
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
  "h-14 w-full min-w-0 rounded-[16px] border-[1.5px] border-transparent bg-sunken px-4 text-[17px] text-ink outline-none " +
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
  srLabel,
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
  /** a pergunta da tela já diz o que é: o rótulo fica só para leitores de tela */
  srLabel?: boolean;
  children: React.ReactNode;
}) {
  const Label = group ? "p" : "label";
  return (
    <div className="grid min-w-0 gap-2">
      <Label
        {...(group ? { id: `${htmlFor}-label` } : { htmlFor: labelFor ?? htmlFor })}
        className={cn("flex items-center gap-2 text-[14.5px] font-semibold text-ink", srLabel && "sr-only")}
      >
        {label}
        {optional && <span className="rounded-full border border-line-2 px-2 text-[11.5px] font-medium text-fg-2">opcional</span>}
      </Label>
      {children}
      <p id={`${htmlFor}-msg`} className={cn("min-w-0 text-[13px] leading-snug", error ? "flex items-start gap-1.5 font-medium text-danger" : "text-fg-2", !error && !hint && "hidden")}>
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

/**
 * Uma pergunta por tela: conta (nome, e-mail, senha, celular), loja (nome, o que vende,
 * WhatsApp, endereço, documento) e a revisão. Quem já entrou pula a conta.
 */
type StepKey = "name" | "email" | "password" | "phone" | "store" | "category" | "whatsapp" | "place" | "document" | "review";
const ACCOUNT_STEPS: StepKey[] = ["name", "email", "password", "phone"];
const BUSINESS_STEPS: StepKey[] = ["store", "category", "whatsapp", "place", "document"];
/** campos validados em cada tela */
const STEP_FIELDS: Record<StepKey, readonly string[]> = {
  name: ["ownerName"],
  email: ["email"],
  password: ["password"],
  phone: ["ownerPhone"],
  store: ["storeName"],
  category: ["categories", "categoryOther"],
  whatsapp: ["whatsapp"],
  place: ["city", "neighborhood", "address"],
  document: ["document"],
  review: [],
};
/** campos que o servidor devolve com outro nome */
const SERVER_KEY: Record<string, string> = { categoryId: "categories", categoryIds: "categories", cityId: "city" };

export function OnboardingWizard({
  loggedUser,
  categories,
  neighborhoods,
  plan,
  action,
  support,
  socialProviders = [],
}: {
  loggedUser: { name: string; email: string; phone?: string | null } | null;
  categories: Category[];
  neighborhoods: string[];
  plan: { headline: string; detail: string; pill?: string };
  action: Action;
  /** contato do suporte (Configurações do admin) */
  support: { phone: string; email: string };
  /** login social disponível (Google/Apple): pula as telas da conta */
  socialProviders?: Provider[];
}) {
  const { state, pending, onSubmit } = useActionForm(action, { ownFocus: true });
  const keys: StepKey[] = [...(loggedUser ? [] : ACCOUNT_STEPS), ...BUSINESS_STEPS, "review"];
  const [step, setStep] = useState(0);
  const current = keys[step];
  const stepOf = (field: string) => keys.find((k) => STEP_FIELDS[k].includes(field)) ?? keys[0];

  const [showPass, setShowPass] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [otherOn, setOtherOn] = useState(false);
  const [categoryOther, setCategoryOther] = useState("");
  // pesquisa de ramo no topo das categorias (não entra no rascunho)
  const [nicheQuery, setNicheQuery] = useState("");
  // a que a pesquisa marcou sozinha, até a pessoa tocar ou limpar; e a que ela desmarcou na mão
  const [autoPick, setAutoPick] = useState<string | null>(null);
  const [offPick, setOffPick] = useState<string | null>(null);
  // presta serviço: null = a pessoa ainda não mexeu na chave, e vale a sugestão do ramo pesquisado
  // ("lava-jato" → Automotivo já vem ligado). A sugestão só conta com Automotivo escolhido
  const [servicesChoice, setServicesChoice] = useState<boolean | null>(null);
  const [servicesHint, setServicesHint] = useState(false);
  // achou Serviços pesquisando "fotografia" ou "aula de inglês": a loja já nasce no ramo certo, e não em instalação
  const [kindHint, setKindHint] = useState<KindHint>("");
  // o que valia antes da pesquisa que está na tela (kindTyping)
  const [kindBase, setKindBase] = useState<KindHint>("");
  // profissão: null = a pessoa ainda não tocou, e vale o que a pesquisa ou o nome da loja dizem
  const [tradeChoice, setTradeChoice] = useState<TradeChoice>(null);
  const [tradeHint, setTradeHint] = useState<TradeKey | "">("");
  const [tradeBase, setTradeBase] = useState<TradeKey | "">("");
  // produtos sob consulta: null = segue a sugestão do ramo (mercado, farmácia…); o lojista pode trocar
  const [onRequestChoice, setOnRequestChoice] = useState<boolean | null>(null);
  // garagem: null = ainda não respondeu; quem pesquisa "garagem" ou "seminovos" já vem com a chave ligada
  const [garageChoice, setGarageChoice] = useState<boolean | null>(null);
  const [garageHint, setGarageHint] = useState(false);
  const [document, setDocument] = useState("");
  const [sameNumber, setSameNumber] = useState(true);
  const [whatsappOwn, setWhatsappOwn] = useState("");
  const [address, setAddress] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  // cidade primeiro: os bairros vêm da cidade escolhida (a do app já vem com a lista do servidor)
  const [city, setCity] = useState<City | null>(HOME_CITY);
  const [hoods, setHoods] = useState(neighborhoods);
  const [hoodsLoading, setHoodsLoading] = useState(false);
  const hoodReq = useRef(0);
  // ponto do GPS ("Usar a localização atual"): vira o pino da loja enquanto a rua e o bairro forem os achados
  const [gps, setGps] = useState<{ lat: number; lng: number; address: string; neighborhood: string } | null>(null);
  const gpsPin = gps && keepsGps(gps, { address, neighborhood }) ? gps : null;

  /** `keepHood`: bairro mantido mesmo fora da lista da cidade nova (o do GPS; `true` = o que estiver no campo) */
  function chooseCity(next: City, keepHood?: string | true) {
    if (next.id === city?.id) return;
    setCity(next);
    setHoodsLoading(true);
    const before = neighborhood;
    const req = ++hoodReq.current;
    fetch(`/api/bairros?cidade=${next.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ neighborhoods?: string[] }>) : { neighborhoods: [] }))
      .catch(() => ({ neighborhoods: [] as string[] }))
      .then((d) => {
        if (req !== hoodReq.current) return;
        const list = d.neighborhoods ?? [];
        setHoods(list);
        setNeighborhood((cur) => hoodAfterCity(list, cur, keepHood, before));
        setHoodsLoading(false);
      });
  }

  // um telefone só: o WhatsApp da loja começa igual ao celular da conta
  const ownerNumber = loggedUser ? maskPhone(loggedUser.phone ?? "") : ownerPhone;
  const canShare = ownerNumber.replace(/\D/g, "").length >= 10;
  const whatsapp = sameNumber && canShare ? ownerNumber : whatsappOwn;

  const accountValues = { ownerName, email, password, ownerPhone };
  const businessValues = { storeName, categoryIds, otherOn, categoryOther, whatsapp, document, cityId: city?.id ?? null, address, neighborhood };
  const live: FieldErrors = { ...(loggedUser ? {} : checkAccount(accountValues)), ...checkBusiness(businessValues) };

  // campos marcados na última tentativa de avançar: a mensagem some assim que o campo fica certo
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  // erros que só o servidor sabe (ex.: e-mail já cadastrado): somem quando o campo muda
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState<string | null>(null);
  const errorOf = (k: string) => serverErrors[k] ?? (flagged.has(k) ? live[k] : undefined) ?? null;
  const [focusKey, setFocusKey] = useState<{ key: string } | null>(null);

  /** muda um campo e apaga o erro do servidor daquele campo */
  /** "Usar a localização atual": cidade, bairro, rua e número a partir do GPS */
  function fillFromGps(p: StoreLocated): FoundResult {
    const here = nearestServedCity(p.lat, p.lng);
    if (!here) return { error: "Não achamos uma cidade do Vitraa aqui. Se a loja fica em outro lugar, escolha a cidade e digite o endereço." };
    const line = p.street ? streetLine(p.street, p.number) : address;
    const hood = p.neighborhood ? (exactHood(hoods, p.neighborhood) ?? p.neighborhood) : neighborhood;
    if (serverErrors.city) setServerErrors((e) => without(e, "city"));
    chooseCity({ id: here.id, name: here.name, uf: here.uf }, hood);
    // o GPS pode demorar: só troca o que ele achou, sem devolver o valor antigo por cima do digitado
    if (p.neighborhood) edit("neighborhood", setNeighborhood)(hood);
    if (p.street) edit("address", setAddress)(line);
    setGps({ lat: p.lat, lng: p.lng, address: line, neighborhood: hood });
    if (!p.street) return { note: "Achamos a loja no mapa, mas não o nome da rua. Digite rua e número." };
    if (!p.number) return { note: "Confira o número: o mapa nem sempre sabe." };
    return null;
  }

  function edit<T>(key: string, set: (v: T) => void) {
    return (v: T) => {
      set(v);
      if (serverErrors[key]) setServerErrors((e) => without(e, key));
    };
  }

  // erro do servidor: volta para a tela do campo e mostra a mensagem embaixo dele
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
        setStep(keys.indexOf(stepOf(first)));
        setFocusKey({ key: first });
      } else setGeneral(state.message ?? "Não conseguimos concluir o cadastro. Tente de novo.");
    }
  }

  // ao trocar de tela, o foco vai para o campo da pergunta (teclado aberto, como nos apps)
  const [autoFocus, setAutoFocus] = useState(false);
  function goTo(i: number) {
    setFlagged(new Set());
    setGeneral(null);
    setAutoFocus(true);
    setStep(Math.max(0, Math.min(keys.length - 1, i)));
  }

  // o Voltar do celular faz o mesmo que a seta do topo: só sai do cadastro na primeira tela
  useStepBack({ step, busy: pending, onBack: () => goTo(step - 1) });

  /** valida só a tela atual; avança sem erros */
  function advance() {
    const fields = STEP_FIELDS[current];
    const bad = fields.filter((k) => live[k] || serverErrors[k]);
    if (bad.length) {
      setFlagged(new Set(bad));
      setFocusKey({ key: bad[0] });
      return;
    }
    goTo(step + 1);
  }

  // leva o foco (e a tela) até o primeiro campo com erro
  useEffect(() => {
    if (!focusKey) return;
    const el = window.document.getElementById(focusKey.key);
    const target = (el?.matches("input,select,textarea,button") ? el : el?.querySelector<HTMLElement>("button,input")) ?? el;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [focusKey]);

  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    // na tela do endereço, cidade e bairro são listas: focar abriria a lista por cima da tela
    if (!autoFocus || current === "place") return;
    const field = formRef.current?.querySelector<HTMLInputElement>(`[data-step="${current}"] input:not([type=hidden]):not([type=checkbox])`);
    // no celular o teclado só abre com toque; no computador o cursor já fica no campo
    field?.focus({ preventScroll: true });
  }, [current, autoFocus]);

  // rascunho na sessão da aba: ligação ou aba fechada pelo celular no meio não perde o cadastro
  // (a senha nunca entra no rascunho; quem volta digita de novo)
  const draft = useFormDraft(
    "cadastro-empresa",
    { ownerName, email, ownerPhone, storeName, categoryIds, otherOn, categoryOther, servicesChoice, servicesHint, kindHint, tradeChoice, tradeHint, onRequestChoice, garageChoice, garageHint, document, sameNumber, whatsappOwn, address, neighborhood, city },
    {
      ownerName: "",
      email: "",
      ownerPhone: "",
      storeName: "",
      categoryIds: [] as string[],
      otherOn: false,
      categoryOther: "",
      servicesChoice: null as boolean | null,
      servicesHint: false,
      kindHint: "" as KindHint,
      tradeChoice: null as TradeChoice,
      tradeHint: "" as TradeKey | "",
      onRequestChoice: null as boolean | null,
      garageChoice: null as boolean | null,
      garageHint: false,
      document: "",
      sameNumber: true,
      whatsappOwn: "",
      address: "",
      neighborhood: "",
      city: HOME_CITY as City | null,
    },
    {
      ownerName: setOwnerName,
      email: setEmail,
      ownerPhone: setOwnerPhone,
      storeName: setStoreName,
      categoryIds: setCategoryIds,
      otherOn: setOtherOn,
      categoryOther: setCategoryOther,
      servicesChoice: setServicesChoice,
      servicesHint: setServicesHint,
      kindHint: setKindHint,
      tradeChoice: setTradeChoice,
      tradeHint: setTradeHint,
      onRequestChoice: setOnRequestChoice,
      garageChoice: setGarageChoice,
      garageHint: setGarageHint,
      document: setDocument,
      sameNumber: setSameNumber,
      whatsappOwn: setWhatsappOwn,
      address: setAddress,
      neighborhood: setNeighborhood,
      // outra cidade: busca os bairros dela de novo, sem apagar o bairro que veio junto no rascunho
      city: (c) => (c ? chooseCity(c, true) : setCity(c)),
    },
    state,
  );

  const chosen = categoryIds.map((id) => categories.find((c) => c.id === id)).filter((c): c is Category => Boolean(c));
  const primary = chosen[0];
  const picked = categoryIds.length + (otherOn ? 1 : 0);
  const full = picked >= MAX_CATEGORIES;
  // Beleza, Saúde e Serviços já são serviço (vale a primeira escolhida, como no servidor); nas outras (Automotivo, Casa...) a pessoa diz se presta serviço
  const serviceCategory = Boolean(primary?.slug && SERVICE_CATEGORY_SLUGS.has(primary.slug));
  const bigCatalog = chosen.some((c) => c.slug && ON_REQUEST_SUGGESTED.has(c.slug));
  const onRequest = bigCatalog && (onRequestChoice ?? true);
  // só o ramo automotivo vê a pergunta
  const automotive = chosen.some((c) => c.slug === "automotivo");
  const garage = automotive && (garageChoice ?? garageHint);
  const at = { slugs: chosen.map((c) => c.slug), categoryOther: otherOn ? categoryOther : null };
  const asks = picked > 0 && asksTrade(tradeHint, storeName, at);
  // a mesma conta do servidor: a pesquisa, depois o nome da loja; só fica a que serve para a categoria
  const trade = picked > 0 ? signupTrade(asks ? tradeChoice : null, tradeHint, storeName, at) : null;
  // "Outra" não é nenhuma da lista
  const pro = cleanTradeKey(trade);
  const services = servicesChoice ?? (Boolean(cleanTrade(pro)) || Boolean(pro && pro === tradeHint && cleanPack(pro)) || (automotive && servicesHint) || (otherOn && (saysPhoto(categoryOther) || teachesByName(categoryOther))));
  const inServices = chosen.some((c) => c.slug === "servicos");
  const nicheView = useNicheSearch(nicheQuery, categories);
  const shownCategories = nicheView.ids
    ? nicheView.ids.map((id) => categories.find((c) => c.id === id)).filter((c): c is Category => Boolean(c))
    : categories;
  /** o que a pesquisa diz além da categoria: lava-jato já presta serviço, "seminovos" já vende veículos, "fotografia" já é foto */
  function noteCategory(slug: string | undefined, q: string) {
    if (slug === "automotivo") {
      setServicesHint(isCarServiceNiche(q));
      setGarageHint(isGarageNiche(q));
    }
    if (slug === "servicos") {
      setKindHint(kindHintOf(q));
      setKindBase(kindHintOf(q));
    }
  }
  // a pesquisa achou uma categoria só: ela já vem marcada
  const only = nicheView.ids?.length === 1 && !nicheView.suggestion ? nicheView.ids[0] : null;
  const searchKey = `${nicheQuery}|${only}|${nicheView.loading}`;
  const [seenSearch, setSeenSearch] = useState({ key: searchKey, q: nicheQuery });
  if (searchKey !== seenSearch.key) {
    setSeenSearch({ key: searchKey, q: nicheQuery });
    const next = searchPick({ ids: categoryIds, auto: autoPick, off: offPick }, { q: nicheQuery, before: seenSearch.q, found: only, loading: nicheView.loading, otherOn });
    if (next.ids !== categoryIds) edit("categories", setCategoryIds)(next.ids);
    setAutoPick(next.auto);
    setOffPick(next.off);
    if (next.auto && nicheQuery.length >= seenSearch.q.length) noteCategory(categories.find((c) => c.id === next.auto)?.slug, nicheQuery);
  }
  function tapCategory(c: Category) {
    const on = categoryIds.includes(c.id);
    edit("categories", setCategoryIds)(toggleCategory(categoryIds, c.id, otherOn));
    setAutoPick(null);
    if (on) setOffPick(c.id);
    else if (!full) noteCategory(c.slug, nicheQuery);
  }
  function pickOtherNiche(name: string) {
    if (!otherOn && full) return;
    edit("categories", setOtherOn)(true);
    edit("categoryOther", setCategoryOther)(name);
    setNicheQuery("");
  }
  const categoryLabel = [...chosen.map((c) => c.name), ...(otherOn ? [categoryOther.trim() || "Outro"] : [])].join(" · ");

  const firstName = (loggedUser?.name ?? ownerName).trim().split(/\s+/)[0] ?? "";
  const shop = storeName.trim() || "sua loja";
  const isAccount = ACCOUNT_STEPS.includes(current);
  const group = isAccount ? "Sua conta" : current === "review" ? "Revisão" : "Sua loja";
  const progress = (step + 1) / keys.length;
  const help = support.phone.replace(/\D/g, "");
  const helpHref = help
    ? `https://wa.me/55${help}?text=${encodeURIComponent("Olá! Tenho uma dúvida sobre o cadastro de empresa no Vitraa.")}`
    : `https://instagram.com/${INSTAGRAM}`;
  const show = (k: StepKey) => cn("grid gap-6", current !== k && "hidden");
  const stepProps = (k: StepKey) => ({ "data-step": k, "aria-hidden": current !== k, "aria-labelledby": `q-${k}` });

  const perks = (
    <ul className="flex flex-wrap gap-1.5">
      {[plan.pill ?? "Grátis", "Sem taxa por pedido", "Leva 2 minutos"].map((t) => (
        <li key={t} className="inline-flex h-7 items-center gap-1 rounded-full bg-mint-soft px-2.5 text-[12.5px] font-semibold text-mint">
          <Check className="size-3.5" strokeWidth={2.8} /> {t}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-card">
      {/* topo: voltar, a marca e a ajuda; embaixo, a barra de progresso */}
      <header className="sticky top-0 z-30 bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-[1040px] items-center justify-between gap-3 px-2 sm:h-16 sm:px-5">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => goTo(step - 1)}
              aria-label="Voltar para a tela anterior"
              className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken active:scale-[.96]"
            >
              <ArrowLeft className="size-[22px]" strokeWidth={2.2} />
            </button>
          ) : (
            <Link href="/" aria-label="Sair do cadastro" className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunken">
              <X className="size-[22px]" strokeWidth={2.2} />
            </Link>
          )}
          <Logo suffix="empresas" />
          <a
            href={helpHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken"
          >
            <CircleHelp className="size-[18px]" strokeWidth={2.2} />
            <span className="max-sm:sr-only">Ajuda</span>
          </a>
        </div>
        <div
          className="h-1 w-full bg-sunken"
          role="progressbar"
          aria-label="Progresso do cadastro"
          aria-valuemin={1}
          aria-valuemax={keys.length}
          aria-valuenow={step + 1}
          aria-valuetext={`Tela ${step + 1} de ${keys.length}: ${group}`}
        >
          <span className="block h-full bg-ink transition-[width] duration-500 ease-soft" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1040px] flex-1 grid-cols-[minmax(0,1fr)] gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
        <form
          ref={formRef}
          noValidate
          onSubmit={(e) => {
            if (current !== "review") {
              e.preventDefault();
              advance();
              return;
            }
            // revisão: confere tudo de novo antes de enviar (dados podem ter mudado ao voltar)
            const order = [...(loggedUser ? [] : ACCOUNT_FIELDS), ...BUSINESS_FIELDS];
            const first = firstError(live, order);
            if (first) {
              e.preventDefault();
              const target = stepOf(first);
              goTo(keys.indexOf(target));
              setFlagged(new Set(STEP_FIELDS[target].filter((k) => live[k])));
              setFocusKey({ key: first });
              return;
            }
            setGeneral(null);
            draft.clear();
            onSubmit(e);
          }}
          className="mx-auto flex w-full max-w-[480px] flex-col pt-7 sm:pt-12 lg:mx-0"
        >
          <p className="mb-3 text-[13px] font-semibold text-fg-2">
            {group} · <span className="tabular-nums">{step + 1} de {keys.length}</span>
          </p>
          <DraftNotice show={draft.restored} onDiscard={draft.discard} title="Cadastro recuperado" label="Confira e continue." />

          <div key={current} className="stagger grid grid-cols-[minmax(0,1fr)]">
            {/* CONTA */}
            {!loggedUser && (
              <>
                <section className={show("name")} {...stepProps("name")}>
                  <Question id="q-name" title="Vamos colocar sua loja no Vitraa" text="Primeiro, como você se chama?" />
                  {perks}
                  {/* com o Google, a conta já sai pronta e o cadastro volta direto para os dados da loja */}
                  <SocialLinks providers={socialProviders} next="/cadastro/empresa" divider="ou crie com e-mail" />
                  <WField srLabel label="Seu nome" htmlFor="ownerName" error={errorOf("ownerName")} hint="Nome e sobrenome.">
                    <WInput
                      id="ownerName"
                      name="ownerName"
                      value={ownerName}
                      onChange={(e) => edit("ownerName", setOwnerName)(e.target.value)}
                      autoComplete="name"
                      enterKeyHint="next"
                      placeholder="Maria da Silva"
                      {...invalidProps("ownerName", errorOf("ownerName"))}
                    />
                  </WField>
                  <p className="text-[14px] text-fg-2">
                    Já tem conta no Vitraa?{" "}
                    <Link href="/entrar?next=/cadastro/empresa" className="font-semibold text-ink underline underline-offset-4">
                      Entre
                    </Link>{" "}
                    e continue daqui.
                  </p>
                </section>

                <section className={show("email")} {...stepProps("email")}>
                  <Question id="q-email" title={firstName ? `Prazer, ${firstName}! Qual é o seu e-mail?` : "Qual é o seu e-mail?"} text="É com ele que você entra no painel da loja." />
                  <WField srLabel label="E-mail" htmlFor="email" error={errorOf("email")}>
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
                      enterKeyHint="next"
                      placeholder="voce@email.com"
                      {...invalidProps("email", errorOf("email"))}
                    />
                  </WField>
                </section>

                <section className={show("password")} {...stepProps("password")}>
                  <Question id="q-password" title="Crie uma senha" text="Para entrar no painel da loja." />
                  <WField
                    srLabel
                    label="Senha"
                    htmlFor="password"
                    error={errorOf("password")}
                    hint={
                      weakPassword(password) && password.length >= 8 ? (
                        <span className="font-medium text-coral">Fácil de adivinhar</span>
                      ) : (
                        <span className={cn("inline-flex items-center gap-1.5", password.length >= 8 && "font-medium text-mint")}>
                          <Check className={cn("size-3.5", password.length < 8 && "opacity-40")} strokeWidth={2.8} aria-hidden />
                          Pelo menos 8 caracteres
                        </span>
                      )
                    }
                  >
                    <div className="relative">
                      <WInput
                        id="password"
                        name="password"
                        type={showPass ? "text" : "password"}
                        value={password}
                        onChange={(e) => edit("password", setPassword)(e.target.value)}
                        autoComplete="new-password"
                        enterKeyHint="next"
                        className="pr-12"
                        {...invalidProps("password", errorOf("password"))}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:text-fg"
                        aria-label={showPass ? "Esconder senha" : "Mostrar senha"}
                      >
                        {showPass ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                      </button>
                    </div>
                  </WField>
                </section>

                <section className={show("phone")} {...stepProps("phone")}>
                  <Question id="q-phone" title="Qual é o seu celular?" text="Com DDD. Só usamos para falar com você sobre a loja." />
                  <WField srLabel label="Seu celular" htmlFor="ownerPhone" error={errorOf("ownerPhone")}>
                    <WInput
                      id="ownerPhone"
                      name="ownerPhone"
                      type="tel"
                      inputMode="tel"
                      value={ownerPhone}
                      onChange={(e) => edit("ownerPhone", setOwnerPhone)(maskPhone(e.target.value))}
                      autoComplete="tel-national"
                      enterKeyHint="next"
                      placeholder="(18) 99876-5432"
                      {...invalidProps("ownerPhone", errorOf("ownerPhone"))}
                    />
                  </WField>
                </section>
              </>
            )}

            {/* LOJA */}
            <section className={show("store")} {...stepProps("store")}>
              <Question
                id="q-store"
                title="Qual é o nome da sua loja?"
                text={loggedUser ? `Olá, ${firstName}! Do jeito que os clientes conhecem.` : "Do jeito que os clientes conhecem."}
              />
              {loggedUser && perks}
              <WField srLabel label="Nome da loja" htmlFor="storeName" error={errorOf("storeName")}>
                <WInput
                  id="storeName"
                  name="storeName"
                  value={storeName}
                  onChange={(e) => edit("storeName", setStoreName)(e.target.value)}
                  maxLength={60}
                  enterKeyHint="next"
                  placeholder="Ex.: Espaço da Ana"
                  {...invalidProps("storeName", errorOf("storeName"))}
                />
              </WField>
            </section>

            <section className={show("category")} {...stepProps("category")}>
              <Question id="q-category" title={`O que ${shop} faz?`} text={`Escolha até ${MAX_CATEGORIES}. Não achou? Pesquise o seu ramo.`} />
              <NicheSearchInput
                value={nicheQuery}
                onChange={(q) => {
                  setNicheQuery(q);
                  const said = tradeTyping({ q: nicheQuery, hint: tradeHint, base: tradeBase }, q);
                  // a pesquisa nova diz outra profissão: vale mais que a tocada antes
                  if (said.hint && said.hint !== tradeHint) setTradeChoice(null);
                  setTradeHint(said.hint);
                  setTradeBase(said.base);
                  // Serviços já escolhido: a pesquisa nova ainda diz (ou desdiz) o ramo
                  if (!inServices) return;
                  const next = kindTyping({ q: nicheQuery, hint: kindHint, base: kindBase }, q);
                  setKindHint(next.hint);
                  setKindBase(next.base);
                }}
              />
              <NicheSearchStatus view={nicheView} onPickOther={pickOtherNiche} blocked={full && !otherOn} />
              <WField
                group
                srLabel
                label="Categoria"
                htmlFor="categories"
                error={errorOf("categories")}
                hint={full ? "Pronto: 2 escolhidas. Toque numa escolhida para trocar." : undefined}
              >
                <input type="hidden" name="categoryIds" value={categoryIds.join(",")} />
                <input type="hidden" name="otherOn" value={otherOn ? "1" : ""} />
                <div
                  id="categories"
                  className={cn("-m-1 grid grid-cols-2 gap-2 rounded-[18px] p-1", errorOf("categories") && "ring-[1.5px] ring-danger")}
                  role="group"
                  aria-labelledby="categories-label"
                  aria-describedby="categories-msg"
                >
                  {shownCategories.map((c) => {
                    const on = categoryIds.includes(c.id);
                    const off = !on && full;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => tapCategory(c)}
                        aria-pressed={on}
                        aria-disabled={off || undefined}
                        className={cn(
                          "relative flex min-h-[58px] min-w-0 items-center gap-2.5 rounded-[16px] border-[1.5px] p-2.5 pr-2 text-left text-[14.5px] font-semibold leading-tight transition-[color,background-color,border-color,opacity] active:scale-[.98]",
                          on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink hover:border-ink/40",
                          off && "opacity-40",
                        )}
                      >
                        <span className={cn("grid size-9 shrink-0 place-items-center rounded-[12px]", on ? "bg-on-ink/15" : "bg-sunken")}>
                          <CategoryIcon name={c.icon} className="size-[18px]" />
                        </span>
                        <span className="min-w-0 hyphens-auto">{c.name}</span>
                        {on && <Picked />}
                      </button>
                    );
                  })}
                  {(!nicheView.ids || otherOn) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!otherOn && full) return;
                      edit("categories", setOtherOn)(!otherOn);
                    }}
                    aria-pressed={otherOn}
                    aria-disabled={(!otherOn && full) || undefined}
                    className={cn(
                      "relative flex min-h-[58px] items-center gap-2.5 rounded-[16px] border-[1.5px] border-dashed p-2.5 pr-2 text-left text-[14.5px] font-semibold transition-[color,background-color,border-color,opacity] active:scale-[.98]",
                      otherOn ? "border-solid border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink hover:border-ink/40",
                      !otherOn && full && "opacity-40",
                    )}
                  >
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-[12px]", otherOn ? "bg-on-ink/15" : "bg-sunken")}>
                      <PenLine className="size-[17px]" strokeWidth={2.2} />
                    </span>
                    Outro
                    {otherOn && <Picked />}
                  </button>
                  )}
                </div>
              </WField>
              {asks ? <TradePicker label="Sua profissão" value={trade} onChange={setTradeChoice} /> : <input type="hidden" name="trade" value={trade ?? ""} />}
              <input type="hidden" name="offersServices" value={services && !serviceCategory ? "1" : ""} />
              <input type="hidden" name="serviceKind" value={inServices ? kindHint : ""} />
              {!serviceCategory && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={services}
                  onClick={() => setServicesChoice(!services)}
                  className={cn(
                    "flex items-center gap-3 rounded-[18px] border-[1.5px] p-3.5 text-left transition-colors",
                    services ? "border-ink bg-card" : "border-line-2 hover:border-ink/40",
                  )}
                >
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", services ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>
                    <Wrench className="size-[18px]" strokeWidth={2.2} />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <b className="text-[15px] font-semibold text-ink">Eu presto serviços</b>
                    <span className="text-[13px] leading-snug text-fg-2">Lavajato, instalação, conserto, aulas…</span>
                  </span>
                  <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", services ? "bg-ink" : "bg-raised")}>
                    <span className={cn("absolute top-1 size-5 rounded-full bg-white shadow transition-[left]", services ? "left-6" : "left-1")} />
                  </span>
                </button>
              )}
              <input type="hidden" name="catalogOnRequest" value={onRequest ? "1" : ""} />
              {bigCatalog && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={onRequest}
                  onClick={() => setOnRequestChoice(!onRequest)}
                  className={cn(
                    "flex items-center gap-3 rounded-[18px] border-[1.5px] p-3.5 text-left transition-colors",
                    onRequest ? "border-ink bg-card" : "border-line-2 hover:border-ink/40",
                  )}
                >
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", onRequest ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>
                    <ClipboardList className="size-[18px]" strokeWidth={2.2} />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <b className="text-[15px] font-semibold text-ink">Produtos sob consulta</b>
                    <span className="text-[13px] leading-snug text-fg-2">Tem muitos itens? Não precisa cadastrar o estoque: o cliente pergunta ou manda a lista pelo WhatsApp.</span>
                  </span>
                  <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", onRequest ? "bg-ink" : "bg-raised")}>
                    <span className={cn("absolute top-1 size-5 rounded-full bg-white shadow transition-[left]", onRequest ? "left-6" : "left-1")} />
                  </span>
                </button>
              )}
              <input type="hidden" name="sellsVehicles" value={garage ? "1" : ""} />
              {automotive && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={garage}
                  onClick={() => setGarageChoice(!garage)}
                  className={cn(
                    "flex items-center gap-3 rounded-[18px] border-[1.5px] p-3.5 text-left transition-colors",
                    garage ? "border-ink bg-card" : "border-line-2 hover:border-ink/40",
                  )}
                >
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", garage ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>
                    <Car className="size-[18px]" strokeWidth={2.2} />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <b className="text-[15px] font-semibold text-ink">Vendo carros, motos ou caminhões</b>
                    <span className="text-[13px] leading-snug text-fg-2">Cada veículo com várias fotos, preço, pagamento e se aceita troca.</span>
                  </span>
                  <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", garage ? "bg-ink" : "bg-raised")}>
                    <span className={cn("absolute top-1 size-5 rounded-full bg-white shadow transition-[left]", garage ? "left-6" : "left-1")} />
                  </span>
                </button>
              )}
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
            </section>

            <section className={show("whatsapp")} {...stepProps("whatsapp")}>
              <Question id="q-whatsapp" title="Em qual WhatsApp os clientes chamam?" text="Este número aparece na sua loja." />
              {canShare && (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2" role="radiogroup" aria-label="Número do WhatsApp da loja">
                  {[
                    { on: true, title: "Meu celular", detail: ownerNumber },
                    { on: false, title: "Outro número", detail: "Da loja ou de um funcionário" },
                  ].map((o) => {
                    const checked = sameNumber === o.on;
                    return (
                      <button
                        key={o.title}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => {
                          setSameNumber(o.on);
                          // escolheu outro número: o campo começa vazio, pronto para digitar
                          if (!o.on && sameNumber) setWhatsappOwn("");
                          if (serverErrors.whatsapp) setServerErrors((e) => without(e, "whatsapp"));
                          if (!o.on) setFocusKey({ key: "whatsapp" });
                        }}
                        className={cn(
                          "flex min-h-[64px] items-center gap-3 rounded-[18px] border-[1.5px] px-4 text-left transition-colors",
                          checked ? "border-ink bg-card" : "border-line-2 hover:border-ink/40",
                        )}
                      >
                        <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]", checked ? "border-ink bg-ink" : "border-line-2")}>
                          {checked && <span className="size-2 rounded-full bg-on-ink" />}
                        </span>
                        <span className="grid min-w-0">
                          <b className="text-[15.5px] font-semibold text-ink">{o.title}</b>
                          <span className="truncate text-[13.5px] tabular-nums text-fg-2">{o.detail}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className={cn(canShare && sameNumber && "hidden")}>
                <WField srLabel={!canShare} label="Número do WhatsApp" htmlFor="whatsapp" error={errorOf("whatsapp")}>
                  <WInput
                    id="whatsapp"
                    name="whatsapp"
                    type="tel"
                    inputMode="tel"
                    value={whatsapp}
                    onChange={(e) => {
                      setSameNumber(false);
                      edit("whatsapp", setWhatsappOwn)(maskPhone(e.target.value));
                    }}
                    enterKeyHint="next"
                    placeholder="(18) 99876-5432"
                    {...invalidProps("whatsapp", errorOf("whatsapp"))}
                  />
                </WField>
              </div>
            </section>

            <section className={show("place")} {...stepProps("place")}>
              <Question id="q-place" title="Onde fica a loja?" text="Para os clientes da Região acharem você." />
              <StoreLocationButton onFound={fillFromGps} />
              {gpsPin && (
                <>
                  <input type="hidden" name="gpsLat" value={gpsPin.lat} />
                  <input type="hidden" name="gpsLng" value={gpsPin.lng} />
                </>
              )}
              <WField label="Cidade" htmlFor="city" error={errorOf("city")}>
                <input type="hidden" name="cityId" value={city?.id ?? ""} />
                <CityPicker
                  id="city"
                  value={city}
                  onChange={(c) => {
                    if (serverErrors.city) setServerErrors((e) => without(e, "city"));
                    chooseCity(c);
                  }}
                  className={wInput}
                  {...invalidProps("city", errorOf("city"))}
                />
              </WField>
              <WField
                label="Bairro"
                htmlFor="neighborhood"
                error={errorOf("neighborhood")}
                hint={hoodsLoading ? `Buscando os bairros de ${city?.name}…` : hoods.length ? "Não achou o seu? Digite o nome." : undefined}
              >
                <input type="hidden" name="neighborhood" value={neighborhood} />
                <HoodPicker
                  id="neighborhood"
                  value={neighborhood}
                  onChange={edit("neighborhood", setNeighborhood)}
                  options={hoods}
                  loading={hoodsLoading}
                  title={`Bairros de ${city?.name ?? "sua cidade"}`}
                  placeholder={hoods.length || hoodsLoading ? "Digite ou escolha" : "Nome do bairro"}
                  className={wInput}
                  {...invalidProps("neighborhood", errorOf("neighborhood"))}
                />
              </WField>
              <WField label="Rua e número" htmlFor="address" error={errorOf("address")}>
                <WInput
                  id="address"
                  name="address"
                  value={address}
                  onChange={(e) => edit("address", setAddress)(e.target.value)}
                  autoComplete="street-address"
                  enterKeyHint="next"
                  placeholder="Rua XV de Novembro, 250"
                  {...invalidProps("address", errorOf("address"))}
                />
              </WField>
            </section>

            <section className={show("document")} {...stepProps("document")}>
              <Question id="q-document" title="Tem CNPJ ou CPF da loja?" text="É opcional e não aparece para os clientes. Ajuda a gente a conferir a loja." />
              <WField srLabel label="CNPJ ou CPF" optional htmlFor="document" error={errorOf("document")}>
                <WInput
                  id="document"
                  name="document"
                  inputMode="numeric"
                  value={document}
                  onChange={(e) => edit("document", setDocument)(maskDocument(e.target.value))}
                  enterKeyHint="next"
                  placeholder="00.000.000/0000-00"
                  {...invalidProps("document", errorOf("document"))}
                />
              </WField>
            </section>

            {/* REVISÃO */}
            <section className={show("review")} {...stepProps("review")}>
              <Question id="q-review" title="Tudo certo?" text="Confira e conclua. Nada vai para o app antes disso." />
              <div className="grid overflow-hidden rounded-[20px] border border-line">
                <ReviewGroup title="Sua loja" onEdit={() => goTo(keys.indexOf("store"))}>
                  <ReviewRow label="Loja" value={storeName.trim()} />
                  <ReviewRow label={picked > 1 ? "Categorias" : "Categoria"} value={categoryLabel + (pro ? ` · ${tradeLabel(pro)}` : "") + (services && !serviceCategory ? " · presta serviços" : "") + (onRequest ? " · produtos sob consulta" : "") + (garage ? " · vende veículos" : "")} />
                  <ReviewRow label="WhatsApp" value={whatsapp} />
                  <ReviewRow label="Endereço" value={[address.trim(), neighborhood.trim()].filter(Boolean).join(" · ")} />
                  <ReviewRow label="Cidade" value={city ? `${city.name} - ${city.uf}` : ""} />
                  <ReviewRow label="CNPJ ou CPF" value={document || "Não informado"} muted={!document} />
                </ReviewGroup>
                {!loggedUser && (
                  <ReviewGroup title="Sua conta" onEdit={() => goTo(keys.indexOf("name"))}>
                    <ReviewRow label="Nome" value={ownerName.trim()} />
                    <ReviewRow label="E-mail" value={email.trim()} />
                    <ReviewRow label="Celular" value={ownerPhone} />
                  </ReviewGroup>
                )}
              </div>
              <PlanNote plan={plan} />
              {general && <FormMessage state={{ ok: false, message: general }} />}
            </section>
          </div>

          {/* botão de avançar sempre à mão: preso no pé da tela no celular */}
          <div className="sticky bottom-0 z-20 -mx-5 mt-auto bg-card/95 px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-4 backdrop-blur-md sm:static sm:mx-0 sm:mt-9 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            {current === "review" ? (
              <>
                <button
                  type="submit"
                  disabled={pending}
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[16.5px] font-semibold text-on-ink transition-[background-color,transform,opacity] hover:bg-ink/90 active:scale-[.98] disabled:opacity-60"
                >
                  {pending ? (
                    <>
                      <Loader2 className="size-[18px] animate-spin" /> Concluindo…
                    </>
                  ) : (
                    <>
                      <Check className="size-[18px]" strokeWidth={2.6} /> Concluir cadastro
                    </>
                  )}
                </button>
                <p className="mt-3 text-center text-[12.5px] leading-snug text-fg-2">
                  Ao concluir, você aceita os{" "}
                  <Link href="/termos" target="_blank" className="font-semibold text-ink underline underline-offset-2">
                    termos de uso
                  </Link>{" "}
                  e a{" "}
                  <Link href="/privacidade" target="_blank" className="font-semibold text-ink underline underline-offset-2">
                    política de privacidade
                  </Link>
                  .
                </p>
              </>
            ) : (
              <div className="grid gap-2">
                <button
                  type="submit"
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-6 text-[16.5px] font-semibold text-on-ink transition-[background-color,transform] hover:bg-ink/90 active:scale-[.98]"
                >
                  {current === "document" && !document ? "Pular esta etapa" : "Continuar"}
                  <ArrowRight className="size-[18px]" strokeWidth={2.4} />
                </button>
              </div>
            )}
          </div>
        </form>

        {/* no computador, a loja vai tomando forma ao lado enquanto a pessoa responde */}
        <aside className="hidden content-start gap-3 pt-12 lg:sticky lg:top-24 lg:grid">
          <span className="text-[13px] font-semibold text-fg-2">Assim sua loja aparece no app</span>
          <StoreListingPreview
            store={{
              name: storeName,
              kind: storeKindOf({ categorySlug: primary?.slug, offersServices: services }),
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
        </aside>
      </div>
    </div>
  );
}


/** selo de escolhida no canto do cartão (não rouba espaço do nome da categoria) */
function Picked() {
  return (
    <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-mint text-white ring-2 ring-card">
      <Check className="size-3" strokeWidth={3.2} />
    </span>
  );
}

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
          className="-my-1 -mr-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-ink underline-offset-4 hover:bg-sunken"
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
      <dd className={cn("min-w-0 break-words font-semibold", muted ? "font-medium text-fg-3" : "text-ink")}>{value || "Falta preencher"}</dd>
    </div>
  );
}

/** Instagram do Vitraa: a ajuda quando o WhatsApp de suporte não está configurado */
const INSTAGRAM = "vitraa.app";

/** Passo 3: visual (a loja já existe e a sessão já é de lojista) */
export function OnboardingLook({
  store,
  action,
}: {
  store: LookStore;
  action: Action;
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
        <div className="flex items-start gap-3 rounded-[20px] bg-mint-soft p-4">
          <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-[#2e7d4f] text-white">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          <p className="text-[13.5px] leading-snug text-fg">
            <b className="font-semibold text-ink">Sua loja {store.name} foi criada!</b> Agora deixe ela com a sua cara. Leva 1 minuto.
          </p>
        </div>
        <StepTitle title="Deixe sua loja bonita" text="Dá para mudar tudo isso depois em “Minha loja”." />
        <WField label="Frase de destaque" htmlFor="tagline" error={err("tagline")?.[0]} optional hint={`Resume sua loja em poucas palavras · ${tagline.length}/80`}>
          <WInput
            id="tagline"
            name="tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            maxLength={80}
            placeholder={`Ex.: ${store.example}`}
          />
        </WField>
        <WField group htmlFor="logo" label="Logo" optional hint="PNG ou JPG, de preferência quadrado. Sem logo, usamos as iniciais na cor da marca." error={err("logoUrl")?.[0]}>
          <ImageInput name="logoUrl" defaultValue={store.logoUrl} aspect="square" label="Enviar logo" crop />
        </WField>
        <WField group htmlFor="brandColor" label="Cor da marca" error={err("brandColor")?.[0]}>
          <ColorField name="brandColor" value={color} onChange={setColor} />
        </WField>
        <FormMessage state={state} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/painel?bem-vindo=1" className="py-1 text-center text-[14px] font-semibold text-fg-2 hover:text-ink">
            Pular por enquanto
          </Link>
          <PendingButton pending={pending} variant="ink" size="lg" pendingText="Salvando…" className="w-full sm:w-auto">
            Ir para o meu painel <ArrowRight className="size-4" />
          </PendingButton>
        </div>
      </form>
      {/* no celular a prévia vem antes dos campos: cada mudança aparece na hora */}
      <aside className="-order-1 grid gap-2.5 lg:sticky lg:top-24 lg:order-none">
        <span className="px-1 text-[13px] font-semibold text-fg-2">Assim sua loja aparece no app</span>
        <StoreListingPreview
          store={{
            name: store.name,
            kind: store.kind,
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

/** Depois de concluir: o cadastro está pronto; o visual é um toque final opcional, não um passo */
function DoneStrip() {
  return (
    <div className="grid gap-2.5">
      <p className="flex items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-mint-deep">
          <Check className="size-4" strokeWidth={2.8} /> Cadastro concluído
        </span>
        <span className="font-medium text-fg-2">Toque final · opcional</span>
      </p>
      <span className="block h-1.5 rounded-full bg-[#2e7d4f]" aria-hidden />
    </div>
  );
}
