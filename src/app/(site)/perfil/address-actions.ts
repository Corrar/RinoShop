"use server";

import { revalidatePath } from "@/lib/public-cache";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import {
  SavedAddressError,
  deleteSavedAddress,
  renameSavedAddress,
  saveSavedAddress,
  touchSavedAddress,
  type SavedAddressView,
} from "@/lib/saved-addresses";

type Fail = { ok: false; message: string };

/** Conta logada e dentro do limite (30 por hora); senão, a mensagem para a tela */
async function gate(): Promise<{ userId: string } | Fail> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta." };
  const limit = await rateLimit(`address:${user.id}`, 30, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas alterações seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  return { userId: user.id };
}

async function run<T>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof SavedAddressError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Salva (ou, com id, atualiza) um endereço na conta */
export async function saveMyAddress(raw: unknown, id?: string): Promise<{ ok: true; address: SavedAddressView } | Fail> {
  const g = await gate();
  if ("ok" in g) return g;
  return run(async () => {
    const address = await saveSavedAddress(g.userId, raw, { id: typeof id === "string" && id ? id : undefined });
    revalidatePath("/perfil");
    return { ok: true as const, address };
  });
}

/** Passou a usar este endereço (sobe na lista) */
export async function pickMyAddress(id: string): Promise<{ ok: true } | Fail> {
  const g = await gate();
  if ("ok" in g) return g;
  return run(async () => {
    await touchSavedAddress(g.userId, String(id));
    revalidatePath("/perfil");
    return { ok: true as const };
  });
}

export async function renameMyAddress(id: string, label: string): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if ("ok" in g) return g;
  return run(async () => {
    await renameSavedAddress(g.userId, String(id), String(label ?? ""));
    revalidatePath("/perfil");
    return { ok: true, message: "Nome do endereço salvo." };
  });
}

export async function deleteMyAddress(id: string): Promise<{ ok: boolean; message: string }> {
  const g = await gate();
  if ("ok" in g) return g;
  return run(async () => {
    await deleteSavedAddress(g.userId, String(id));
    revalidatePath("/perfil");
    return { ok: true, message: "Endereço apagado." };
  });
}
