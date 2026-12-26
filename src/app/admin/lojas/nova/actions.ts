"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "@/lib/public-cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { claimPilotSeat } from "@/lib/pilot";
import { defaultPlan, initialSubscription, uniqueSlug } from "@/lib/stores";
import { createAuthLink } from "@/lib/tokens";
import { buttonEmail, emailEnabled, sendEmail } from "@/lib/email";
import { slugify } from "@/lib/utils";
import { siteUrl } from "@/lib/site";
import { requiredPhone } from "@/components/painel/schemas";
import type { InviteState } from "@/components/admin/invite-types";
import { USUAL_LOGIN } from "@/components/admin/texts";
import { formObject } from "../../_lib/action-utils";
import { servedCityId } from "../city-schema";

const schema = z.object({
  ownerName: z.string().trim().min(3, "Informe o nome do responsável.").max(80),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Informe um e-mail válido.")),
  ownerPhone: requiredPhone,
  storeName: z.string().trim().min(2, "Informe o nome da loja.").max(60),
  categoryId: z.string({ error: "Escolha a categoria." }).min(1, "Escolha a categoria."),
  cityId: servedCityId,
  address: z.string().trim().min(3, "Informe rua e número.").max(120),
  neighborhood: z.string().trim().min(2, "Informe o bairro.").max(60),
  sendEmail: z.string().optional(),
  /** loja de teste: abre por link, fica fora das vitrines e não pega vaga do piloto */
  testStore: z.string().optional(),
});

function invalid(error: z.ZodError): InviteState {
  const errors = z.flattenError(error).fieldErrors as Record<string, string[]>;
  return { ok: false, message: Object.values(errors).flat()[0] ?? "Confira os campos.", errors };
}

/**
 * Cadastro assistido: o admin cria a conta do lojista + a loja (já ativa) e recebe
 * um link de convite para o lojista criar a própria senha. Ninguém vê senha.
 */
