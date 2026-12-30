"use server";

import { SIGNUP_EMAIL_HINT, SIGNUP_EMAIL_UNAVAILABLE } from "@/lib/auth-messages";
import { redirect, RedirectType } from "next/navigation";
import { termsAccepted } from "@/lib/legal";
import { after } from "next/server";
import { revalidatePath } from "@/lib/public-cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { newPasswordSchema } from "@/lib/password-strength";
import { createSession, getCurrentUser, hashPassword, requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { claimPilotSeat } from "@/lib/pilot";
import { defaultPlan, initialSubscription, uniqueSlug } from "@/lib/stores";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { onlyDigits, slugify } from "@/lib/utils";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl, requiredPhone } from "@/components/painel/schemas";
import { MAX_CATEGORIES, OTHER_MAX, otherError } from "@/components/painel/onboarding-validate";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { findCity } from "@/lib/cities";
import { HOME_CITY } from "@/lib/city-search";
import { SERVED_CITIES, SERVED_CITIES_TEXT } from "@/lib/served-cities";
import { documentError } from "@/lib/document";
import { gpsPinFor } from "@/lib/store-location";
import { notifyAdmins } from "@/lib/push";
import { sameAsBannedStore } from "@/lib/store-verification/checks";
import { verificationEnabled, verifyStore } from "@/lib/store-verification/run";
import { lookStepOpen, signupVerification } from "@/lib/store-verification/when";
import { SERVICE_CATEGORY_SLUGS } from "@/lib/verticals";
import { defaultServiceKind, guessServiceKind } from "@/lib/service-kinds";
import { parseBooking } from "@/lib/booking";
import { readTrade } from "@/lib/store-save";
import { signupTrade } from "@/lib/niche-search";
import { cleanTrade, tradeFromText, tradeInfo, type Trade } from "@/lib/trade-kits";
import { cleanPack, packOf, PACKS } from "@/lib/trade-packs";

const accountSchema = z.object({
  ownerName: z.string().trim().min(3, "Informe seu nome completo.").max(80),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "E-mail longo demais.")
    .pipe(z.email("Informe um e-mail válido.")),
  password: newPasswordSchema,
  ownerPhone: requiredPhone,
});

const businessSchema = z
  .object({
    storeName: z.string().trim().min(2, "Informe o nome da sua loja.").max(60, "Use no máximo 60 caracteres."),
    // até 2 categorias, separadas por vírgula; "Outro" conta como uma delas
    categoryIds: z
      .string()
      .optional()
      .transform((v) => [...new Set((v ?? "").split(",").map((x) => x.trim()).filter(Boolean))]),
    otherOn: z
      .string()
      .optional()
      .transform((v) => v === "1"),
    categoryOther: z.string().trim().max(OTHER_MAX, `Use no máximo ${OTHER_MAX} caracteres.`).optional().default(""),
    document: z
      .string()
      .optional()
      .transform((v) => onlyDigits(v) || null)
      .superRefine((v, ctx) => {
        const err = documentError(v ?? "");
        if (err) ctx.addIssue({ code: "custom", message: err });
      }),
    whatsapp: requiredPhone,
    address: z.string().trim().min(3, "Informe a rua e o número.").max(120),
    neighborhood: z.string().trim().min(2, "Selecione o bairro.").max(60),
    // código do IBGE; nome e estado vêm da lista (sem cidade = a do app, formulário antigo)
    cityId: z
      .string()
      .optional()
      .transform((v, ctx) => {
        if (!v) return HOME_CITY;
        const city = findCity(v);
        if (!city) {
          ctx.addIssue({ code: "custom", message: "Escolha a cidade da lista." });
          return z.NEVER;
        }
        // loja de cidade fora do app não apareceria para ninguém
        if (!SERVED_CITIES.some((c) => c.id === city.id)) {
          ctx.addIssue({ code: "custom", message: `Por enquanto o Vitraa funciona só em ${SERVED_CITIES_TEXT}. Avisaremos quando chegar em ${city.name}.` });
          return z.NEVER;
        }
        return city;
      }),
  })
  .superRefine((v, ctx) => {
    const picked = v.categoryIds.length + (v.otherOn ? 1 : 0);
    if (picked === 0) ctx.addIssue({ code: "custom", path: ["categories"], message: "Escolha pelo menos uma categoria." });
    if (picked > MAX_CATEGORIES)
      ctx.addIssue({ code: "custom", path: ["categories"], message: `Escolha no máximo ${MAX_CATEGORIES} categorias.` });
    const other = v.otherOn ? otherError(v.categoryOther) : undefined;
    if (other) ctx.addIssue({ code: "custom", path: ["categoryOther"], message: other });
  });

