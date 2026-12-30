import { menuPhotos } from "@/lib/store-menu";
import { storeZone } from "@/lib/store-zone";
import { parseCourse } from "@/lib/course";
import { storeCourses } from "@/lib/courses-server";
import { bagless, courseMonthly } from "@/components/site/store/course-text";
import { parseBooking, serviceMinutes, timeBookingOn } from "@/lib/booking";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { FlaskConical, MessageCircle } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { couponPast } from "@/lib/coupon-past";
import { referralOffer } from "@/lib/referral";
import { ReferralCard } from "@/components/site/referral/referral-card";
import { reviewFormTarget } from "@/lib/ratings";
import { openReviewTarget } from "@/lib/visit-review";
import { servicePack } from "@/lib/trade-fill";
import { countForSale, menuFirst } from "@/lib/store-review/on-request";
import { isStaffOf } from "@/lib/store-team";
import { date, money } from "@/lib/format";
import { closedByHours, neverOpens, openState, parseHours, zonedClock } from "@/lib/hours";
import { db } from "@/lib/db";
import { cityCenterOf } from "@/lib/geo";
import { readOrderItems } from "@/lib/orders";
import { CONSULT, monthlyKit, parseMonthly } from "@/lib/monthly";
import { listPrice } from "@/lib/list-price";
import { cleanPriceType, priceText, requiredExtra, shownPrice } from "@/lib/price-type";
import { priceOptions } from "@/lib/addons";
import { pricedOptions } from "@/lib/build";
import { acceptsQuotes } from "@/lib/quote";
import { takesAppOrders } from "@/lib/app-orders";
import { hoodKey, parsePayments, parseZones } from "@/lib/cart";
import { cutText } from "@/lib/cut-text";
import { arrangePieces } from "@/lib/fashion-view";
import { oneLine } from "@/lib/multiline";
import { saleView } from "@/lib/combo";
import { onSaleAt } from "@/lib/sale-hours";
import { storeCityNeighborhoods } from "@/lib/neighborhoods";
import { dealLive, nextDealDay, parseDeal } from "@/lib/deal";
import { dealOffered } from "@/lib/queries/deals";
import { activeCouponWhere, getFavoriteIds, getSimilarStores, getStorePage, parseSource, recordStoreView } from "@/lib/queries/public";
import { getProductOrderCounts, getRatingDistribution, getStoreInstagramSection, getStoreMenu, getStorePortfolio } from "@/lib/queries/store-page";
import { isHealthStore, portfolioSectionTitle, visiblePortfolio } from "@/lib/portfolio";
import { StorePortfolio } from "@/components/site/store/portfolio";
import { StoreVehicles } from "@/components/site/store/vehicles";
import { getStoreVehicles } from "@/lib/queries/vehicles";
import { vehiclePriceText, visibleVehicles } from "@/lib/vehicles";
import { StoreInstagram } from "@/components/site/store/instagram";
import { cn, mapsLink, onlyDigits, splitTags, whatsappLink } from "@/lib/utils";
import { categoryEmoji, COURSE_EMOJI, productEmoji } from "@/lib/visuals";
import { FOOD_CATEGORIES, storeKindOf } from "@/lib/verticals";
import { Rail, SectionHeader } from "@/components/site/bits";
import { StoreActions } from "@/components/site/store-actions";
import { StoreCard } from "@/components/site/store-card";
import { CartPanel } from "@/components/site/cart/cart-panel";
import { CouponStrip } from "@/components/site/store/coupon-strip";
import { DealCards } from "@/components/site/store/deal-card";
import { EmptyStore } from "@/components/site/store/empty-store";
import { QuoteButton } from "@/components/site/quote/quote-button";
import { StoreMenu } from "@/components/site/store/menu";
import { OnRequestPanel } from "@/components/site/store/on-request";
import { unitSteps } from "@/components/site/store/unit-path";
import { StoreReviews } from "@/components/site/store/reviews";
import { ReportButton } from "@/components/site/report-button";
import { StoreHeader } from "@/components/site/store/store-header";
import { CoverBar } from "@/components/site/store/cover-bar";
import { servedBarColor, storeBarColor } from "@/lib/cover-color";
import { COVER_BAR_MEDIA, THEME_BAR } from "@/lib/theme";
import { StoreShell } from "@/components/site/store/store-shell";
import type { ReorderInput } from "@/components/site/cart/cart-context";
import type { MenuProduct, StoreBasics, StoreContacts, StoreCoupon, StoreInfoData } from "@/components/site/store/types";
import { ipFromHeaders } from "@/lib/rate-limit";
import { acceptingNow, resumeText } from "@/lib/order-pause";
import { jsonLdText, storeJsonLd } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import { socialLabel, socialUrl, storeSocialLinks } from "@/lib/socials";
import { loyaltyRules, rewardLabel } from "@/lib/loyalty";
import { resolveLook } from "@/lib/loyalty-look";
import { localDayKey } from "@/lib/dates";
import { getLoyaltyCard, getRewardProduct, reviewStampOffer } from "@/lib/loyalty-server";
import { StoreLoyaltyCard } from "@/components/site/loyalty/stamp-card";
import { GoogleWalletButton } from "@/components/site/loyalty/google-wallet-button";
import { NearbyHint } from "@/components/site/loyalty/nearby-hint";
import { walletOpenTo } from "@/lib/google-wallet";


