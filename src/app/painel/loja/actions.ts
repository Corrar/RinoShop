"use server";

import { revalidatePath } from "@/lib/public-cache";
import { after } from "next/server";
import { gpsPinFor } from "@/lib/store-location";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { hoursSchema, imageUrl, optionalPhone, optionalText, intField, moneyField, multilineText } from "@/components/painel/schemas";
import { parsePayments, parseZones } from "@/lib/cart";
import { readStoreServiceFields } from "@/lib/service-product";
import { bookingSaveError, keepProIds, parseBooking } from "@/lib/booking";
import { renamedTeachers } from "@/lib/agenda-fixed";
import { newCalendarToken } from "@/lib/calendar-feed-server";
import { disconnectStore } from "@/lib/google-calendar-sync";
import { inBackground, syncWalletPlace, syncWalletStore } from "@/lib/google-wallet-sync";
import { SLOT_STATUSES } from "@/lib/queries/merchant";
import { siteUrl } from "@/lib/site";
import { storeSavedMessage } from "@/lib/store-live";
import { parseSocial, type SocialKey } from "@/lib/socials";
import { storePixKeyInput } from "@/lib/order-pix";
import { rateLimit } from "@/lib/rate-limit";
import { SUSPENDED_CONTACT } from "@/lib/account-phone";
import { notifyAdmins } from "@/lib/push";
import { phoneDigits } from "@/lib/utils";
import { sameAsBannedStore } from "@/lib/store-verification/checks";
import { recheckStore } from "@/lib/store-verification/recheck";
import { deliveryFieldsOnSave } from "@/lib/store-delivery";
import { zoneFeeError } from "@/lib/typed-money";
import { onlyChanged, readChanged, readTrade, type StoreField } from "@/lib/store-save";
import { cleanTrade, tradeOf } from "@/lib/trade-kits";
import { cleanPack, cleanTradeKey, PACKS, tradeFits } from "@/lib/trade-packs";
import { SERVICE_CATEGORY_SLUGS } from "@/lib/verticals";

/** @, link ou nome da rede social → valor limpo (ou o erro para o campo) */
const social = (key: SocialKey) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      const p = parseSocial(key, v);
      if (p.ok) return p.value;
      ctx.addIssue({ code: "custom", message: p.message });
      return z.NEVER;
    });

const safeJson = (v: FormDataEntryValue | null): unknown => {
  if (typeof v !== "string" || v.length > 20_000) return [];
  try {
    return JSON.parse(v);
  } catch {
    return [];
  }
};

const schema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome da loja.").max(60, "Use no máximo 60 caracteres."),
    tagline: z.string().trim().max(80, "Use no máximo 80 caracteres."),
    description: multilineText(800),
    categoryId: z.string().min(1, "Escolha uma categoria."),
    extraCategoryId: z
      .string()
      .optional()
      .transform((v) => v || null),
    logoUrl: imageUrl,
    coverUrl: imageUrl,
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
    whatsapp: optionalPhone,
    phone: optionalPhone,
    instagram: social("instagram"),
    facebook: social("facebook"),
    tiktok: social("tiktok"),
    youtube: social("youtube"),
    website: optionalText(200)
      .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
      .refine((v) => !v || z.url().safeParse(v).success, "Endereço de site inválido."),
    email: optionalText(120).refine((v) => !v || z.email().safeParse(v).success, "E-mail inválido."),
    // Pix pelo app: vazio desliga; o cliente paga direto nesta chave
    pixKey: z
      .string()
      .max(120, "Chave Pix muito longa.")
      .default("")
      .transform((v, ctx) => {
        const r = storePixKeyInput(v);
        if (r.ok) return r.key;
        ctx.addIssue({ code: "custom", message: r.error });
        return z.NEVER;
      }),
    address: z.string().trim().max(120, "Endereço muito longo."),
    neighborhood: z.string().trim().min(2, "Informe o bairro.").max(60),
    deliveryFee: moneyField({ label: "a taxa de entrega" }),
    deliveryTimeMin: intField({ min: 1, max: 600, label: "o tempo em minutos" }),
    deliveryTimeMax: intField({ min: 1, max: 600, label: "o tempo em minutos" }),
    priceLevel: z.coerce.number().int().min(1).max(4),
    tags: z.string().max(600),
    openingHours: hoursSchema,
  })
  .superRefine((v, ctx) => {
    const min = v.deliveryTimeMin ?? 0;
    const max = v.deliveryTimeMax ?? 0;
    if (min && max && max < min)
      ctx.addIssue({ code: "custom", path: ["deliveryTimeMax"], message: "O tempo máximo deve ser maior que o mínimo." });
  });