/** A profissão decide o ramo. A nutricionista já nasce com horário marcado: sem o horário de funcionamento, nada aparece ao cliente ainda */
const tradeFields = (trade: Trade) => ({
  serviceKind: tradeInfo(trade).serviceKind,
  ...(trade === "nutri" ? { booking: parseBooking({ mode: "TIME" }) } : {}),
});

/**
 * Passo 1+2 do cadastro: cria (ou promove) a conta para MERCHANT, cria a loja e a
 * assinatura, e inicia a sessão. O passo 3 (visual) é salvo por `saveStoreLook`.
 */
export async function registerBusiness(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formToObject(fd);
  const current = await getCurrentUser();

  if (current) {
    const existing = await db.store.findFirst({ where: { ownerId: current.id, deletedAt: null }, select: { id: true } });
    if (existing) redirect("/painel", RedirectType.replace);
  }

  let account: z.infer<typeof accountSchema> | null = null;
  if (!current) {
    const parsed = accountSchema.safeParse(raw);
    if (!parsed.success) return { ...invalid(parsed.error), data: { step: 0 } };
    account = parsed.data;
    // mensagem neutra (não diz que o e-mail tem conta) e limitada antes de consultar
    const check = await rateLimit(`business:check:${await clientIp()}`, 20, 60 * 60);
    if (!check.ok)
      return { ok: false, message: `Muitas tentativas seguidas. Tente de novo ${waitText(check.retryAfterSec)}.`, data: { step: 0 } };
    const taken = await db.user.findUnique({ where: { email: account.email }, select: { id: true } });
    if (taken)
      return {
        ok: false,
        message: SIGNUP_EMAIL_UNAVAILABLE,
        errors: { email: [SIGNUP_EMAIL_HINT] },
        data: { step: 0 },
      };
  }

  const parsedBiz = businessSchema.safeParse(raw);
  if (!parsedBiz.success) return { ...invalid(parsedBiz.error), data: { step: 1 } };
  const biz = parsedBiz.data;
  const chosen = biz.categoryIds.length
    ? await db.category.findMany({ where: { id: { in: biz.categoryIds }, active: true }, select: { id: true, color: true, slug: true } })
    : [];
  if (chosen.length !== biz.categoryIds.length)
    return { ok: false, message: "Categoria inválida.", errors: { categories: ["Escolha de novo a categoria."] }, data: { step: 1 } };
  // na ordem em que a pessoa escolheu; só "Outro" → categoria "Outros"
  const ordered = biz.categoryIds.map((id) => chosen.find((c) => c.id === id)!);
  const category = ordered[0] ?? (await otherCategory());
  const extraCategoryId = ordered[1]?.id ?? null;

  const settings = await getSettings();
  const plan = await defaultPlan();

  const limit = await rateLimit(`business:ip:${await clientIp()}`, 10, 60 * 60);
  if (!limit.ok)
    return { ok: false, message: `Muitos cadastros seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.`, data: { step: 1 } };

  const categoryOther = biz.otherOn ? biz.categoryOther : null;
  // a tela manda a chave da profissão; aqui se confere se ela existe e serve para a categoria. Sem ela, vale o nome da loja
  const trade = signupTrade(readTrade(raw.trade), "", biz.storeName, { slugs: ordered.length ? ordered.map((c) => c.slug) : [category.slug], categoryOther });
  const four = cleanTrade(trade);
  const pack = cleanPack(trade);
  const service = raw.offersServices === "1" || SERVICE_CATEGORY_SLUGS.has(category.slug);
  // O Postgres aborta a transação inteira num conflito de slug: tenta de novo do zero com outro slug.
  let user: { id: string; role: string; name: string; email: string } | null = null;
  let created: { id: string; status: "PENDING" | "ACTIVE" } | null = null;
  // com o agente ligado toda loja nova passa pela verificação (aprova sozinha em segundos quando está tudo certo)
  // dados de loja suspensa ou recusada: espera uma pessoa mesmo sem agente. A tela é a mesma "em análise", sem dizer o motivo
  const who = { document: biz.document, whatsapp: biz.whatsapp, phones: [account ? account.ownerPhone : current?.phone], emails: [account ? account.email : current?.email] };
  const status = settings.requireApproval || verificationEnabled() || (await sameAsBannedStore(who)) ? "PENDING" : "ACTIVE";
  for (let attempt = 0; attempt < 3 && !user; attempt++) {
    const slug = attempt === 0 ? await uniqueSlug(biz.storeName) : `${slugify(biz.storeName) || "loja"}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      user = await db.$transaction(async (tx) => {
        const user = account
          ? await tx.user.create({
              data: {
                name: account.ownerName,
                email: account.email,
                passwordHash: await hashPassword(account.password),
                phone: account.ownerPhone,
                role: "MERCHANT",
                ...termsAccepted(),
              },
            })
          : await tx.user.update({
              where: { id: current!.id },
              // admin continua admin; cliente vira lojista
              data: { role: current!.role === "ADMIN" ? "ADMIN" : "MERCHANT", ...termsAccepted() },
            });

        // dois envios ao mesmo tempo da mesma conta: um espera o outro e não cria loja dupla
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
        const already = await tx.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, select: { id: true } });
        if (already) return user;

        // projeto piloto: as 10 primeiras empresas ganham uma vaga numerada
        const pilotNumber = await claimPilotSeat(tx);
        const store = await tx.store.create({
          select: { id: true },
          data: {
            slug,
            pilotNumber,
            ownerId: user.id,
            ...termsAccepted(),
            categoryId: category.id,
            extraCategoryId,
            categoryOther,
            // "presto serviços" no cadastro (lavajato, instalador...): textos de atendimento desde o primeiro pedido
            offersServices: raw.offersServices === "1",
            // "produtos sob consulta" (sugerido para mercado, farmácia…): não precisa cadastrar o estoque
            catalogOnRequest: raw.catalogOnRequest === "1",
            // garagem: vende carros, motos ou caminhões
            sellsVehicles: raw.sellsVehicles === "1",
            trade,
            // o ramo da profissão; sem ela, o provável pela categoria, pelo nome e pela pesquisa da tela (só uma dica). A loja troca no painel
            ...(four ? tradeFields(four) : !service ? {} : { serviceKind: pack ? PACKS[pack].kind : guessServiceKind({ categorySlug: category.slug, name: biz.storeName, categoryOther, hint: raw.serviceKind }) }),
            name: biz.storeName,
            document: biz.document,
            whatsapp: biz.whatsapp,
            phone: biz.whatsapp,
            email: user.email,
            address: biz.address,
            neighborhood: biz.neighborhood,
            city: biz.cityId.name,
            state: biz.cityId.uf,
            // "Usar a localização atual" na loja: o GPS já é o pino (só vale perto da cidade escolhida)
            ...gpsPinData(raw.gpsLat, raw.gpsLng, biz.cityId.name, biz.cityId.uf),
            brandColor: category.color || "#EA1D2C",
            status,
            ...(plan
              ? { subscription: { create: initialSubscription(plan.id, settings) } }
              : {}),
          },
        });
        created = { id: store.id, status };
        return user;
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      const target = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
      if (target.includes("email"))
        return {
          ok: false,
          message: SIGNUP_EMAIL_UNAVAILABLE,
          errors: { email: [SIGNUP_EMAIL_HINT] },
          data: { step: 0 },
        };
      if (attempt === 2) return { ok: false, message: "Não conseguimos reservar o endereço da loja. Tente de novo.", data: { step: 1 } };
    }
  }
  if (!user) return { ok: false, message: "Não conseguimos concluir o cadastro. Tente de novo.", data: { step: 1 } };

  if (created) {
    const { id: storeId, status: createdStatus } = created;
    const storeName = biz.storeName;
    const cityName = biz.cityId.name;
    // depois da resposta: o lojista segue para o próximo passo sem esperar o agente. Com o agente
    // ligado, a verificação espera o passo 3 (logo e frase): o painel, para onde ele leva, a dispara
    // (e o cron diário retoma quem parou no meio). Sem o agente, o admin é avisado já agora.
    const when = signupVerification(createdStatus, verificationEnabled());
    if (when !== "after-look")
      after(() =>
        when === "now"
          ? verifyStore(storeId).then(() => undefined)
          : notifyAdmins({
              title: `Loja nova no ar · ${storeName}`,
              body: `${cityName}. Toque para ver o cadastro.`,
              url: `/admin/lojas/${storeId}`,
              tag: `vitraa-loja-${storeId}`,
            }),
      );
  }

  await createSession(user);
  // passo 3 (visual) já com a sessão de lojista — o upload de logo exige isso
  redirect(`/cadastro/empresa?etapa=visual${current ? "&conta=0" : ""}`, RedirectType.replace);
}

/** categoria "Outros" (criada pela migração; recriada aqui se alguém a apagou) */
async function otherCategory() {
  return db.category.upsert({
    where: { slug: OTHER_CATEGORY_SLUG },
    update: {},
    create: { slug: OTHER_CATEGORY_SLUG, name: "Outros", icon: "Store", color: "#BCBAB4", sortOrder: 99, keywords: "outros,diversos,variados" },
    select: { id: true, color: true, slug: true },
  });
}

const lookSchema = z.object({
  tagline: z.string().trim().max(80, "Use no máximo 80 caracteres."),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
  logoUrl: imageUrl,
});

/** Passo 3: frase, cor e logo. A loja vem da sessão (requireMerchant), nunca do form. */
export async function saveStoreLook(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  // loja no ar não passa por aqui: pelo painel a troca de logo e frase é reconferida
  if (!lookStepOpen(store.status)) redirect("/painel/loja");
  const parsed = lookSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ...invalid(parsed.error), data: { step: 2 } };
  // a frase, junto do nome, também diz o ramo ("Ensaios fotográficos e festas"). Só na loja recém-criada e ainda intocada, com o
  // ramo que o cadastro deu sozinho: quem já mexeu na loja pelo painel fica com o ramo que está lá
  const untouched = store.updatedAt.getTime() - store.createdAt.getTime() < 5000;
  const auto = store.serviceKind === defaultServiceKind(store.category.slug) && guessServiceKind({ categorySlug: store.category.slug, name: store.name, categoryOther: store.categoryOther, tagline: parsed.data.tagline });
  // a profissão que faltava, lida com o nome junto: "Academia Corpo" com nutricionista na frase continua academia. Quem marcou "Outra" fica com ela
  const missing = untouched && !store.trade;
  const four = missing && ["saude", "servicos"].includes(store.category.slug) ? tradeFromText(`${store.name} . ${store.categoryOther ?? ""} . ${parsed.data.tagline}`) : null;
  // as outras (barbeiro, eletricista), só em quem ainda está com o ramo que o cadastro deu
  const pack = missing && !four && store.serviceKind === defaultServiceKind(store.category.slug) ? packOf({ ...store, categorySlug: store.category.slug, tagline: parsed.data.tagline }) : null;
  await db.store.update({
    where: { id: store.id },
    data: {
      ...(four ? { trade: four, ...tradeFields(four) } : pack ? { trade: pack.id, ...(store.serviceKind ? { serviceKind: pack.kind } : {}) } : untouched && auto === "photo" ? { serviceKind: auto } : {}),
      tagline: parsed.data.tagline,
      brandColor: parsed.data.brandColor.toUpperCase(),
      logoUrl: parsed.data.logoUrl,
    },
  });
  revalidatePath("/painel", "layout");
  redirect("/painel?bem-vindo=1");
}

function gpsPinData(lat: unknown, lng: unknown, city: string, uf: string) {
  const pin = gpsPinFor(lat, lng, city, uf);
  return pin ? { latitude: pin.lat, longitude: pin.lng, geocodedAt: new Date() } : {};
}
