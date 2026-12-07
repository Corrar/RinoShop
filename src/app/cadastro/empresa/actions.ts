"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { createSession, getCurrentUser, hashPassword, requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { onlyDigits, slugify } from "@/lib/utils";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl, requiredPhone } from "@/components/painel/schemas";

const DAY = 86_400_000;

const accountSchema = z.object({
  ownerName: z.string().trim().min(3, "Informe seu nome completo.").max(80),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "E-mail longo demais.")
    .pipe(z.email("Informe um e-mail válido.")),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(72, "Use no máximo 72 caracteres."),
  ownerPhone: requiredPhone,
});

const businessSchema = z.object({
  storeName: z.string().trim().min(2, "Informe o nome da sua loja.").max(60, "Use no máximo 60 caracteres."),
  categoryId: z.string().min(1, "Escolha a categoria que mais combina."),
  document: z
    .string()
    .optional()
    .transform((v) => onlyDigits(v) || null)
    .refine((v) => !v || v.length === 11 || v.length === 14, "CPF tem 11 dígitos e CNPJ tem 14."),
  whatsapp: requiredPhone,
  address: z.string().trim().min(3, "Informe rua e número.").max(120),
  neighborhood: z.string().trim().min(2, "Informe o bairro.").max(40),
});

/** Gera um slug único: nome-da-loja, nome-da-loja-2, ... */
async function uniqueSlug(name: string) {
  const base = slugify(name).replace(/-+$/, "") || "loja";
  for (let i = 1; i <= 30; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    const taken = await db.store.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Passo 1+2 do cadastro: cria (ou promove) a conta para MERCHANT, cria a loja e a
 * assinatura, e inicia a sessão. O passo 3 (visual) é salvo por `saveStoreLook`.
 */
export async function registerBusiness(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formToObject(fd);
  const current = await getCurrentUser();

  if (current) {
    const existing = await db.store.findFirst({ where: { ownerId: current.id }, select: { id: true } });
    if (existing) redirect("/painel");
  }

  let account: z.infer<typeof accountSchema> | null = null;
  if (!current) {
    const parsed = accountSchema.safeParse(raw);
    if (!parsed.success) return { ...invalid(parsed.error), data: { step: 0 } };
    account = parsed.data;
    const taken = await db.user.findUnique({ where: { email: account.email }, select: { id: true } });
    if (taken)
      return {
        ok: false,
        message: "Este e-mail já tem conta no RinoShop. Entre com ele para cadastrar sua loja.",
        errors: { email: ["E-mail já cadastrado — use “Entrar”."] },
        data: { step: 0 },
      };
  }

  const parsedBiz = businessSchema.safeParse(raw);
  if (!parsedBiz.success) return { ...invalid(parsedBiz.error), data: { step: 1 } };
  const biz = parsedBiz.data;
  const category = await db.category.findFirst({ where: { id: biz.categoryId, active: true } });
  if (!category)
    return { ok: false, message: "Categoria inválida.", errors: { categoryId: ["Escolha uma categoria."] }, data: { step: 1 } };

  const settings = await getSettings();
  const plan =
    (settings.defaultPlanId && (await db.plan.findUnique({ where: { id: settings.defaultPlanId } }))) ||
    (await db.plan.findFirst({ where: { active: true }, orderBy: [{ priceMonthly: "asc" }, { sortOrder: "asc" }] }));

  const limit = await rateLimit(`business:ip:${await clientIp()}`, 10, 60 * 60);
  if (!limit.ok)
    return { ok: false, message: `Muitos cadastros seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.`, data: { step: 1 } };

  // O Postgres aborta a transação inteira num conflito de slug: tenta de novo do zero com outro slug.
  let user: { id: string; role: string; name: string; email: string } | null = null;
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
              },
            })
          : await tx.user.update({
              where: { id: current!.id },
              // admin continua admin; cliente vira lojista
              data: { role: current!.role === "ADMIN" ? "ADMIN" : "MERCHANT" },
            });

        // dois envios ao mesmo tempo da mesma conta: um espera o outro e não cria loja dupla
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
        const already = await tx.store.findFirst({ where: { ownerId: user.id }, select: { id: true } });
        if (already) return user;

        await tx.store.create({
          data: {
            slug,
            ownerId: user.id,
            categoryId: category.id,
            name: biz.storeName,
            document: biz.document,
            whatsapp: biz.whatsapp,
            phone: biz.whatsapp,
            email: user.email,
            address: biz.address,
            neighborhood: biz.neighborhood,
            brandColor: category.color || "#EA1D2C",
            status: settings.requireApproval ? "PENDING" : "ACTIVE",
            ...(plan
              ? {
                  subscription: {
                    create: settings.billingEnabled
                      ? {
                          planId: plan.id,
                          status: "TRIAL",
                          currentPeriodEnd: new Date(Date.now() + settings.trialDays * DAY),
                        }
                      : { planId: plan.id, status: "FREE" },
                  },
                }
              : {}),
          },
        });
        return user;
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      const target = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
      if (target.includes("email"))
        return {
          ok: false,
          message: "Este e-mail já tem conta no RinoShop. Entre com ele para cadastrar sua loja.",
          errors: { email: ["E-mail já cadastrado — use “Entrar”."] },
          data: { step: 0 },
        };
      if (attempt === 2) return { ok: false, message: "Não conseguimos reservar o endereço da loja. Tente de novo.", data: { step: 1 } };
    }
  }
  if (!user) return { ok: false, message: "Não conseguimos concluir o cadastro. Tente de novo.", data: { step: 1 } };

  await createSession(user);
  // passo 3 (visual) já com a sessão de lojista — o upload de logo exige isso
  redirect(`/cadastro/empresa?etapa=visual${current ? "&conta=0" : ""}`);
}

const lookSchema = z.object({
  tagline: z.string().trim().max(80, "Use no máximo 80 caracteres."),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
  logoUrl: imageUrl,
});

/** Passo 3: frase, cor e logo. A loja vem da sessão (requireMerchant), nunca do form. */
export async function saveStoreLook(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const parsed = lookSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ...invalid(parsed.error), data: { step: 2 } };
  await db.store.update({
    where: { id: store.id },
    data: {
      tagline: parsed.data.tagline,
      brandColor: parsed.data.brandColor.toUpperCase(),
      logoUrl: parsed.data.logoUrl,
    },
  });
  revalidatePath("/painel", "layout");
  redirect("/painel?bem-vindo=1");
}