export async function updateStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const input = formToObject(fd);
  // desmarcou o Pix com uma chave errada no campo, que some da tela: fica a chave que valia, sem travar o salvar
  if (input.payments && !parsePayments(String(input.payments)).includes("PIX") && !storePixKeyInput(String(input.pixKey ?? "")).ok)
    input.pixKey = store.pixKey ?? "";
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  // o formulário vem inteiro, com os valores de quando a tela abriu: vale só o que a pessoa mudou nela (ver lib/store-save.ts)
  const changed = readChanged(fd.get("changed"));
  const touched = (...keys: StoreField[]) => !changed || keys.some((k) => changed.has(k));

  // ativa, ou a que a loja já tem: a categoria que o admin escondeu não pode travar o resto do formulário
  const categoryId = touched("categoryId") ? v.categoryId : store.categoryId;
  const category = await db.category.findFirst({ where: { id: categoryId, OR: [{ active: true }, { id: store.categoryId }] } });
  if (!category) return { ok: false, message: "Categoria inválida.", errors: { categoryId: ["Escolha uma categoria."] } };
  // o topo da categoria foi vendido (e as vagas contadas) na categoria de agora: trocar no meio tomaria a vaga de outra loja
  if (
    category.id !== store.categoryId &&
    (await db.promotion.count({
      where: { storeId: store.id, adProduct: { type: "CATEGORY_TOP" }, status: { in: SLOT_STATUSES }, endsAt: { gt: new Date() } },
    }))
  ) {
    const message = "Sua loja tem um destaque no topo da categoria. Você pode trocar de categoria quando ele acabar.";
    return { ok: false, message, errors: { categoryId: [message] } };
  }
  // segunda categoria: diferente da principal e ativa (ou a que a loja já tinha)
  const extra = touched("extraCategoryId") ? v.extraCategoryId : store.extraCategoryId;
  const extraCategoryId = extra && extra !== category.id ? extra : null;
  if (
    extraCategoryId &&
    extraCategoryId !== store.extraCategoryId &&
    !(await db.category.findFirst({ where: { id: extraCategoryId, active: true }, select: { id: true } }))
  )
    return { ok: false, message: "Categoria inválida.", errors: { extraCategoryId: ["Escolha outra categoria."] } };

  // formas de pagamento: só muda quando a tela mostrou a opção
  const paymentsRaw = fd.get("payments");
  if (paymentsRaw === "") return { ok: false, message: "Escolha uma forma de pagamento.", errors: { payments: ["Marque pelo menos uma."] } };
  const payments = typeof paymentsRaw === "string" ? parsePayments(paymentsRaw).join(",") : undefined;

  const deliveryAvailable = checked(fd, "deliveryAvailable");
  const sentZones = safeJson(fd.get("deliveryZones"));
  const zoneError = deliveryAvailable && touched("zones", "zonesOnly") ? zoneFeeError(sentZones) : null;
  if (zoneError) return { ok: false, message: zoneError, errors: { deliveryZones: [zoneError] } };
  const zones = parseZones(sentZones);
  const pickupAvailable = checked(fd, "pickupAvailable");
  const tags = v.tags
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 15)
    .join(",");

  // ramo, agenda e horário marcado (limpos no servidor; ausentes = não mexe)
  const service = readStoreServiceFields(fd);
  if (service.booking) service.booking.pros = keepProIds(service.booking.pros, parseBooking(store.booking).pros);
  // horário marcado sai do horário de funcionamento: sem ele não há horário para oferecer.
  // Confere com o que vai valer (o que mudou aqui junto com o que já estava gravado). Quem já está assim
  // (a nutricionista nasce com horário marcado) salva o resto: a loja só não oferece horário ainda
  const bookingError =
    service.booking && !bookingSaveError(parseBooking(store.booking), store.openingHours) && touched("booking", "hours", "services", "categoryId")
      ? bookingSaveError(touched("booking") ? service.booking : parseBooking(store.booking), touched("hours") ? JSON.stringify(v.openingHours) : store.openingHours)
      : null;
  if (bookingError) return { ok: false, message: bookingError, errors: { booking: [bookingError] } };

  const data = onlyChanged(
    {
      name: v.name,
      tagline: v.tagline,
      description: v.description,
      categoryId: category.id,
      extraCategoryId,
      logoUrl: v.logoUrl,
      coverUrl: v.coverUrl,
      brandColor: v.brandColor.toUpperCase(),
      whatsapp: v.whatsapp,
      phone: v.phone,
      instagram: v.instagram,
      facebook: v.facebook,
      tiktok: v.tiktok,
      youtube: v.youtube,
      website: v.website,
      email: v.email,
      pixKey: v.pixKey,
      payments,
      address: v.address,
      neighborhood: v.neighborhood,
      // entrega desligada não apaga bairros, taxa nem tempos (ver lib/store-delivery.ts)
      ...deliveryFieldsOnSave(deliveryAvailable, v, zones, checked(fd, "deliveryZonesOnly")),
      pickupAvailable,
      // só muda quando a tela mostrou a opção (loja de serviço tem a agenda dela)
      ...(fd.has("scheduledShown") ? { acceptsScheduled: checked(fd, "acceptsScheduled") } : {}),
      offersServices: checked(fd, "offersServices"),
      catalogOnRequest: checked(fd, "catalogOnRequest"),
      ...(fd.has("sellsVehiclesShown") ? { sellsVehicles: checked(fd, "sellsVehicles") } : {}),
      ...service,
      ...(fd.has("trade") ? { trade: readTrade(fd.get("trade")) } : {}),
      priceLevel: v.priceLevel,
      tags,
      openingHours: JSON.stringify(v.openingHours),
    },
    changed,
  );
  // ramo nunca gravado: entra o da categoria, que a tela já mostra marcado
  if (!store.serviceKind && service.serviceKind) data.serviceKind = service.serviceKind;
  // a categoria nova não serve para a profissão (barbeiro que virou loja de roupa): ela sai, e o nome volta a valer.
  // As quatro da pergunta só saem quando a loja muda aqui: depois disso o campo some da tela, e a profissão ficaria presa
  const kept = cleanTradeKey(data.trade === undefined ? store.trade : data.trade);
  const serves = data.offersServices ?? store.offersServices;
  const switched = category.id !== store.categoryId || store.offersServices;
  if (!serves && (switched || (kept && !cleanTrade(kept)))) {
    const second = extraCategoryId ? await db.category.findUnique({ where: { id: extraCategoryId }, select: { slug: true } }) : null;
    // em Beleza o campo Profissão continua na tela: a nutricionista que mudou para lá segue nutricionista
    const stays = cleanTrade(kept) !== null && category.slug === "beleza";
    if (kept && !stays && !tradeFits(kept, [category.slug, second?.slug])) data.trade = null;
    // o ramo de saúde sai junto: com ele, o nome antigo ("Nutri Ana") manteria o painel de pacientes na loja de comida
    const kindNow = data.serviceKind ?? store.serviceKind;
    if (switched && kindNow === "health" && !SERVICE_CATEGORY_SLUGS.has(category.slug) && second?.slug !== "saude") data.serviceKind = null;
    // e o de foto também: o campo Ramo some da tela, e o pet shop ficaria com o painel de fotógrafo
    if (switched && kindNow === "photo" && !SERVICE_CATEGORY_SLUGS.has(category.slug) && !tradeFits("fotografo", [category.slug])) data.serviceKind = null;
  }
  // escolheu a profissão: o ramo acompanha, menos quando a pessoa marcou outro ramo na mesma tela
  const picked = cleanPack(data.trade);
  if (picked && picked !== store.trade && !changed?.has("serviceKind")) data.serviceKind = PACKS[picked].kind;
  // reconhecida só pelo nome antigo: a profissão fica gravada, para o painel não mudar por causa do nome novo
  if (!(data.trade ?? store.trade)) {
    const kit = { ...store, ...data, categorySlug: category.slug };
    const known = tradeOf({ ...kit, name: store.name });
    if (known && tradeOf(kit) !== known) data.trade = known;
  }
  // a loja como vai ficar: daqui para baixo se compara com ela, não com os valores antigos que a tela mandou
  const next = { ...store, ...data };

  const newPhones = (["whatsapp", "phone"] as const).filter((k) => phoneDigits(store[k]) !== phoneDigits(next[k]));
  if (store.status === "SUSPENDED") {
    const stuck = [...newPhones, ...((store.email ?? "") !== (next.email ?? "") ? (["email"] as const) : [])];
    if (stuck.length) return { ok: false, message: SUSPENDED_CONTACT, errors: Object.fromEntries(stuck.map((k) => [k, [SUSPENDED_CONTACT]])) };
  }

  const moved = store.address !== next.address || store.neighborhood !== next.neighborhood;
  // "Usar a localização atual" na loja: o GPS vira o pino (mais certo que achar o endereço no mapa).
  // Só vale perto da cidade da loja; fora disso o formulário é ignorado e o endereço é procurado como sempre.
  // O ponto continua no formulário depois de salvo: só conta quando o endereço mudou nesta tela
  const pin = touched("address", "neighborhood", "gps") ? gpsPinFor(fd.get("gpsLat"), fd.get("gpsLng"), store.city, store.state) : null;
  await db.$transaction(async (tx) => {
    await tx.store.update({
      // o id vem da sessão (requireMerchant), nunca do formulário
      where: { id: store.id },
      data: {
        ...data,
        // endereço mudou: o pino do mapa é procurado de novo
        ...(pin
          ? { latitude: pin.lat, longitude: pin.lng, geocodedAt: new Date() }
          : moved
            ? { latitude: null, longitude: null, geocodedAt: null }
            : {}),
        // o selo de verificada confere o nome com o CNPJ: trocou o nome, o selo sai até o admin conferir de novo
        ...(store.verified && next.name !== store.name ? { verified: false } : {}),
      },
    });
    if (!data.booking) return;
    // o professor mudou de nome: as turmas dele vão junto, senão deixam de ocupar o horário
    const classes = await tx.courseClass.findMany({ where: { storeId: store.id, teacher: { not: "" } }, select: { id: true, teacher: true } });
    for (const { id, teacher } of renamedTeachers(classes, parseBooking(store.booking).pros, data.booking.pros)) await tx.courseClass.update({ where: { id }, data: { teacher } });
  });

  // mexeu no que a verificação confere: confere de novo
  await recheckStore(store, next);

  // loja no ar passou a usar o contato de uma loja barrada: ela segue no ar e o admin é avisado
  if (store.status === "ACTIVE" && newPhones.length && (await sameAsBannedStore({ document: null, whatsapp: newPhones.includes("whatsapp") ? next.whatsapp : null, phones: newPhones.map((k) => next[k]) })))
    after(() =>
      notifyAdmins({
        title: `Loja no ar para revisar · ${next.name}`,
        body: "Ela trocou o contato por um que era de loja suspensa ou recusada. Continua no ar: confira se está tudo certo.",
        url: `/admin/lojas/${store.id}`,
        tag: `vitraa-loja-${store.id}`,
      }),
    );

  // nome, logo, capa ou cor mudaram: os cartões na Carteira do Google mudam junto
  const lookChanged = (["name", "logoUrl", "coverUrl"] as const).some((k) => (store[k] ?? null) !== (next[k] ?? null));
  const storeId = store.id;
  // endereço ou ponto mudou: acha o ponto no mapa e leva para a Carteira (aviso perto da loja)
  if (moved || pin) inBackground(() => syncWalletPlace(storeId));
  else if (lookChanged || next.brandColor.toUpperCase() !== store.brandColor.toUpperCase()) inBackground(() => syncWalletStore(storeId));
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  revalidatePath("/");
  return { ok: true, message: storeSavedMessage(store.status) };
}

