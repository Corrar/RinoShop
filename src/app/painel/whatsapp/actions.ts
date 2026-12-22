"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { cleanGreeting } from "@/lib/whatsapp/bot";
import { connectStoreWhatsApp, connectTestNumber, type ConnectResult } from "@/lib/whatsapp/connect";
import { unsubscribeApp } from "@/lib/whatsapp/api";
import { connByStore, disconnectStore, saveWhatsAppSettings } from "@/lib/whatsapp/store";

/** Fim do Cadastro Incorporado (chamado pelo navegador com o código e os ids da Meta) */
export async function connectWhatsApp(input: { code?: unknown; wabaId?: unknown; phoneNumberId?: unknown }): Promise<ConnectResult> {
  const { store } = await requireMerchant();
  const limit = await rateLimit(`wa-connect:${store.id}`, 8, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const r = await connectStoreWhatsApp(store.id, { code: str(input.code), wabaId: str(input.wabaId), phoneNumberId: str(input.phoneNumberId) });
  if (r.ok) revalidatePath("/painel/whatsapp");
  return r;
}

/** Fase de teste: liga o número de teste da Meta (nada vem do navegador) */
export async function connectTestWhatsApp(): Promise<ConnectResult> {
  const { store } = await requireMerchant();
  const limit = await rateLimit(`wa-connect:${store.id}`, 8, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const r = await connectTestNumber(store.id);
  if (r.ok) revalidatePath("/painel/whatsapp");
  return r;
}

export type SettingsState = { ok: boolean; message: string; at: number } | null;

export async function saveWhatsAppSettingsAction(_: SettingsState, fd: FormData): Promise<SettingsState> {
  const { store } = await requireMerchant();
  await saveWhatsAppSettings(store.id, {
    autoReply: fd.get("autoReply") === "on",
    statusUpdates: fd.get("statusUpdates") === "on",
    greeting: cleanGreeting(fd.get("greeting")),
  });
  revalidatePath("/painel/whatsapp");
  return { ok: true, message: "Pronto, salvo.", at: Date.now() };
}

export async function disconnectWhatsAppAction(): Promise<void> {
  const { store } = await requireMerchant();
  // tenta tirar a assinatura dos avisos na Meta; se falhar, a desconexão segue igual
  const conn = await connByStore(store.id);
  if (conn) await unsubscribeApp(conn.token, conn.wabaId);
  await disconnectStore(store.id);
  revalidatePath("/painel/whatsapp");
}
