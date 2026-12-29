"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { onlyDigits } from "@/lib/utils";
import { parseNeighborhoods } from "@/lib/settings";
import type { ActionState } from "@/components/admin/action-state";
import { checkbox, fail, formObject, invalid, ok } from "../_lib/action-utils";
import { normalizePixKey } from "@/lib/pix-key";
import { documentError } from "@/lib/document";
import { announce } from "@/lib/courier/notify";
import { networkSettings } from "@/lib/courier/queries-admin";
import { SERVED_CITIES } from "@/lib/served-cities";

const schema = z.object({
  platformName: z.string().trim().min(2, "Nome muito curto").max(40),
  pixKey: z
    .string()
    .trim()
    .max(120)
    .default("")
    .transform((v, ctx) => {
      if (!v) return "";
      const r = normalizePixKey(v);
      if (r.ok) return r.key;
      ctx.addIssue({ code: "custom", message: r.error });
      return z.NEVER;
    }),
  supportEmail: z.union([z.literal(""), z.email("E-mail inválido")]).default(""),
  supportPhone: z
    .string()
    .trim()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone com DDD (10 a 13 dígitos)"),
  legalName: z.string().trim().max(120).default(""),
  legalDocument: z
    .string()
    .trim()
    .default("")
    .transform((v) => onlyDigits(v))
    .superRefine((v, ctx) => {
      const err = documentError(v);
      if (err) ctx.addIssue({ code: "custom", message: err });
    }),
  legalCity: z.string().trim().max(80).default(""),
  neighborhoods: z
    .string()
    .max(4000)
    .default("")
    .transform((v) => parseNeighborhoods(v).join("\n")),
});

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = schema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  // sem ele a rede de motoboys se desligaria sozinha: é para lá que o motoboy manda o código do cadastro
  if (!p.data.supportPhone && (await networkSettings()).chosen !== "OFF") {
    const message = "A rede de motoboys usa este WhatsApp. Desligue a rede antes de deixar vazio.";
    return fail(message, { supportPhone: [message] });
  }
  await db.settings.upsert({ where: { id: "global" }, update: p.data, create: { id: "global", ...p.data } });
  revalidatePath("/", "layout");
  return ok("Configurações salvas.");
}

const networkSchema = z.object({ mode: z.enum(["OFF", "SIGNUP", "ON"], "Escolha como a rede fica."), signupPaused: checkbox });

/** Rede de motoboys: desligada, só cadastro ou ligada; cidades abertas e pausa de cadastros */
export async function saveNetwork(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = networkSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { mode, signupPaused } = p.data;
  const chosen = fd.getAll("cities");
  const cities = SERVED_CITIES.map((c) => c.slug).filter((slug) => chosen.includes(slug));
  const before = await networkSettings();
  if (mode !== "OFF") {
    if (before.missing.includes("SECRET")) return fail("Falta a chave COURIER_SECRET na hospedagem. Sem ela a rede não liga.");
    if (before.missing.includes("PHONE")) return fail("Falta o WhatsApp do Vitraa. Preencha em Plataforma e salve antes de ligar a rede.");
    if (!cities.length) return fail("Escolha pelo menos uma cidade.", { cities: ["Escolha pelo menos uma cidade."] });
  }
  const data = { courierNetwork: mode, courierCities: cities, courierSignupPaused: signupPaused };
  await db.settings.upsert({ where: { id: "global" }, update: data, create: { id: "global", ...data } });
  // quem pediu aviso fica sabendo da cidade que passou a receber cadastro agora
  const was = before.mode !== "OFF" && !before.signupPaused ? before.cities : [];
  if (mode !== "OFF" && !signupPaused) for (const citySlug of cities) if (!was.includes(citySlug)) announce({ kind: "CITY_OPEN", citySlug });
  const hired = before.mode === "ON" ? before.cities : [];
  if (mode === "ON") for (const citySlug of cities) if (!hired.includes(citySlug)) announce({ kind: "NETWORK_ON", citySlug });
  revalidatePath("/", "layout");
  return ok(mode === "OFF" ? "Rede desligada. Os contratos já fechados seguem até o fim." : mode === "SIGNUP" ? "Rede recebendo só cadastros." : "Rede ligada.");
}