export async function inviteMerchant(_prev: InviteState, fd: FormData): Promise<InviteState> {
  await requireAdmin();
  const p = schema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const d = p.data;

  const category = await db.category.findFirst({ where: { id: d.categoryId, active: true } });
  if (!category) return { ok: false, message: "Categoria inválida.", errors: { categoryId: ["Escolha uma categoria."] } };

  const existing = await db.user.findUnique({
    where: { email: d.email },
    select: { id: true, role: true, active: true, stores: { where: { deletedAt: null }, select: { id: true }, take: 1 } },
  });
  if (existing?.stores.length)
    return { ok: false, message: "Este e-mail já é dono de uma loja.", errors: { email: ["Já tem loja cadastrada."] } };
  // dono desativado não entra no painel e a loja dele não aparece no app
  if (existing && !existing.active)
    return {
      ok: false,
      message: "Este e-mail é de uma conta desativada. Reative a conta em Usuários ou use outro e-mail.",
      errors: { email: ["Conta desativada."] },
    };

  const [settings, plan] = await Promise.all([getSettings(), defaultPlan()]);
  let created: { userId: string; storeId: string; pilotNumber: number | null } | null = null;
  for (let attempt = 0; attempt < 3 && !created; attempt++) {
    const slug = attempt === 0 ? await uniqueSlug(d.storeName) : `${slugify(d.storeName) || "loja"}-${randomBytes(2).toString("hex")}`;
    try {
      created = await db.$transaction(async (tx) => {
        // Conta que já existe: só vira lojista. Telefone e senha continuam os do dono da conta.
        const user = existing
          ? await tx.user.update({
              where: { id: existing.id },
              data: { role: existing.role === "ADMIN" ? "ADMIN" : "MERCHANT" },
            })
          : await tx.user.create({
              data: {
                name: d.ownerName,
                email: d.email,
                phone: d.ownerPhone,
                role: "MERCHANT",
                // senha aleatória que ninguém conhece: o lojista define a dele pelo convite
                passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
              },
            });
        // loja cadastrada pela equipe também conta para as 10 vagas do projeto piloto (a de teste, não)
        const isTest = d.testStore === "on";
        const pilotNumber = isTest ? null : await claimPilotSeat(tx);
        const store = await tx.store.create({
          data: {
            slug,
            pilotNumber,
            isTest,
            ownerId: user.id,
            categoryId: category.id,
            name: d.storeName,
            whatsapp: d.ownerPhone,
            phone: d.ownerPhone,
            email: d.email,
            address: d.address,
            neighborhood: d.neighborhood,
            city: d.cityId.name,
            state: d.cityId.uf,
            brandColor: category.color || "#EA1D2C",
            status: "ACTIVE",
            ...(plan ? { subscription: { create: initialSubscription(plan.id, settings) } } : {}),
          },
        });
        return { userId: user.id, storeId: store.id, pilotNumber: store.pilotNumber };
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      if (String((e.meta as { target?: unknown } | undefined)?.target ?? "").includes("email"))
        return { ok: false, message: "Este e-mail já tem conta.", errors: { email: ["E-mail já cadastrado."] } };
      if (attempt === 2) return { ok: false, message: "Não conseguimos reservar o endereço da loja. Tente de novo." };
    }
  }
  if (!created) return { ok: false, message: "Não conseguimos criar a loja. Tente de novo." };

  // Para uma conta que já existe não geramos link que define senha: quem recebesse o link
  // tomaria a conta. O dono entra como já entrava.
  const { url, expiresAt } = existing
    ? { url: `${siteUrl()}/entrar?next=/painel`, expiresAt: new Date() }
    : await createAuthLink(created.userId, "INVITE");
  let emailed = false;
  if (d.sendEmail === "on" && emailEnabled()) {
    const first = d.ownerName.split(" ")[0];
    const mail = existing
      ? buttonEmail({
          title: `${d.storeName} está no ${settings.platformName}`,
          intro: `Oi, ${first}! Sua loja foi ligada à conta que você já tem. Entre nela ${USUAL_LOGIN} para montar o cardápio e receber pedidos.`,
          button: "Entrar no painel",
          url,
          outro: "Se você não pediu isso, fale com o suporte.",
          eyebrow: "Sua loja",
          preheader: "Entre na conta que você já tem para montar a vitrine.",
          support: settings.supportEmail,
        })
      : buttonEmail({
          title: `${d.storeName} está no ${settings.platformName}`,
          intro: `Oi, ${first}! Sua loja já foi cadastrada. Crie sua senha para entrar no painel, montar o cardápio e começar a receber pedidos.`,
          button: "Criar minha senha",
          url,
          outro: "O link vale por 7 dias e só pode ser usado uma vez.",
          eyebrow: "Sua loja",
          preheader: "Crie sua senha para entrar no painel. O link vale por 7 dias.",
          support: settings.supportEmail,
        });
    emailed = await sendEmail(d.email, `Sua loja no ${settings.platformName}`, mail.html, mail.text);
  }

  revalidatePath("/admin/lojas");
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: existing
      ? `Loja criada e ligada à conta que já existia com este e-mail. O lojista entra ${USUAL_LOGIN}.`
      : emailed
        ? "Loja criada e convite enviado por e-mail."
        : "Loja criada. Envie o convite para o lojista.",
    invite: {
      url,
      expiresAt: expiresAt.toISOString(),
      name: d.ownerName,
      phone: d.ownerPhone ?? "",
      existingAccount: Boolean(existing),
      storeName: d.storeName,
      storeId: created.storeId,
      platform: settings.platformName,
      pilotNumber: created.pilotNumber,
    },
  };
}

/** Link de acesso para um usuário existente (convite se nunca entrou, senão troca de senha) */
export async function accessLinkFor(userId: string): Promise<InviteState> {
  await requireAdmin();
  const user = await db.user.findUnique({
    where: { id: z.string().min(1).parse(userId) },
    select: { id: true, name: true, phone: true, role: true, active: true, stores: { where: { deletedAt: null }, select: { id: true, name: true }, take: 1 } },
  });
  if (!user) return { ok: false, message: "Usuário não encontrado." };
  if (!user.active) return { ok: false, message: "Reative a conta antes de gerar o link." };
  // Link de acesso define a senha da conta: nunca para administradores.
  if (user.role === "ADMIN") return { ok: false, message: "Administradores trocam a própria senha no perfil. Não geramos link para eles." };
  const settings = await getSettings();
  const { url, expiresAt } = await createAuthLink(user.id, "RESET");
  return {
    ok: true,
    message: "Link gerado. Vale por 2 horas e só pode ser usado uma vez.",
    invite: {
      url,
      expiresAt: expiresAt.toISOString(),
      name: user.name,
      phone: user.phone ?? "",
      storeName: user.stores[0]?.name ?? "",
      storeId: user.stores[0]?.id ?? "",
      platform: settings.platformName,
      reset: true,
    },
  };
}
