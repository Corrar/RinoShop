"use server";

import { removeOrdersFromGoogle } from "@/lib/google-calendar-sync";
import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { revokeApple } from "@/lib/oauth";
import { createSession, destroySession, getCurrentUser, PASSWORD_MAX, PASSWORD_MIN, setPasswordAndRotateSession, verifyPassword } from "@/lib/auth";
import { OPEN_ORDER_STATUS } from "@/lib/constants";
import { recalcStoreRating } from "@/lib/ratings";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { onlyDigits } from "@/lib/utils";

export type ProfileState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const accountSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome").min(2, "Nome muito curto").max(80, "Nome muito longo"),
  phone: z
    .string()
    .trim()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone inválido (use DDD + número)"),
});

/** Atualiza nome e WhatsApp do usuário logado (o e-mail não muda por aqui) */
export async function updateAccount(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const parsed = accountSchema.safeParse({ name: formData.get("name"), phone: formData.get("phone") ?? "" });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const updated = await db.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name, phone: parsed.data.phone || null },
    select: { id: true, name: true, role: true },
  });
  // o nome também vai no token da sessão (cabeçalho, saudação)
  if (updated.name !== user.name) await createSession(updated);
  revalidatePath("/", "layout");
  return { ok: true, message: "Dados atualizados." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Informe sua senha atual"),
    next: z
      .string()
      .min(PASSWORD_MIN, `A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres`)
      .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres`),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { path: ["confirm"], message: "As senhas não conferem" });

/** Troca a senha do usuário logado (exige a senha atual) */
export async function changePassword(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const limit = await rateLimit(`password:${user.id}`, 6, 15 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, passwordSet: true } });
  if (row && !row.passwordSet) return { ok: false, message: "Sua conta entra com Google ou Apple. Para criar uma senha, use o link que enviamos por e-mail." };
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta"] } };
  }
  await setPasswordAndRotateSession(user.id, parsed.data.next);
  return { ok: true, message: "Senha alterada. Outros aparelhos conectados foram desconectados." };
}

/** nome que fica no histórico da loja depois que o cliente apaga a conta */
const REMOVED_CUSTOMER = "Cliente removido";

/**
 * LGPD: o cliente apaga a própria conta. Pedidos continuam no histórico da loja
 * (relatórios, financeiro), mas sem nome, telefone, endereço, observações nem
 * link de acompanhamento. Avaliações, favoritos, aparelhos de aviso e sessões
 * vão embora. Conta de lojista com loja e de admin não se apaga por aqui.
 */
export async function deleteAccount(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  if (user.role === "ADMIN") {
    return { ok: false, message: "Conta de administrador não pode ser excluída por aqui. Peça a outro admin para desativá-la." };
  }
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "").trim().toUpperCase();
  if (confirm !== "EXCLUIR") {
    return { ok: false, message: "Confira os campos destacados.", errors: { confirm: ["Digite EXCLUIR para confirmar"] } };
  }

  const limit = await rateLimit(`delete-account:${user.id}`, 5, 15 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const row = await db.user.findUnique({
    where: { id: user.id },
    select: {
      passwordHash: true,
      passwordSet: true,
      _count: { select: { stores: true } },
      oauthAccounts: { where: { provider: "APPLE", refreshToken: { not: null } }, select: { refreshToken: true } },
    },
  });
  if (!row) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  // conta só com Google/Apple não tem senha: a sessão e o "EXCLUIR" bastam
  if (row.passwordSet && !password) return { ok: false, message: "Confira os campos destacados.", errors: { password: ["Informe sua senha"] } };
  if (row.passwordSet && !(await verifyPassword(password, row.passwordHash))) {
    return { ok: false, message: "Senha incorreta.", errors: { password: ["Senha incorreta"] } };
  }
  if (row._count.stores > 0) {
    return {
      ok: false,
      message: "Sua conta tem loja cadastrada. Para encerrar, fale com o suporte do Vitraa: a loja e os pedidos dela precisam ser fechados antes.",
    };
  }
  const open = await db.order.count({ where: { userId: user.id, status: { in: OPEN_ORDER_STATUS } } });
  if (open > 0) {
    return {
      ok: false,
      message: `Você tem ${open === 1 ? "um pedido" : `${open} pedidos`} em andamento. A loja ainda precisa do seu endereço e telefone: espere concluir e tente de novo.`,
    };
  }

  const reviewed = await db.review.findMany({ where: { userId: user.id }, select: { storeId: true } });
  const anonymized = await db.$transaction(async (tx) => {
    const orders = await tx.order.findMany({ where: { userId: user.id }, select: { id: true } });
    const ids = orders.map((o) => o.id);
    if (ids.length) {
      await tx.orderWatch.deleteMany({ where: { orderId: { in: ids } } });
      await tx.orderItem.updateMany({ where: { orderId: { in: ids } }, data: { note: "" } });
      // a cópia dos itens no pedido também leva as observações
      await tx.$executeRaw`
        UPDATE "Order" SET "items" = COALESCE((SELECT jsonb_agg(e - 'note') FROM jsonb_array_elements("items") e), '[]'::jsonb)
        WHERE "userId" = ${user.id} AND jsonb_typeof("items") = 'array'`;
      await tx.order.updateMany({
        where: { id: { in: ids } },
        data: {
          userId: null,
          customerName: REMOVED_CUSTOMER,
          customerPhone: "",
          address: "",
          reference: "",
          tokenHash: null,
          idemKey: null,
        },
      });
    }
    // favoritos, avaliações, sessões de recuperação e aparelhos de aviso caem em cascata
    await tx.user.delete({ where: { id: user.id } });
    for (const storeId of new Set(reviewed.map((r) => r.storeId))) await recalcStoreRating(tx, storeId);
    return ids;
  });

  // exigência da Apple: revogar o "Entrar com a Apple" de quem apagou a conta
  const appleTokens = row.oauthAccounts.map((a) => a.refreshToken).filter((t): t is string => !!t);
  // o lojista que usa o Google Agenda tinha nome, telefone e endereço no evento: sai de lá também
  if (anonymized.length) after(() => removeOrdersFromGoogle(anonymized));
  if (appleTokens.length) after(() => Promise.all(appleTokens.map((t) => revokeApple(t))).then(() => undefined));
  await destroySession();
  console.log(JSON.stringify({ event: "account_deleted", role: user.role, orders: anonymized.length, reviews: reviewed.length }));
  revalidatePath("/", "layout");
  redirect("/?conta=excluida");
}