/** Endereço da agenda (.ics) para um token; fica só no painel do dono da loja */
const calendarUrl = (token: string) => `${siteUrl()}/calendario/${token}/agenda.ics`;

/**
 * Link secreto da agenda da loja (para assinar no Google Agenda):
 * "create" cria se ainda não houver, "rotate" troca (o antigo para de funcionar) e
 * "disable" desliga. A loja vem sempre da sessão.
 */
export async function setCalendarLink(action: "create" | "rotate" | "disable"): Promise<{ ok: boolean; url: string | null; message: string }> {
  const { store } = await requireMerchant();
  // desativar nunca é barrado pelo limite: se o link vazou, tem que dar para desligar na hora
  if (action === "disable") {
    await db.store.update({ where: { id: store.id }, data: { calendarToken: null } });
    revalidatePath("/painel/loja");
    return { ok: true, url: null, message: "Link desativado. A agenda assinada para de atualizar." };
  }
  if (!(await rateLimit(`calendar-link:${store.id}`, 10, 60 * 60)).ok)
    return { ok: false, url: store.calendarToken ? calendarUrl(store.calendarToken) : null, message: "Muitas trocas de link em pouco tempo. Tente daqui a uma hora." };
  if (action === "create" && store.calendarToken) return { ok: true, url: calendarUrl(store.calendarToken), message: "" };
  if (action !== "create" && action !== "rotate") return { ok: false, url: null, message: "Ação inválida." };
  const token = newCalendarToken();
  await db.store.update({ where: { id: store.id }, data: { calendarToken: token } });
  // a página guardada em cache não pode continuar mostrando o link antigo como ativo
  revalidatePath("/painel/loja");
  return {
    ok: true,
    url: calendarUrl(token),
    message: action === "rotate" ? "Link novo criado. O antigo parou de funcionar: troque na sua agenda." : "Link criado. Agora é só colar na sua agenda.",
  };
}

/** Desconecta o Google Agenda da loja (tira o acesso do Vitraa na conta Google) */
export async function disconnectGoogleCalendar(): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireMerchant();
  await disconnectStore(store.id);
  revalidatePath("/painel/loja");
  return {
    ok: true,
    message: "Google Agenda desconectado. A agenda Vitraa continua na sua conta, sem novas atualizações. Para conferir os acessos, abra as permissões da sua conta Google.",
  };
}
