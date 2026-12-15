"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { onlyDigits } from "@/lib/utils";
import { parseNeighborhoods } from "@/lib/settings";
import type { ActionState } from "@/components/admin/action-state";
import { formObject, invalid, ok } from "../_lib/action-utils";
import { normalizePixKey } from "@/lib/pix-key";
import { documentError } from "@/lib/document";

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
  await db.settings.upsert({ where: { id: "global" }, update: p.data, create: { id: "global", ...p.data } });
  revalidatePath("/", "layout");
  return ok("Configurações salvas.");
}
