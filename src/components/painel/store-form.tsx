"use client";

import Link from "next/link";
import { useFormDraft } from "@/components/ui/use-draft";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CalendarClock,
  AtSign,
  Bike,
  Car,
  Check,
  ChevronLeft,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  ImageIcon,
  Loader2,
  MessageCircle,
  Palette,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Wallet,
  Wrench,
} from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { centsToInput, parseMoney } from "@/lib/format";
import { parseHours, type OpeningHours } from "@/lib/hours";
import { GlassTabs } from "@/components/ui/glass";
import { cn, phoneDigits, splitTags } from "@/lib/utils";
import { STORE_SECTIONS, cleanSection, sectionOfErrors, sectionSummaries, sectionsWithError, type StoreSection } from "@/lib/store-sections";
import { changedFields, hiddenFields, savedFields, secondCategory, type StoreField, type TradeChoice } from "@/lib/store-save";
import type { ActionState } from "./action-state";
import {
  ColorField,
  FormSection,
  MoneyInput,
  OptionCard,
  PillRadio,
  TagInput,
  useActionForm,
  useHiddenInputValue,
} from "./fields";
import { BigHeader } from "./surface";
import { StoreHub } from "./store-hub";
import { HoursEditor } from "./hours-editor";
import { DeliveryZonesEditor } from "./delivery-zones";
import { PAYMENT_NAME, type DeliveryZone, type PaymentMethod } from "@/lib/cart";
import { SOCIAL_NAMES, parseSocial, socialLabel, socialInputValue, socialUrl, type SocialKey } from "@/lib/socials";
import { SocialIcon } from "@/components/site/icons";
import { StoreHeaderPreview, StoreListingPreview } from "./store-preview";
import { StoreQuality, type QualityItem } from "./store-quality";
import { AgendaEditor } from "./agenda-editor";
import { BookingEditor } from "./booking-editor";
import type { Booking } from "@/lib/booking";
import { CalendarLink } from "./calendar-link";
import { GoogleCalendarConnect } from "./google-calendar-connect";
import { SERVICE_KINDS, guessServiceKind, type ServiceKind } from "@/lib/service-kinds";
import type { Agenda } from "@/lib/service-agenda";
import { cleanPack, cleanTradeKey, packOf, PACKS, tradeLabel } from "@/lib/trade-packs";
import { picksFromList, TradePicker, TradeSelect } from "./trade-picker";
import { SERVICE_CATEGORY_SLUGS, storeKindOf } from "@/lib/verticals";
import { keepsGps, nearestServedCity, streetLine } from "@/lib/store-location";
import { StoreLocationButton, type FoundResult, type StoreLocated } from "./store-location-button";

export type StoreFormData = {
  slug: string;
  /** página da loja no app; null enquanto ela não está no ar */
  publicHref: string | null;
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  extraCategoryId: string | null;
  /** "Outro" escrito no cadastro (só leitura aqui) */
  categoryOther: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string;
  whatsapp: string | null;
  phone: string | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  youtube: string | null;
  website: string | null;
  email: string | null;
  /** chave Pix para receber pelo app (null = desligado) */
  pixKey: string | null;
  /** formas de pagamento que a loja aceita */
  payments: PaymentMethod[];
  address: string;
  neighborhood: string;
  /** "Rinópolis - SP" */
  city?: string;
  /** UF (decide o fuso do "aberta agora" da prévia) */
  state?: string;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  /** presta serviços (lavajato, instalação, salão...) */
  offersServices: boolean;
  /** produtos sob consulta: loja com muitos itens não precisa cadastrar o estoque */
  catalogOnRequest: boolean;
  /** garagem: vende carros, motos e caminhões */
  sellsVehicles: boolean;
  /** com a loja fechada, o cliente agenda o pedido para quando ela abrir */
  acceptsScheduled: boolean;
  /** ramo do serviço (null = ainda não escolheu) */
  serviceKind: ServiceKind | null;
  /** profissão gravada ou, sem ela, a que o nome da loja diz */
  trade: TradeChoice;
  /** vagas por dia e período */
  serviceAgenda: Agenda;
  /** horário marcado (modo, intervalo, profissionais) */
  booking: Booking;
  /** pedidos futuros marcados por período (aviso ao trocar para horário marcado) */
  periodOrders: number;
  /** serviços sem duração (não ocupam o horário marcado) */
  untimedServices: string[];
  /** link secreto da agenda (.ics) já criado; null = ainda não */
  calendarUrl: string | null;
  /** "Conectar Google Agenda": undefined = recurso desligado neste servidor; null = não conectado */
  googleCalendar?: { email: string; needsReconnect: boolean; failing: boolean } | null;
  /** resultado da volta do Google (?agenda=…) */
  googleCalendarResult?: string;
  /** rota de servidor que começa a conexão com o Google */
  googleCalendarHref?: string;
  deliveryFee: number | null;
  deliveryZones: DeliveryZone[];
  deliveryZonesOnly: boolean;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  priceLevel: number;
  tags: string;
  openingHours: string;
  ratingAvg: number;
  ratingCount: number;
  verified: boolean;
  couponLabel?: string | null;
};

/** active false: o admin escondeu a categoria, e a loja que está nela não aparece no app */
type Category = { id: string; slug: string; name: string; icon: string; keywords: string; active: boolean };

const TAG_FALLBACK = ["entrega", "retirada", "cartão", "pix", "delivery", "promoção"];

const SECTION_ICON: Record<StoreSection, typeof FileText> = {
  sobre: FileText,
  visual: Palette,
  contato: MessageCircle,
  horarios: Clock,
  entrega: Bike,
  pagamento: Wallet,
  servico: CalendarClock,
  tipo: Store,
};
function formatPhone(d: string | null) {
  const s = phoneDigits(d);
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  return s;
}

