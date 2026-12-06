"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, hashPassword, isBootstrapAdmin, verifyPassword } from "@/lib/auth";
import { onlyDigits } from "@/lib/utils";
import { destination, safeNext } from "./safe-next";

/** values: o que a pessoa digitou (menos a senha), pra o formulário não voltar vazio depois de um erro */
export type AuthState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  values?: Record<string, string>;
} | null;

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.slice(0, 200) : "");

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe sua senha"),
});

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { email: text(formData.get("email")) };
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
  if (!user || !valid) return { ok: false, message: "E-mail ou senha incorretos.", values };
  if (!user.active) return { ok: false, message: "Esta conta está desativada. Fale com o suporte.", values };
  if (user.role !== "ADMIN" && isBootstrapAdmin(user.email)) {
    user.role = (await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } })).role;
  }

  await createSession(user);
  redirect(destination(user.role, safeNext(formData.get("next"))));
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido"),
  phone: z
    .string()
    .trim()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone inválido (use DDD + número)"),
  password: z.string().min(6, "A senha precisa ter pelo menos 6 caracteres").max(100),
});

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { name: text(formData.get("name")), email: text(formData.get("email")), phone: text(formData.get("phone")) };
  const parsed = signupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const { name, email, phone, password } = parsed.data;
  const exists = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (exists) {
    return { ok: false, message: "Já existe uma conta com este e-mail.", errors: { email: ["E-mail já cadastrado — tente entrar"] }, values };
  }
  const user = await db.user.create({
    data: { name, email, phone: phone || null, passwordHash: await hashPassword(password), role: isBootstrapAdmin(email) ? "ADMIN" : "CUSTOMER" },
  });
  await createSession(user);
  redirect(safeNext(formData.get("next")) ?? "/");
}

export async function logout() {
  await destroySession();
  redirect("/");
}