import { cleanDuration, parseQuestions } from "@/lib/service-questions";
export async function generateMetadata(props: PageProps<"/loja/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const store = await getStorePage(slug);
  // sem loja: 404 aqui, antes do streaming, para robôs e checagens receberem o status certo
  if (!store) notFound();
  const description = (store.tagline ? `${store.tagline}. ` : "") + (oneLine(store.description) || `${store.category.name} em ${store.city}.`);
  // loja de teste: abre pelo link, mas o Google não indexa
  const robots = store.isTest ? { robots: { index: false, follow: false } } : {};

  // link de um produto (?produto=<id>): prévia com a foto, o nome e o preço dele
  const sp = await props.searchParams;
  const pid = typeof sp.produto === "string" ? sp.produto : null;
  const product = pid ? store.products.find((p) => p.id === pid) : undefined;
  if (product) {
    const course = parseCourse(product.course);
    const price = course ? courseMonthly(product.price) : priceText(listPrice({ ...product, promoPrice: product.requiresPrescription ? null : product.promoPrice }));
    const title = `${product.name} · ${price} — ${store.name}`;
    const text = cutText(oneLine(product.description) || `${product.name} · ${store.name}, em ${store.city}.`, 160);
    // a versão muda com o preço, a foto e o estoque: a imagem guardada na rede não fica velha
    const image = { url: `/og/produto/${product.id}?v=${product.updatedAt.getTime()}`, width: 1200, height: 630, alt: `${product.name} — ${store.name}` };
    return {
      title,
      description: text,
      alternates: { canonical: `/loja/${store.slug}` },
      ...robots,
      openGraph: { title, description: text, images: [image] },
      twitter: { title, description: text, images: [image] },
    };
  }

  // link de um veículo (?veiculo=<id>): prévia com a foto, o ano e o preço dele
  const vid = typeof sp.veiculo === "string" && store.sellsVehicles ? sp.veiculo : null;
  const vrow = vid ? (await getStoreVehicles(store.id)).find((v) => v.id === vid) : undefined;
  const [vehicle] = vrow ? visibleVehicles([vrow], store, new Date()) : [];
  if (vrow && vehicle) {
    const name = [vehicle.title, vehicle.year].filter(Boolean).join(" ");
    const title = `${name} · ${vehicle.status === "SOLD" ? "Vendido" : vehiclePriceText(vehicle.price)} — ${store.name}`;
    const text = cutText(vehicle.description || `${name} · ${store.name}, em ${store.city}.`, 160);
    // a versão muda com o preço e a situação: a imagem guardada na rede não fica velha
    const image = { url: `/og/veiculo/${vehicle.id}?v=${vrow.updatedAt.getTime()}`, width: 1200, height: 630, alt: `${name} — ${store.name}` };
    return {
      title,
      description: text,
      alternates: { canonical: `/loja/${store.slug}` },
      ...robots,
      openGraph: { title, description: text, images: [image] },
      twitter: { title, description: text, images: [image] },
    };
  }

  return {
    title: `${store.name} — ${store.category.name} em ${store.city}`,
    description: cutText(description, 160),
    alternates: { canonical: `/loja/${store.slug}` },
    ...robots,
    openGraph: {
      title: store.name,
      description: cutText(description, 160),
    },
  };
}