export function StoreForm({
  store,
  categories,
  neighborhoods,
  action,
  calendarAction,
  googleDisconnectAction,
}: {
  store: StoreFormData;
  categories: Category[];
  neighborhoods: string[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  /** cria, troca ou desativa o link da agenda (fora do salvar da loja) */
  calendarAction: (a: "create" | "rotate" | "disable") => Promise<{ ok: boolean; url: string | null; message: string }>;
  googleDisconnectAction: () => Promise<{ ok: boolean; message: string }>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState(store.name);
  const [tagline, setTagline] = useState(store.tagline);
  const [description, setDescription] = useState(store.description);
  const [categoryId, setCategoryId] = useState(store.categoryId);
  const [extraCategoryId, setExtraCategoryId] = useState(store.extraCategoryId ?? "");
  const [color, setColor] = useState(store.brandColor);
  const [neighborhood, setNeighborhood] = useState(store.neighborhood);
  const [delivery, setDelivery] = useState(store.deliveryAvailable);
  const [pickup, setPickup] = useState(store.pickupAvailable);
  const [services, setServices] = useState(store.offersServices);
  const [onRequest, setOnRequest] = useState(store.catalogOnRequest);
  const [garage, setGarage] = useState(store.sellsVehicles);
  const [scheduled, setScheduled] = useState(store.acceptsScheduled);
  const [serviceKind, setServiceKind] = useState<ServiceKind | null>(store.serviceKind);
  const [trade, setTrade] = useState(store.trade);
  const [agenda, setAgenda] = useState<Agenda>(store.serviceAgenda);
  const [booking, setBooking] = useState<Booking>(store.booking);
  const [fee, setFee] = useState(centsToInput(store.deliveryFee));
  const [zones, setZones] = useState(store.deliveryZones);
  // troca só quando o rascunho volta ou é descartado: o editor de taxas abre de novo com elas
  const [zonesSeed, setZonesSeed] = useState(0);
  const [zonesOnly, setZonesOnly] = useState(store.deliveryZonesOnly);
  const [tMin, setTMin] = useState(store.deliveryTimeMin ? String(store.deliveryTimeMin) : "");
  const [tMax, setTMax] = useState(store.deliveryTimeMax ? String(store.deliveryTimeMax) : "");
  const [priceLevel, setPriceLevel] = useState(store.priceLevel);
  const [tags, setTags] = useState(splitTags(store.tags));
  const [hours, setHours] = useState<OpeningHours>(parseHours(store.openingHours));
  const [previewTab, setPreviewTab] = useState<"lista" | "pagina">("lista");
  const [whatsapp, setWhatsapp] = useState(formatPhone(store.whatsapp));
  const [instagram, setInstagram] = useState(socialInputValue("instagram", store.instagram));
  const [facebook, setFacebook] = useState(socialInputValue("facebook", store.facebook));
  const [tiktok, setTiktok] = useState(socialInputValue("tiktok", store.tiktok));
  const [youtube, setYoutube] = useState(socialInputValue("youtube", store.youtube));
  const socialsFilled = [instagram, facebook, tiktok, youtube].filter((v) => v.replace("@", "").trim().length >= 2).length;

  const [phone, setPhone] = useState(formatPhone(store.phone));
  const [website, setWebsite] = useState(store.website ?? "");
  const [email, setEmail] = useState(store.email ?? "");
  const [pixKey, setPixKey] = useState(store.pixKey ?? "");
  const [payments, setPayments] = useState<PaymentMethod[]>(store.payments);
  const [address, setAddress] = useState(store.address);
  // ponto do GPS ("Usar a localização atual"): vira o pino da loja enquanto a rua e o bairro forem os achados
  const [gps, setGps] = useState<{ lat: number; lng: number; address: string; neighborhood: string } | null>(null);
  const gpsPin = gps && keepsGps(gps, { address, neighborhood }) ? gps : null;
  // fotos do rascunho: troca a chave do campo para ele abrir já com elas
  const [logoSeed, setLogoSeed] = useState(store.logoUrl ?? "");
  const [coverSeed, setCoverSeed] = useState(store.coverUrl ?? "");
  const logoUrl = useHiddenInputValue(formRef, "logoUrl", logoSeed);
  const coverUrl = useHiddenInputValue(formRef, "coverUrl", coverSeed);

  const category = categories.find((c) => c.id === categoryId) ?? categories[0];
  // Beleza, Saúde e Serviços já são serviço; as outras ligam a chave "presta serviços"
  const isService = services || SERVICE_CATEGORY_SLUGS.has(category?.slug ?? "");
  const kind = serviceKind ?? guessServiceKind({ categorySlug: category?.slug, name: store.name, tagline: store.tagline, description: store.description, tags: store.tags, categoryOther: store.categoryOther });
  // "Outra" não é nenhuma da lista
  const pro = cleanTradeKey(trade);
  // barbearia e lava-jato não veem a pergunta; quem já tem profissão sempre pode trocar
  const asksTrade = Boolean(trade || store.trade) || kind === "health" || category?.slug === "saude" || category?.slug === "servicos";
  // o nome já diz a profissão (o da loja salva, não o que está sendo digitado): quem respondeu Não no Início escolhe na lista inteira
  const listsTrades = picksFromList(store.trade) || packOf({ ...store, trade: null, categorySlug: categories.find((c) => c.id === store.categoryId)?.slug }) !== null;
  function pickTrade(t: NonNullable<TradeChoice>) {
    setTrade(t);
    const pack = cleanPack(t);
    if (pack) setServiceKind(PACKS[pack].kind);
  }
  const suggestions = [
    ...new Set([...splitTags(category?.keywords).slice(0, 6), ...TAG_FALLBACK]),
  ];

  const preview = {
    name,
    kind: storeKindOf({ categorySlug: category?.slug, offersServices: services }),
    tagline,
    logoUrl: logoUrl || null,
    coverUrl: coverUrl || null,
    brandColor: color,
    categoryName: category?.name ?? "Categoria",
    categoryIcon: category?.icon ?? "Store",
    neighborhood,
    city: store.city?.split(" - ")[0],
    state: store.state,
    openingHours: JSON.stringify(hours),
    ratingAvg: store.ratingAvg,
    ratingCount: store.ratingCount,
    priceLevel,
    deliveryAvailable: delivery,
    pickupAvailable: pickup,
    deliveryFee: fee.trim() ? parseMoney(fee) || 0 : null,
    deliveryZones: zones,
    deliveryZonesOnly: zonesOnly,
    deliveryTimeMin: Number(tMin) || null,
    deliveryTimeMax: Number(tMax) || null,
    tags,
    verified: store.verified,
    couponLabel: store.couponLabel ?? null,
  };

  const quality: QualityItem[] = [
    { key: "logo", icon: Store, label: "Logo da loja", section: "visual", done: Boolean(logoUrl) },
    { key: "capa", icon: ImageIcon, label: "Foto de capa ou fachada", section: "visual", done: Boolean(coverUrl) },
    { key: "frase", icon: Sparkles, label: "Frase de destaque", section: "sobre", done: tagline.trim().length >= 10 },
    { key: "desc", icon: FileText, label: "Descrição com o que você vende", section: "sobre", done: description.trim().length >= 40 },
    { key: "tags", icon: Search, label: "3 ou mais palavras-chave", section: "sobre", done: tags.length >= 3 },
    { key: "zap", icon: MessageCircle, label: "WhatsApp pra receber pedidos", section: "contato", done: whatsapp.replace(/\D/g, "").length >= 10 },
    { key: "insta", icon: AtSign, label: "Instagram ou outra rede social", section: "contato", done: socialsFilled > 0 },
    { key: "receber", icon: ShoppingBag, label: "Retirada ou entrega", section: "entrega", done: pickup || delivery },
    { key: "horas", icon: Clock, label: "Horário de funcionamento", section: "horarios", done: Object.keys(hours).length > 0 },
  ];

  // alterações não salvas: compara com o último estado salvo; campos não
  // controlados (telefone, site…) marcam "mexeu" pelo evento de input
  /** "Usar a localização atual": preenche rua, número e bairro (só se o GPS estiver na cidade da loja) */
  function fillFromGps(p: StoreLocated): FoundResult {
    const here = nearestServedCity(p.lat, p.lng);
    if (store.city && here && `${here.name} - ${here.uf}` !== store.city)
      return { error: `Você parece estar em ${here.name}, e a loja é de ${store.city}. Para mudar a cidade da loja, fale com o suporte.` };
    const line = p.street ? streetLine(p.street, p.number) : address;
    const hood = p.neighborhood ? (neighborhoods.find((n) => n.localeCompare(p.neighborhood, "pt-BR", { sensitivity: "base" }) === 0) ?? p.neighborhood) : neighborhood;
    // o GPS pode demorar: só troca o que ele achou, sem devolver o valor antigo por cima do digitado
    if (p.street) setAddress(line);
    if (p.neighborhood) setNeighborhood(hood);
    setGps({ lat: p.lat, lng: p.lng, address: line, neighborhood: hood });
    if (!p.street) return { note: "Achamos a loja no mapa, mas não o nome da rua. Digite rua e número." };
    if (!p.number) return { note: "Confira o número: o mapa nem sempre sabe." };
    return null;
  }

  // a lista do que mudou vai no salvar e o servidor grava só isso: o resto da tela pode estar velho,
  // se a loja foi mudada em outro aparelho (ver lib/store-save.ts)
  const fields = {
    // a segunda igual à principal o servidor tira: a tela conta como tirada também
    name, tagline, description, categoryId, extraCategoryId: secondCategory(categoryId, extraCategoryId), priceLevel, tags, logo: logoUrl, cover: coverUrl, color,
    whatsapp, phone, website, email, instagram, facebook, tiktok, youtube, payments, pixKey,
    address, neighborhood, gps: gpsPin && [gpsPin.lat, gpsPin.lng], pickup, delivery, fee, tMin, tMax, zones, zonesOnly,
    hours, scheduled, trade, serviceKind: kind, agenda, booking, services, onRequest, garage,
  } satisfies Record<StoreField, unknown>;
  const [baseline, setBaseline] = useState(fields);
  const changed = changedFields(baseline, fields, hiddenFields({ delivery, service: isService, timeBooking: booking.mode === "TIME", gps: Boolean(gpsPin) }));
  // quantas vezes mexeu (digitação) e quantas dessas já estão salvas
  const [touches, setTouches] = useState(0);
  const [savedTouches, setSavedTouches] = useState(0);
  // o que foi enviado: mudança feita durante o "Salvando…" continua como não salva
  const [sent, setSent] = useState({ fields, changed, touches: 0 });
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) {
      setBaseline(savedFields(baseline, sent.fields, sent.changed));
      setSavedTouches(sent.touches);
    }
  }
  const dirty = touches !== savedTouches || changed.length > 0;

  // rascunho: ligação, câmera ou aba fechada pelo celular no meio da edição não perde nada
  const draft = useFormDraft(
    `loja:${store.slug}`,
    { name, tagline, description, categoryId, extraCategoryId, color, neighborhood, delivery, pickup, services, onRequest, garage, scheduled, trade, serviceKind, agenda, booking, fee, zones, zonesOnly, tMin, tMax, priceLevel, tags, hours, whatsapp, instagram, facebook, tiktok, youtube, phone, website, email, pixKey, payments, address, logo: logoUrl, cover: coverUrl },
    {
      name: store.name,
      tagline: store.tagline,
      description: store.description,
      categoryId: store.categoryId,
      extraCategoryId: store.extraCategoryId ?? "",
      color: store.brandColor,
      neighborhood: store.neighborhood,
      delivery: store.deliveryAvailable,
      pickup: store.pickupAvailable,
      services: store.offersServices,
      onRequest: store.catalogOnRequest,
      garage: store.sellsVehicles,
      scheduled: store.acceptsScheduled,
      trade: store.trade,
      serviceKind: store.serviceKind,
      agenda: store.serviceAgenda,
      booking: store.booking,
      fee: centsToInput(store.deliveryFee),
      zones: store.deliveryZones,
      zonesOnly: store.deliveryZonesOnly,
      tMin: store.deliveryTimeMin ? String(store.deliveryTimeMin) : "",
      tMax: store.deliveryTimeMax ? String(store.deliveryTimeMax) : "",
      priceLevel: store.priceLevel,
      tags: splitTags(store.tags),
      hours: parseHours(store.openingHours),
      whatsapp: formatPhone(store.whatsapp),
      instagram: socialInputValue("instagram", store.instagram),
      facebook: socialInputValue("facebook", store.facebook),
      tiktok: socialInputValue("tiktok", store.tiktok),
      youtube: socialInputValue("youtube", store.youtube),
      phone: formatPhone(store.phone),
      website: store.website ?? "",
      email: store.email ?? "",
      pixKey: store.pixKey ?? "",
      payments: store.payments,
      address: store.address,
      logo: store.logoUrl ?? "",
      cover: store.coverUrl ?? "",
    },
    {
      name: setName,
      tagline: setTagline,
      description: setDescription,
      categoryId: setCategoryId,
      extraCategoryId: setExtraCategoryId,
      color: setColor,
      neighborhood: setNeighborhood,
      delivery: setDelivery,
      pickup: setPickup,
      services: setServices,
      onRequest: setOnRequest,
      garage: setGarage,
      scheduled: setScheduled,
      trade: setTrade,
      serviceKind: setServiceKind,
      agenda: setAgenda,
      booking: setBooking,
      fee: setFee,
      zones: (v) => {
        setZones(v);
        setZonesSeed((n) => n + 1);
      },
      zonesOnly: setZonesOnly,
      tMin: setTMin,
      tMax: setTMax,
      priceLevel: setPriceLevel,
      tags: setTags,
      hours: setHours,
      whatsapp: setWhatsapp,
      instagram: setInstagram,
      facebook: setFacebook,
      tiktok: setTiktok,
      youtube: setYoutube,
      phone: setPhone,
      website: setWebsite,
      email: setEmail,
      pixKey: setPixKey,
      payments: setPayments,
      address: setAddress,
      logo: setLogoSeed,
      cover: setCoverSeed,
    },
    state,
  );

  // um assunto por tela: o endereço (?secao=…) diz qual está aberto e, sem ele, aparece a lista.
  // O formulário é um só: trocar de assunto não perde o que foi digitado nos outros.
  // A troca é na hora (estado daqui); esperar o roteador deixaria o Voltar lento logo depois de salvar.
  const param = useSearchParams().get("secao");
  const [asked, setAsked] = useState(() => cleanSection(param));
  const [seenParam, setSeenParam] = useState(param);
  if (param !== seenParam) {
    setSeenParam(param);
    setAsked(cleanSection(param));
  }
  // "Agenda e serviço" só existe para quem presta serviço: quem ainda não ligou cai onde se liga
  const section = asked === "servico" && !isService ? "tipo" : asked;
  const sections = STORE_SECTIONS.filter((x) => x.id !== "servico" || isService);
  /**
   * A tela anterior do histórico é a lista: o Voltar do topo faz o mesmo que o do celular. Fica nos
   * dois lugares porque salvar apaga a marca do histórico e recarregar apaga a daqui.
   */
  const fromHub = useRef(false);
  const go = useCallback((id: StoreSection | null, how: "push" | "replace") => {
    const url = id ? `/painel/loja?secao=${id}` : "/painel/loja";
    if (how === "push") {
      window.history.pushState({ lista: true }, "", url);
      fromHub.current = true;
    }
    else window.history.replaceState({ lista: id !== null && (fromHub.current || window.history.state?.lista === true) }, "", url);
    if (id === null) fromHub.current = false;
    setAsked(id);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const open = useCallback((id: StoreSection) => go(id, section === null ? "push" : "replace"), [go, section]);
  const backToHub = () => {
    if (fromHub.current || window.history.state?.lista === true) window.history.back();
    else go(null, "replace");
  };
  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname !== "/painel/loja") return;
      const id = cleanSection(new URLSearchParams(window.location.search).get("secao"));
      // o Voltar que só fechou uma janela (Mais, ajuste da foto) não muda de onde a pessoa veio
      fromHub.current = id !== null && (fromHub.current || window.history.state?.lista === true);
      setAsked(id);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // o endereço acompanha: ligar "presta serviços" ali não pode trocar de tela debaixo do dedo
  useEffect(() => {
    if (asked !== "servico" || section !== "tipo") return;
    const t = window.setTimeout(() => go("tipo", "replace"), 0);
    return () => window.clearTimeout(t);
  }, [asked, section, go]);

  // links antigos (#visual, #servico…): abre o assunto certo
  useEffect(() => {
    const openHash = () => {
      const id = cleanSection(window.location.hash.slice(1));
      if (id) go(id, "replace");
    };
    // depois que o roteador do Next passa a acompanhar o histórico
    const t = window.setTimeout(openHash, 0);
    window.addEventListener("hashchange", openHash);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", openHash);
    };
  }, [go]);

  // erro ao salvar num assunto que não está na tela: abre ele (uma vez por resposta)
  const handled = useRef(state);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const target = state && !state.ok ? sectionOfErrors(state.errors, section) : null;
    if (!target) return;
    const t = window.setTimeout(() => open(target), 0);
    return () => window.clearTimeout(t);
  }, [state, section, open]);
  const withError = new Set(state && !state.ok ? sectionsWithError(state.errors) : []);

  // leitor de tela e teclado: o foco acompanha a troca de tela
  const shown = useRef(section);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown.current === section) return;
    const before = shown.current;
    shown.current = section;
    const target = section ? panelRef.current : before && document.getElementById(`abrir-${before}`);
    if (target) target.focus({ preventScroll: true });
  }, [section]);

  const summaries = sectionSummaries({
    name,
    category: category?.name ?? "",
    logo: Boolean(logoUrl),
    cover: Boolean(coverUrl),
    whatsapp,
    socials: socialsFilled,
    hours,
    address,
    pickup,
    delivery,
    fee: preview.deliveryFee == null ? null : Math.round(preview.deliveryFee),
    zones: zones.length,
    atHome: isService,
    payments,
    pixKey: Boolean(pixKey.trim()),
    serviceKind: pro ? tradeLabel(pro) : (SERVICE_KINDS.find((k) => k.id === kind)?.label ?? "Serviço"),
    booking: booking.mode === "TIME",
    services: isService,
    onRequest,
    garage,
  });

  useUnsavedGuard(dirty, { samePage: true });

  /** visível só quando é o assunto aberto (título e explicação ficam no topo da tela) */
  const at = (id: StoreSection) => ({ id, label: STORE_SECTIONS.find((v) => v.id === id)!.label, hidden: section !== id });
  const current = STORE_SECTIONS.find((v) => v.id === section);

  // "Pronto!" aparece e some; erro fica até salvar de novo
  const [hushed, setHushed] = useState(state);
  useEffect(() => {
    if (!state?.ok) return;
    const t = window.setTimeout(() => setHushed(state), 3500);
    return () => window.clearTimeout(t);
  }, [state]);
  const message = state?.message && state !== hushed ? state : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {!current ? (
        <div className="px-1">
        <BigHeader eyebrow="Configurações" title="Minha loja">
          {store.publicHref && (
            <Link
              href={store.publicHref}
              target="_blank"
              className="inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full bg-card px-5 text-[14px] font-semibold text-ink shadow-float transition-colors hover:bg-hover max-lg:hidden"
            >
              Ver minha loja <ExternalLink className="size-4" />
            </Link>
          )}
        </BigHeader>
        </div>
      ) : (
        <header className="px-1">
          <button
            type="button"
            onClick={backToHub}
            className="-ml-2 inline-flex h-11 items-center gap-0.5 rounded-full pl-1 pr-3 text-[15px] font-semibold text-fg-2 transition-colors hover:text-ink active:opacity-60"
          >
            <ChevronLeft className="size-5" /> Minha loja
          </button>
          <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[38px]">{current.label}</h1>
          <p className="mt-2 max-w-xl text-[15px] leading-snug text-fg-2">{current.hint}</p>
        </header>
      )}
    <form
      ref={formRef}
      // quem confere é o servidor: o aviso do navegador não consegue mostrar um campo que está em outro assunto
      noValidate
      onSubmit={(e) => {
        draft.clear();
        setSent({ fields, changed, touches });
        onSubmit(e);
      }}
      onInput={(e) => {
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement && (t.dataset.touch === "1" || !t.type.match(/hidden|checkbox|radio|time/))) setTouches((n) => n + 1);
        if (t instanceof HTMLTextAreaElement) setTouches((n) => n + 1);
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"
    >
      <input type="hidden" name="changed" value={changed.join(",")} />
      <div className="empty:hidden lg:col-span-2">
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
      </div>
      {/* Qualidade + pré-visualização (no celular: embaixo da lista e dos assuntos que mudam a aparência) */}
      <aside
        className={cn(
          "grid gap-3 max-lg:order-2 lg:sticky lg:top-6 lg:order-2",
          section !== null && section !== "sobre" && section !== "visual" && "max-lg:hidden",
        )}
      >
        <div className={cn(section !== null && "max-lg:hidden")}>
          <StoreQuality items={quality} onOpen={open} />
        </div>
        <div className={cn("grid gap-3", section === null && "max-lg:hidden")}>
        <div className="mt-2 flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-ink">
            <span className="live-pulse" aria-hidden /> Prévia ao vivo
          </span>
          <GlassTabs
            label="Prévia"
            kind="radio"
            size="sm"
            value={previewTab}
            onSelect={(k) => setPreviewTab(k as "lista" | "pagina")}
            items={[
              { key: "lista", label: "Na lista" },
              { key: "pagina", label: "Na página" },
            ]}
          />
        </div>
        <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[24px] bg-card p-1.5 shadow-float">
          {previewTab === "lista" ? <StoreListingPreview store={preview} /> : <StoreHeaderPreview store={preview} />}
        </div>
        <p className="px-2 text-center text-[12.5px] leading-snug text-fg-3">
          É assim que os clientes veem sua loja. As mudanças só valem depois de salvar.
        </p>
        {store.publicHref && (
          <Link
            href={store.publicHref}
            target="_blank"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink lg:hidden"
          >
            Ver minha loja <ExternalLink className="size-3.5" />
          </Link>
        )}
        </div>
      </aside>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:order-1">
        {section === null ? (
          <StoreHub
            sections={sections}
            icons={SECTION_ICON}
            summaries={summaries}
            wrong={withError}
            look={{ name, logoUrl: logoUrl || null, coverUrl: coverUrl || null, color }}
            hours={hours}
            onOpen={open}
          />
        ) : (
          // computador: troca de assunto sem voltar para a lista
          <nav className="flex flex-wrap gap-1.5 max-lg:hidden" aria-label="Assuntos">
            {sections.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => open(x.id)}
                aria-current={section === x.id ? "true" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-full px-4 text-[13px] font-semibold transition-colors",
                  section === x.id ? "bg-ink text-on-ink" : "bg-card text-fg-2 shadow-float hover:text-ink",
                )}
              >
                {x.label}
              </button>
            ))}
          </nav>
        )}

        {/* todos os assuntos ficam no formulário (o salvar manda tudo); só o aberto aparece */}
        <div ref={panelRef} tabIndex={-1} hidden={section === null} className="grid gap-5 outline-none">
        <FormSection {...at("sobre")}>
          <Field label="Nome da loja" htmlFor="name" error={err("name")}>
            <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </Field>
          <Field
            label="Frase de destaque"
            htmlFor="tagline"
            error={err("tagline")}
            hint={`Aparece embaixo do nome. Ex.: “O melhor smash burger da cidade”. ${tagline.length}/80`}
          >
            <Input id="tagline" name="tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={80} />
          </Field>
          <Field
            label="Descrição"
            htmlFor="description"
            error={err("description")}
            hint={`Conte o que você vende, diferenciais e o que a loja oferece (ex.: estacionamento). ${description.length}/800`}
          >
            <Textarea
              id="description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={800}
              rows={4}
            />
          </Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field
              label="Categoria"
              htmlFor="categoryId"
              error={err("categoryId")}
              hint={category && !category.active ? "Esta categoria saiu do app. Escolha outra para sua loja voltar a aparecer." : undefined}
            >
              <Select id="categoryId" name="categoryId" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Faixa de preço" hint="$ = econômico · $$$$ = sofisticado">
              <PillRadio
                name="priceLevel"
                value={priceLevel}
                onChange={setPriceLevel}
                options={[1, 2, 3, 4].map((n) => ({ value: n, label: "$".repeat(n) }))}
              />
            </Field>
          </div>
          <Field
            label="Segunda categoria"
            htmlFor="extraCategoryId"
            error={err("extraCategoryId")}
            hint={store.categoryOther ? `No cadastro você escreveu: “${store.categoryOther}”. A loja também aparece na segunda categoria.` : "Opcional. A loja também aparece nela."}
          >
            <Select id="extraCategoryId" name="extraCategoryId" value={extraCategoryId} onChange={(e) => setExtraCategoryId(e.target.value)}>
              <option value="">Nenhuma</option>
              {categories
                .filter((c) => c.id !== categoryId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field
            label="Palavras-chave"
            error={err("tags")}
            hint="Ajudam a sua loja a aparecer na busca. Ex.: hambúrguer, lanche, delivery."
          >
            <TagInput name="tags" value={tags} onChange={setTags} suggestions={suggestions} />
          </Field>
        </FormSection>

        <FormSection {...at("visual")}>
          <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
            <Field label="Logo" hint="Quadrado, de preferência." error={err("logoUrl")}>
              <ImageInput key={logoSeed} name="logoUrl" defaultValue={logoSeed || null} aspect="square" label="Enviar logo" crop />
            </Field>
            <Field label="Capa ou fachada" hint="Foto horizontal da fachada, do ambiente ou dos produtos." error={err("coverUrl")}>
              <ImageInput key={coverSeed} name="coverUrl" defaultValue={coverSeed || null} aspect="wide" label="Enviar foto de capa" crop />
            </Field>
          </div>
          <Field label="Cor da marca" hint="Usada no logo (quando não há imagem), na capa e nos destaques." error={err("brandColor")}>
            <ColorField name="brandColor" value={color} onChange={setColor} />
          </Field>
        </FormSection>

        <FormSection {...at("contato")}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="WhatsApp" htmlFor="whatsapp" error={err("whatsapp")} hint="Com DDD. É o botão mais usado pelos clientes.">
              <Input
                id="whatsapp"
                name="whatsapp"
                inputMode="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(18) 99876-5432"
              />
            </Field>
            <Field label="Telefone fixo" htmlFor="phone" error={err("phone")}>
              <Input id="phone" name="phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(18) 3586-1234" />
            </Field>
            <Field label="Site" htmlFor="website" error={err("website")}>
              <Input id="website" name="website" inputMode="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="www.sualoja.com.br" />
            </Field>
            <Field label="E-mail" htmlFor="email" hint="Só o Vitraa vê. Usamos para falar com você." error={err("email")}>
              <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contato@sualoja.com.br" />
            </Field>
          </div>
          <div className="border-t border-line pt-4">
            <h3 className="text-[15.5px] font-semibold text-ink">Redes sociais</h3>
            <p className="mt-0.5 text-[13px] leading-relaxed text-fg-2">Cole o link do perfil ou só o @. Elas viram botões na sua página.</p>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <SocialField network="instagram" value={instagram} onChange={setInstagram} error={err("instagram")} placeholder="@sualoja" />
            <SocialField network="facebook" value={facebook} onChange={setFacebook} error={err("facebook")} placeholder="facebook.com/sualoja" />
            <SocialField network="tiktok" value={tiktok} onChange={setTiktok} error={err("tiktok")} placeholder="@sualoja" />
            <SocialField network="youtube" value={youtube} onChange={setYoutube} error={err("youtube")} placeholder="youtube.com/@sualoja" />
          </div>
        </FormSection>

        <FormSection {...at("pagamento")}>
          <Field label="O que você aceita" error={err("payments")} hint="Toque para marcar ou desmarcar.">
            <input type="hidden" name="payments" value={payments.join(",")} />
            <div role="group" aria-label="Formas de pagamento" className="flex flex-wrap gap-2">
              {(Object.keys(PAYMENT_NAME) as PaymentMethod[]).map((p) => {
                const on = payments.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPayments((Object.keys(PAYMENT_NAME) as PaymentMethod[]).filter((x) => (x === p ? !on : payments.includes(x))))}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] px-4 text-[14.5px] font-semibold transition-colors focus-visible:ring-4 focus-visible:ring-ink/10",
                      on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg-2 hover:border-fg-3",
                    )}
                  >
                    {on && <Check className="size-4" strokeWidth={2.6} aria-hidden />}
                    {PAYMENT_NAME[p]}
                  </button>
                );
              })}
            </div>
          </Field>
          {payments.includes("PIX") ? (
            <Field
              label="Chave Pix para receber pelo app"
              htmlFor="pixKey"
              error={err("pixKey")}
              hint="E-mail, CPF, CNPJ, telefone ou chave aleatória. O cliente paga pelo app depois que você aceita o pedido; o dinheiro cai direto na sua conta e o Vitraa não cobra nada. Deixe vazio para não usar."
            >
              <Input id="pixKey" name="pixKey" value={pixKey} onChange={(e) => setPixKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="sua chave Pix" />
            </Field>
          ) : (
            // sem Pix marcado a chave continua guardada, só não é usada
            <input type="hidden" name="pixKey" value={pixKey} />
          )}
        </FormSection>

        <FormSection {...at("entrega")}>
          <StoreLocationButton onFound={fillFromGps} />
          {gpsPin && (
            <>
              <input type="hidden" name="gpsLat" value={gpsPin.lat} />
              <input type="hidden" name="gpsLng" value={gpsPin.lng} />
            </>
          )}
          <div className="grid items-start gap-4 sm:grid-cols-[1fr_220px]">
            <Field label="Endereço" htmlFor="address" error={err("address")} hint={`Rua e número, em ${store.city ?? "Rinópolis - SP"}.`}>
              <Input id="address" name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Rua Sete de Setembro, 101" />
            </Field>
            <Field label="Bairro" htmlFor="neighborhood" error={err("neighborhood")}>
              <Input
                id="neighborhood"
                name="neighborhood"
                list="bairros"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
              />
              <datalist id="bairros">
                {neighborhoods.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </Field>
          </div>
          <div className="grid gap-3">
            <p className="text-[13px] font-medium text-fg">{isService ? "Onde você atende" : "Como o cliente recebe"}</p>
            <div className="grid grid-cols-2 gap-3">
              <OptionCard
                name="pickupAvailable"
                checked={pickup}
                onChange={setPickup}
                icon={<ShoppingBag />}
                title={isService ? "No meu endereço" : "Retirada"}
                text={isService ? "O cliente vem até você." : "O cliente busca no balcão."}
              />
              <OptionCard
                name="deliveryAvailable"
                checked={delivery}
                onChange={setDelivery}
                icon={<Bike />}
                title={isService ? "Na casa do cliente" : "Entrega"}
                text={isService ? "Você vai até o cliente." : "Você leva até o cliente."}
              />
            </div>
            {!pickup && !delivery && (
              <p className="rounded-[16px] bg-amber/15 px-4 py-3 text-[13px] text-fg">
                Marque pelo menos uma opção pra o cliente saber como receber o pedido.
              </p>
            )}
            {delivery && (
              <div className="grid gap-4 rounded-[20px] bg-sunken/70 p-4 sm:grid-cols-3">
                <Field
                  label={isService ? "Taxa de deslocamento" : "Taxa de entrega"}
                  htmlFor="deliveryFee"
                  hint={isService ? "Deixe 0,00 se não cobra para ir até o cliente." : "Deixe 0,00 para entrega grátis."}
                  error={err("deliveryFee")}
                >
                  <MoneyInput id="deliveryFee" name="deliveryFee" value={fee} onChange={(e) => setFee(e.target.value)} />
                </Field>
                <Field label="Tempo mínimo (min)" htmlFor="deliveryTimeMin" error={err("deliveryTimeMin")}>
                  <Input
                    id="deliveryTimeMin"
                    name="deliveryTimeMin"
                    inputMode="numeric"
                    value={tMin}
                    onChange={(e) => setTMin(e.target.value.replace(/\D/g, ""))}
                    placeholder="30"
                  />
                </Field>
                <Field label="Tempo máximo (min)" htmlFor="deliveryTimeMax" error={err("deliveryTimeMax")}>
                  <Input
                    id="deliveryTimeMax"
                    name="deliveryTimeMax"
                    inputMode="numeric"
                    value={tMax}
                    onChange={(e) => setTMax(e.target.value.replace(/\D/g, ""))}
                    placeholder="50"
                  />
                </Field>
                <DeliveryZonesEditor
                  key={zonesSeed}
                  neighborhoods={neighborhoods}
                  zones={zones}
                  only={zonesOnly}
                  defaultFee={fee}
                  onChange={(z, o) => {
                    setZones(z);
                    setZonesOnly(o);
                  }}
                />
              </div>
            )}
          </div>
        </FormSection>

        {isService && (
          <FormSection {...at("servico")}>
            <input type="hidden" name="serviceKind" value={kind} />
            <BookingEditor
              value={booking}
              onChange={setBooking}
              openDays={Object.entries(hours)
                .filter(([, v]) => Array.isArray(v) && v.length > 0)
                .map(([k]) => Number(k))}
              periodOrders={store.periodOrders}
              untimedServices={store.untimedServices}
              error={err("booking")?.[0]}
            >
              <AgendaEditor value={agenda} onChange={setAgenda} />
            </BookingEditor>
            {store.googleCalendar !== undefined && (
              <GoogleCalendarConnect
                status={store.googleCalendar}
                result={store.googleCalendarResult}
                connectHref={store.googleCalendarHref ?? null}
                disconnectAction={googleDisconnectAction}
              />
            )}
            <CalendarLink initialUrl={store.calendarUrl} action={calendarAction} alternative={store.googleCalendar !== undefined} />
            {listsTrades ? (
              <TradeSelect value={trade} onChange={pickTrade} slug={category?.slug} />
            ) : (
              asksTrade && <TradePicker label="Profissão" value={trade} onChange={pickTrade} />
            )}
            <div className="grid gap-2">
              <p id="service-kind" className="text-[13.5px] font-semibold text-ink">
                Qual é o seu ramo
              </p>
              <div role="radiogroup" aria-labelledby="service-kind" className="grid gap-2 sm:grid-cols-2">
                {SERVICE_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.id}
                    onClick={() => setServiceKind(k.id)}
                    className={cn(
                      "rounded-[18px] border-[1.5px] bg-card px-4 py-3 text-left transition-colors focus-visible:ring-4 focus-visible:ring-ink/10",
                      kind === k.id ? "border-ink" : "border-line-2 hover:border-fg-3",
                    )}
                  >
                    <span className="block text-[14px] font-semibold text-ink">{k.label}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{k.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          </FormSection>
        )}

        <FormSection {...at("horarios")}>
          <HoursEditor name="openingHours" value={hours} onChange={setHours} />
          {err("openingHours") && <p className="text-xs text-danger">{err("openingHours")?.[0]}</p>}
          {!isService && (
            <>
              <input type="hidden" name="scheduledShown" value="1" />
              <OptionCard
                name="acceptsScheduled"
                checked={scheduled}
                onChange={setScheduled}
                icon={<CalendarClock />}
                title="Receber pedido agendado"
                text="Com a loja fechada, o cliente já deixa o pedido e escolhe um horário em que você abre. Você confirma quando abrir."
              />
            </>
          )}
        </FormSection>

        <FormSection {...at("tipo")}>
          <div className="grid gap-3">
            <OptionCard
              name="offersServices"
              checked={services}
              onChange={setServices}
              icon={<Wrench />}
              title="Minha loja presta serviços"
              text={
                SERVICE_CATEGORY_SLUGS.has(category?.slug ?? "") && !services
                  ? "Sua categoria já é de serviços: não precisa ligar."
                  : "Lavajato, salão, instalação, conserto, aulas… O cliente escolhe o serviço sem quantidade e diz o melhor dia e horário."
              }
            />
            <OptionCard
              name="catalogOnRequest"
              checked={onRequest}
              onChange={setOnRequest}
              icon={<ClipboardList />}
              title="Produtos sob consulta"
              text="Para quem tem muitos itens, como mercado e farmácia. Você não precisa cadastrar o estoque: o cliente pergunta pelo WhatsApp ou manda a lista de compras. Pode destacar algumas ofertas se quiser."
            />
            {/* formulário aberto antes desta opção existir não desliga a garagem */}
            <input type="hidden" name="sellsVehiclesShown" value="1" />
            <OptionCard
              name="sellsVehicles"
              checked={garage}
              onChange={setGarage}
              icon={<Car />}
              title="Vendo carros, motos ou caminhões"
              text="Liga a garagem: você cadastra cada veículo em Veículos, com várias fotos, preço, pagamento e troca. O cliente negocia direto no WhatsApp."
            />
          </div>
        </FormSection>
        </div>

        {/* a barra só aparece quando há o que salvar ou um aviso */}
        <div
          hidden={!dirty && !pending && !message}
          data-save-bar
          className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex min-h-16 items-center gap-3 rounded-[28px] bg-card p-2 pl-5 shadow-pop motion-safe:animate-[fade-up_.35s_var(--ease-soft)_both] lg:bottom-4"
        >
          <div className="min-w-0 flex-1">
            {message && (!message.ok || !dirty) ? (
              <FormMessage state={message} />
            ) : (
              <p className="flex items-center gap-2 text-[14px] font-medium text-ink">
                <span className="size-2 shrink-0 rounded-full bg-amber" aria-hidden />
                Alterações não salvas
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={pending || !dirty}
            hidden={!pending && !dirty}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[transform,opacity] active:scale-[.98] disabled:opacity-35"
          >
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Salvando…
              </>
            ) : (
              <span>
                Salvar<span className="max-sm:hidden"> alterações</span>
              </span>
            )}
          </button>
        </div>
      </div>
    </form>
    </div>
  );
}


/** Campo de rede social: aceita link, @ ou nome e mostra na hora como vai ficar */
function SocialField({
  network,
  value,
  onChange,
  error,
  placeholder,
}: {
  network: SocialKey;
  value: string;
  onChange: (v: string) => void;
  error?: string | string[];
  placeholder: string;
}) {
  const serverError = Array.isArray(error) ? error[0] : error;
  const parsed = parseSocial(network, value);
  const href = parsed.ok ? socialUrl(network, parsed.value) : null;
  const label = parsed.ok ? socialLabel(network, parsed.value) : null;
  const typed = value.trim();
  // erro do servidor ou formato inválido (depois de algumas letras, para não brigar com quem ainda digita)
  const problem = serverError ?? (!parsed.ok && typed.length > 3 ? parsed.message : undefined);
  return (
    <Field label={SOCIAL_NAMES[network]} htmlFor={network} error={problem} hint={typed ? undefined : "Opcional."}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3">
          <SocialIcon network={network} className="size-[18px]" />
        </span>
        <Input id={network} name={network} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-10" autoComplete="off" />
      </div>
      {href && label && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex max-w-full items-center gap-1 truncate text-[13px] font-medium text-coral hover:underline">
          Abrir {label}
        </a>
      )}
    </Field>
  );
}