/** topo contínuo: a barra do relógio já nasce da cor da capa (só no celular, onde a capa encosta nela) */
export async function generateViewport(props: PageProps<"/loja/[slug]">): Promise<Viewport> {
  const color = await servedBarColor((await props.params).slug);
  return color ? { themeColor: [{ media: COVER_BAR_MEDIA, color }, { color: THEME_BAR.light }] } : {};
}

/** "18999998888" → "(18) 99999-8888" */
function phoneText(raw: string | null) {
  const d = onlyDigits(raw).replace(/^55(?=\d{10,11}$)/, "");
  return d ? d.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : null;
}


/** Junta os bairros da cidade com os das zonas da loja, sem repetir (ordem alfabética) */
function withZoneNeighborhoods(city: string[], zones: { neighborhood: string }[]) {
  if (!city.length) return city; // cidade sem lista: o bairro é digitado livre
  const seen = new Map(city.map((n) => [hoodKey(n), n]));
  for (const z of zones) if (!seen.has(hoodKey(z.neighborhood))) seen.set(hoodKey(z.neighborhood), z.neighborhood);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export default async function StorePage(props: PageProps<"/loja/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const store = await getStorePage(slug);
  if (!store) notFound();

  const source = parseSource(Array.isArray(sp.from) ? sp.from[0] : sp.from);
  const [user, h, similar, menu, dist, orderCounts, portfolioRows, extraCategory, instagram, vehicleRows, courses] = await Promise.all([
    getCurrentUser(),
    headers(),
    getSimilarStores(store),
    getStoreMenu(store.id),
    getRatingDistribution(store.id),
    getProductOrderCounts(store.id),
    getStorePortfolio(store.id),
    store.extraCategoryId ? db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null,
    getStoreInstagramSection(store.id),
    store.sellsVehicles ? getStoreVehicles(store.id) : [],
    storeCourses(store.id),
  ]);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const isServiceStore = kind === "service";
  const vehicles = visibleVehicles(vehicleRows, store, new Date());
  // garagem sem produtos: nada de sacola, entrega ou "catálogo em breve"; é tudo por conversa
  const garage = store.sellsVehicles && menu.length === 0;
  // combo: opções, estoque e horário vêm dos produtos dele (plano com limite: item cortado do cardápio também sai do combo)
  const menuById = new Map(menu.map((p) => [p.id, p]));
  const views = new Map(menu.map((p) => [p.id, saleView(p, menuById, kind)]));
  // trabalhos realizados: saúde não mostra antes e depois; o botão só liga a serviço disponível
  const isHealth = isHealthStore({ serviceKind: store.serviceKind, categorySlug: store.category.slug, extraCategorySlug: extraCategory?.slug ?? null });
  const portfolio = visiblePortfolio(portfolioRows, {
    health: isHealth,
    products: new Map(menu.filter((p) => p.available).map((p) => [p.id, { id: p.id, name: p.name }])),
  });
  const portfolioSection = portfolio.length > 0 ? <StorePortfolio items={portfolio} title={portfolioSectionTitle(isServiceStore, store.serviceKind)} service={isServiceStore} storeId={store.id} slug={store.slug} /> : null;
  const nota = typeof sp.nota === "string" && /^[1-5]$/.test(sp.nota) ? Number(sp.nota) : 0;
  const pedidoId = typeof sp.pedido === "string" && sp.pedido.length <= 40 ? sp.pedido : null;
  // veio das estrelas de um pedido: o formulário abre para ele
  const rateOrderId = typeof sp.avaliar === "string" && sp.avaliar.length <= 40 ? sp.avaliar : null;
  // "Mudar" na própria avaliação
  const editReviewId = typeof sp.mudar === "string" && sp.mudar.length <= 40 ? sp.mudar : null;
  const loyaltyOn = loyaltyRules(store);
  // cupons pessoais (indicação) vêm primeiro; só a própria pessoa recebe
  const mine = user ? await db.coupon.findMany({ where: { AND: [activeCouponWhere(new Date(), user.id), { storeId: store.id, userId: user.id }] }, orderBy: { endsAt: "asc" } }) : [];
  const allCoupons = [...mine, ...store.coupons];
  const [favorites, ownOld, pastOrder, loyaltyCard, reviewTarget, { returning, usedCoupons }, prize, invite] = await Promise.all([
    getFavoriteIds(user?.id),
    // a avaliação da própria pessoa pode ser antiga (fora das 30 mais recentes): busca à parte
    user && !store.reviews.some((r) => r.userId === user.id)
      ? db.review.findFirst({
          where: { storeId: store.id, userId: user.id, hiddenAt: null },
          include: { user: { select: { id: true, name: true } } },
        })
      : null,
    // "Pedir de novo": só pedidos da própria pessoa, desta loja
    user && pedidoId
      ? db.order.findFirst({ where: { id: pedidoId, userId: user.id, storeId: store.id }, select: { id: true, items: true } })
      : null,
    getLoyaltyCard(store.id, user?.id),
    // só quem comprou avalia; em loja de serviço, qualquer conta avalia uma vez
    user && user.id !== store.ownerId
      ? reviewFormTarget(user.id, store.id, rateOrderId, editReviewId).then(async (t) => t ?? (await openReviewTarget(user.id, store)))
      : null,
    // já comprou aqui e cupons de uso único que já usou: a sacola avisa antes do envio (que também recusa)
    couponPast(user, store.id, allCoupons),
    loyaltyOn.rewardType === "PRODUCT" ? getRewardProduct(store.id, loyaltyOn.rewardProductId) : null,
    store.referralEnabled ? referralOffer(store.id, user?.id) : null,
  ]);
  const reviewStamp = Boolean(user && reviewTarget?.kind === "new" && (await reviewStampOffer(reviewTarget.orderId, user.id)));
  // programa ligado, ou pausado mas o cliente ainda tem prêmio guardado (prêmio ganho vale)
  const isOwner = Boolean(user && user.id === store.ownerId);
  // equipe não junta selo na loja em que trabalha: a tela não promete (o prêmio já ganho segue valendo)
  const isStaff = Boolean(user && !isOwner && loyaltyOn.enabled && (await isStaffOf(user.id, store.id)));
  const tz = storeZone(store.state);
  // prêmio de produto sem escolha obrigatória: "Adicionar e usar" põe 1 direto na sacola
  const quickAddable = (id: string) => {
    const p = menu.find((m) => m.id === id);
    if (!p || courses[id]) return false;
    const { options, asks, measure } = views.get(id)!;
    // o que se monta por unidade passa pela ficha, mesmo com tudo opcional
    return !measure && !unitSteps(options).length && !options.some((g) => g.min > 0 && !g.fixed) && !parseQuestions(p.questions).some((q) => q.required) && !asks.length;
  };
  // sem pedido pelo app ninguém junta selo (o prêmio já ganho segue valendo). Curso não vira pedido
  const canOrder = takesAppOrders(menu.filter((p) => !courses[p.id]));
  const loyalty =
    (loyaltyOn.enabled && canOrder) || (loyaltyCard?.rewards ?? 0) > 0
      ? {
          rules: loyaltyOn,
          card:
            loyaltyCard && !isOwner
              ? {
                  stamps: loyaltyCard.stamps,
                  rewards: loyaltyCard.rewards,
                  stampedToday: Boolean(loyaltyCard.lastStampAt && localDayKey(loyaltyCard.lastStampAt, tz) === localDayKey(new Date(), tz)),
                }
              : null,
          loggedIn: Boolean(user),
          isOwner,
          isStaff,
          rewardProduct: prize ? { ...prize, imageUrl: prize.imageUrl ?? null, quickAdd: quickAddable(prize.id) } : null,
          label: rewardLabel(loyaltyOn, prize, money),
          look: resolveLook(store),
          logoUrl: store.logoUrl,
        }
      : null;
  const reorder: ReorderInput | null = pastOrder
    ? {
        orderId: pastOrder.id,
        lines: readOrderItems(pastOrder.items).map((i) => ({
          productId: i.productId,
          qty: i.qty,
          note: i.note,
          options: i.options.map((o) => o.id).filter(Boolean),
          // por medida: volta o que o cliente pediu, não o peso que deu
          ...(i.measure ? { amount: i.measure.asked, unit: i.measure.unit } : {}),
          // quantos havia para montar naquele pedido
          steps: i.units?.length ?? new Set(i.options.flatMap((o) => o.unit ?? [])).size,
        })),
      }
    : null;
  const reviews = ownOld ? [...store.reviews, ownOld] : store.reviews;

  // VIEW registrado no servidor, uma vez por visita
  const viewer = {
    ip: ipFromHeaders(h),
    ua: h.get("user-agent") ?? "",
    prefetch: Boolean(h.get("next-router-prefetch")) || h.get("purpose") === "prefetch",
    visitor: user?.id ?? null,
  };
  after(() => recordStoreView(store.id, source, viewer));

  // a mesma cor do head; se lá a conta da foto não deu tempo, aqui ela já costuma estar pronta
  const servedBar = await servedBarColor(slug);
  const coverBar = servedBar && (await storeBarColor(store, 0));

  const now = new Date();
  const state = openState(store.openingHours, undefined, tz);
  const todayIdx = zonedClock(new Date(), tz).day;
  const waPhone = onlyDigits(store.whatsapp) ? store.whatsapp : null;

  // "Pedir orçamento": a mesma regra que createQuote confere no envio
  // só cursos: a pessoa pede matrícula, e a página não fala de pedido, entrega nem orçamento
  const school = !garage && !store.catalogOnRequest && menu.length > 0 && menu.every((p) => courses[p.id]);
  const quoteRequest =
    !school &&
    acceptingNow(store) &&
    acceptsQuotes({
      kind,
      trade: store.trade,
      name: store.name,
      categoryOther: store.categoryOther,
      categorySlug: store.category.slug,
      extraCategorySlug: extraCategory?.slug ?? null,
      serviceKind: store.serviceKind,
      catalogOnRequest: store.catalogOnRequest,
      sellsVehicles: store.sellsVehicles,
      // as duas listas: o cardápio corta no limite do plano, e a da loja tira o combo sem estoque
      priceTypes: [...menu.filter((p) => p.available), ...store.products].map((p) => p.priceType),
      hasProducts: menu.length > 0,
    });

  const booking = parseBooking(store.booking);
  const timeBooking = kind === "service" && timeBookingOn(booking, store.openingHours);

  const basics: StoreBasics = {
    id: store.id,
    slug: store.slug,
    name: store.name,
    logoUrl: store.logoUrl,
    verified: store.verified,
    ratingAvg: store.ratingCount > 0 ? store.ratingAvg : null,
    ratingCount: store.ratingCount,
    brandColor: store.brandColor,
    source,
    whatsapp: waPhone,
    acceptingOrders: acceptingNow(store),
    pausedLabel: resumeText(store, undefined, tz),
    pausedUntil: store.pausedUntil?.getTime() ?? null,
    address: store.address || null,
    neighborhood: store.neighborhood,
    city: store.city,
    state: store.state,
    open: state.open,
    openLabel: state.label,
    openingHours: store.openingHours,
    renderedAt: now.getTime(),
    tz,
    acceptsScheduled: store.acceptsScheduled && !neverOpens(store.openingHours),
    deliveryAvailable: store.deliveryAvailable,
    pickupAvailable: store.pickupAvailable,
    deliveryFee: store.deliveryFee,
    deliveryZones: parseZones(store.deliveryZones),
    deliveryZonesOnly: store.deliveryZonesOnly,
    // lista da cidade + os bairros que a loja precificou (o painel oferece bairros do CEP
    // que podem não estar na lista: sem isso a taxa existe e o cliente não consegue escolher)
    cityNeighborhoods: store.deliveryAvailable ? withZoneNeighborhoods(await storeCityNeighborhoods(store.city, store.state), parseZones(store.deliveryZones)) : [],
    deliveryTimeMin: store.deliveryTimeMin,
    deliveryTimeMax: store.deliveryTimeMax,
    kind: storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }),
    sweets: store.category.slug === "acai-e-doces",
    garage,
    school,
    quoteRequest,
    serviceKind: store.serviceKind,
    timeBooking,
    autoBooking: timeBooking && booking.auto === true,
    changeHours: timeBooking ? (booking.changeHours ?? null) : null,
    payments: parsePayments(store.payments),
    pixEnabled: Boolean(store.pixKey),
    loggedIn: Boolean(user),
    returning,
    usedCoupons,
    loyalty,
  };

  const contacts: StoreContacts = {
    whatsapp: whatsappLink(store.whatsapp, `Olá, ${store.name}! Encontrei vocês no Vitraa e gostaria de mais informações.`),
    phone: store.phone ? `tel:+55${onlyDigits(store.phone).replace(/^55/, "")}` : null,
    phoneLabel: phoneText(store.phone),
    whatsappLabel: phoneText(store.whatsapp),
    websiteLabel: store.website ? store.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") : null,
    maps: store.address ? mapsLink(store.address, store.city, store.state) : null,
    socials: storeSocialLinks(store),
    website: store.website,
  };

  const info: StoreInfoData = {
    address: store.address ? `${store.address} — ${store.neighborhood}, ${store.city}/${store.state}` : null,
    description: store.description,
    todayIdx,
    hours: parseHours(store.openingHours),
    since: date(store.createdAt, { month: "long", year: "numeric" }),
    priceLevel: store.priceLevel,
    contacts,
    geo:
      store.latitude != null && store.longitude != null
        ? { lat: store.latitude, lng: store.longitude }
        : store.address
          ? { ...cityCenterOf(store.city, store.state), approx: true }
          : null,
    street: store.address || null,
    neighborhood: store.neighborhood,
  };

  // "Mais pedidos": os 5 itens disponíveis mais pedidos (pelo menos 2 pedidos cada).
  // Remédio de receita fica fora de vitrine, promoção e destaque (Anvisa).
  const topIds = menu
    .filter((p) => p.available && !p.requiresPrescription && (orderCounts.get(p.id) ?? 0) >= 2)
    .sort((a, b) => (orderCounts.get(b.id) ?? 0) - (orderCounts.get(a.id) ?? 0))
    .slice(0, 5)
    .map((p) => p.id);
  // "consulta", "sessão": a palavra de quem atende por mês
  const word = monthlyKit(servicePack({ ...store, categorySlug: store.category.slug })?.id)?.word ?? CONSULT;
  const listed: MenuProduct[] = menu.map((p) => {
    const sale = views.get(p.id)!;
    const month = parseMonthly(p.monthly);
    // o valor está no obrigatório em que acabou tudo: fora de venda, mas não "Grátis"
    const paid = sale.short.length && !p.price && !sale.measure && !sale.options.some((g) => g.role) ? shownPrice({ ...p, options: pricedOptions(p, priceOptions(p.options)) }) : p;
    // vem mais de um: a tela soma de novo o que ainda dá para escolher (shownPrice)
    const paidPrice = paid !== p && sale.build ? paid.price - requiredExtra(sale.options) : paid.price;
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      price: paidPrice,
      promoPrice: p.requiresPrescription ? null : p.promoPrice,
      priceType: cleanPriceType(paid.priceType),
      measure: sale.measure,
      serves: sale.measure ? null : p.serves,
      imageUrl: p.imageUrl,
      ...menuPhotos(kind, p),
      section: p.section,
      available: sale.available,
      stock: sale.stock,
      ...(p.variants.length ? { variants: p.variants } : {}),
      ...(kind === "fashion" ? { createdAt: p.createdAt.getTime() } : {}),
      leadTimeDays: p.leadTimeDays,
      featured: p.featured && !p.requiresPrescription,
      topRank: topIds.includes(p.id) ? topIds.indexOf(p.id) + 1 : null,
      // roupa sem foto e sem desenho próprio (brinco, cinto): a sacola de compras, não um vestido
      emoji: courses[p.id] ? COURSE_EMOJI : productEmoji(p, kind === "fashion" ? null : store.category, store.serviceKind),
      options: sale.options,
      ...(sale.gone.length ? { gone: sale.gone } : {}),
      combo: sale.parts.map(({ name, qty }) => ({ name, qty })),
      apart: sale.apart,
      windows: sale.windows,
      offHours: !onSaleAt(sale.windows, now, tz),
      // no curso, a duração da aula vai em `course`
      durationMin: courses[p.id] ? null : isServiceStore ? serviceMinutes(p) : cleanDuration(p.durationMin),
      questions: parseQuestions(p.questions),
      asks: sale.asks,
      requiresPrescription: p.requiresPrescription,
      ...(courses[p.id] ? { course: courses[p.id] } : month ? { monthly: { ...month, word } } : {}),
    };
  });

  // roupa: a mais nova primeiro em cada seção, e as vendidas no fim
  const products = kind === "fashion" ? arrangePieces(listed) : listed;

  const coupons: StoreCoupon[] = allCoupons.map((c) => ({
    id: c.id,
    mine: c.userId !== null,
    code: c.code,
    title: c.title,
    description: c.description,
    discountType: c.discountType,
    discountValue: c.discountValue,
    minOrder: c.minOrder,
    oncePerCustomer: c.oncePerCustomer,
    firstOrderOnly: c.firstOrderOnly,
    endsAt: c.endsAt ? c.endsAt.toISOString() : null,
  }));

  // encerrada não vai para o aparelho; a de outro dia vai, para começar sozinha com a página aberta
  const deals = store.deals.map(parseDeal).filter((d) => dealOffered(d, store) && (nextDealDay(d, now, tz) !== null || dealLive(d, now, tz, store.openingHours)));

  const coverEmoji = school ? COURSE_EMOJI : categoryEmoji(store.category);
  const extraEmojis = [...new Set(products.map((p) => p.emoji))].filter((e) => e !== coverEmoji).slice(0, 2);

  const menuTitle = school ? "Cursos" : FOOD_CATEGORIES.has(store.category.slug) ? "Cardápio" : "Catálogo";
  const loginHref = `/entrar?next=${encodeURIComponent(`/loja/${store.slug}`)}`;

  // sem nada para pôr na sacola: nem o aviso nem o painel lateral falam dela
  const noBag = !garage && bagless(products);

  const contactCard = (
    <div className="sticky top-[calc(var(--rs-header,72px)+16px)] rounded-[18px] bg-card shadow-float p-5">
      <span className="grid size-11 place-items-center rounded-full bg-coral-soft text-coral">
        <MessageCircle className="size-5" />
      </span>
      <h2 className="mt-3 text-[17px] font-semibold text-ink">{garage ? "Fale com a loja" : "Pedidos direto com a loja"}</h2>
      <p className="mt-1 text-[14px] text-fg-2">
        {garage ? "Tire dúvidas, marque uma visita ou diga qual veículo você procura:" : "Esta loja ainda não recebe pedidos pela sacola. Fale com ela por aqui:"}
      </p>
      <StoreActions
        storeId={store.id}
        source={source}
        whatsapp={garage ? contacts.whatsapp : null}
        phone={contacts.phone}
        maps={contacts.maps}
        socials={contacts.socials}
        website={contacts.website}
        layout="grid"
        className="mt-4 !grid-cols-1"
      />
    </div>
  );

  return (
    <StoreShell
      store={basics}
      products={products}
      coupons={coupons}
      deals={deals}
      info={info}
      tags={splitTags(store.tags)}
      reorder={reorder}
    >
      {/* dados estruturados (Google: horário, nota, cardápio com preços) */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(storeJsonLd(store, siteUrl())) }} />
      {/* textos de cliente e lojista: palavra sem espaço (link, "kkkk…") quebra em vez de sair da tela */}
      <div className="mx-auto max-w-[1200px] break-words px-4 pb-8 sm:px-6">
        {store.isTest && (
          <p role="note" className="mb-3 mt-3 flex items-center gap-2 rounded-2xl bg-amber-soft px-4 py-3 text-[13.5px] leading-snug text-amber-deep">
            <FlaskConical className="size-4 shrink-0" aria-hidden />
            <span>
              <b className="font-semibold">Loja de teste.</b> Só abre por este link e não aparece para os clientes do Vitraa.
            </span>
          </p>
        )}
        {servedBar && coverBar && <CoverBar color={coverBar} served={servedBar} />}
        <StoreHeader
          store={store}
          emoji={coverEmoji}
          extraEmojis={extraEmojis}
          favorite={favorites.has(store.id)}
          source={source}
          contacts={contacts}
          quoteRequest={quoteRequest}
        />

        <div className={cn(!noBag && "xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10")}>
          <div className="min-w-0">
            {!waPhone && !garage && !noBag && (
              <p className="mt-5 rounded-[14px] bg-sunken p-4 text-[14px] text-fg-2 xl:hidden">
                Esta loja ainda não tem WhatsApp no Vitraa. Faça o pedido pela sacola e acompanhe por aqui, ou use os contatos acima.
              </p>
            )}

            {!garage && <DealCards className="mt-5" />}

            {loyalty && (
              <StoreLoyaltyCard
                {...loyalty}
                storeName={store.name}
                coverUrl={store.coverUrl}
                loginHref={loginHref}
                walletSlot={
                  // Carteira do Google: só para cliente logado, com o programa ligado
                  user && walletOpenTo(user.role) && !isOwner && !isStaff && loyaltyOn.enabled ? (
                    <>
                      <GoogleWalletButton storeId={store.id} asked={Boolean(loyaltyCard?.walletGoogleAt)} saved={Boolean(loyaltyCard?.walletSavedAt)} className="mt-4" />
                      {store.latitude != null && store.address.trim() && <NearbyHint className="mt-3" />}
                    </>
                  ) : null
                }
                className="mt-5"
              />
            )}

            {!school && sp.ganhou === "1" && !returning && mine.some((c) => c.firstOrderOnly) && (
              <p role="status" className="mt-5 rounded-[14px] bg-mint-soft px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-mint">
                Seu desconto está guardado aqui embaixo. Toque no cupom, aplique e monte seu pedido.
              </p>
            )}
            {!school && <CouponStrip />}
            {!school && invite && <ReferralCard offer={invite} className="mt-5" />}

            {store.sellsVehicles && <StoreVehicles vehicles={vehicles} siteUrl={siteUrl()} />}

            {/* serviço: o resultado vem antes da lista de preços */}
            {isServiceStore && portfolioSection}

            {menuFirst({ catalogOnRequest: store.catalogOnRequest, categories: [store.category.slug, extraCategory?.slug] }, countForSale(menu)) ? (
              <>
                {/* sob consulta com o cardápio pronto: ele vem primeiro, e perguntar fica para quem não achou */}
                <StoreMenu title={menuTitle} />
                <OnRequestPanel compact maps={contacts.maps} phone={contacts.phone} hasOffers />
              </>
            ) : store.catalogOnRequest ? (
              <>
                <OnRequestPanel maps={contacts.maps} phone={contacts.phone} hasOffers={products.length > 0} />
                {/* o lojista pode destacar algumas ofertas mesmo sem cadastrar o estoque */}
                {products.length > 0 && <StoreMenu title="Ofertas" />}
              </>
            ) : garage ? null : products.length === 0 ? (
              <EmptyStore
                storeId={store.id}
                source={source}
                storeName={store.name}
                kind={kind}
                health={isHealth}
                closed={closedByHours(basics)}
                whatsapp={contacts.whatsapp}
                phone={contacts.phone}
                quote={quoteRequest ? <QuoteButton className="h-14 px-4 text-[16px]" /> : null}
              />
            ) : (
              <StoreMenu title={menuTitle} />
            )}

            {!isServiceStore && portfolioSection}

            <StoreInstagram
              posts={instagram.posts}
              username={instagram.username ?? socialLabel("instagram", store.instagram)?.replace(/^@/, "") ?? null}
              profileUrl={instagram.username ? `https://instagram.com/${encodeURIComponent(instagram.username)}` : socialUrl("instagram", store.instagram)}
            />

            <StoreReviews
              storeId={store.id}
              ratingAvg={store.ratingAvg}
              ratingCount={store.ratingCount}
              dist={dist}
              reviews={reviews}
              userId={user?.id ?? null}
              isOwner={user?.id === store.ownerId}
              target={reviewTarget}
              editing={Boolean(editReviewId)}
              stampOffer={reviewStamp}
              loginHref={isServiceStore ? `/entrar?next=${encodeURIComponent(`/loja/${store.slug}#avaliacoes`)}` : loginHref}
              initialRating={nota}
              counterQr={Boolean(store.reviewCode)}
              open={isServiceStore}
              canOrder={canOrder}
            />

            {/* política de conteúdo: qualquer pessoa denuncia uma loja pelo próprio app */}
            {user?.id !== store.ownerId && (
              <p className="mt-8 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-[13px] text-fg-3">
                Viu algo errado nesta loja?
                <ReportButton target="STORE" id={store.id} label="Denunciar loja" className="text-[13px]" />
              </p>
            )}
          </div>

          {!noBag && (
            <aside className="hidden pt-6 xl:block" aria-label={garage ? "Contato" : "Sua sacola"}>
              {garage ? contactCard : <CartPanel fallback={contactCard} />}
            </aside>
          )}
        </div>

        {similar.stores.length > 0 && (
          <section className="mt-12">
            <SectionHeader
              title={`Mais ${store.category.name.toLowerCase()} na Região`}
              href={similar.inChosenCity ? `/categoria/${store.category.slug}` : undefined}
            />
            <Rail className="gap-2.5">
              {similar.stores.map((s) => (
                <StoreCard key={s.id} store={s} from="CATEGORY" className="w-[45%] shrink-0 snap-start sm:w-[180px]" />
              ))}
            </Rail>
          </section>
        )}
      </div>
    </StoreShell>
  );
}
