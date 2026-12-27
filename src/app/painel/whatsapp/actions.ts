"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { WhatsAppAuthError, accountReport } from "@/lib/whatsapp/api";
import { cleanGreeting, sendBlocked } from "@/lib/whatsapp/bot";
import { connectStoreWhatsApp, connectTestNumber, disconnectStoreWhatsApp, type ConnectResult } from "@/lib/whatsapp/connect";
import { explainReport, type Diagnosis } from "@/lib/whatsapp/diagnose";
import { connByStore, saveWhatsAppSettings, storeWhatsAppView } from "@/lib/whatsapp/store";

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

export type CheckResult = { ok: true; diagnosis: Diagnosis } | { ok: false; message: string };

/** Pergunta à Meta, na hora, o que ela está deixando ou não deixando esta conta fazer */
export async function checkWhatsApp(): Promise<CheckResult> {
  const { store } = await requireMerchant();
  const limit = await rateLimit(`wa-check:${store.id}`, 12, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas verificações seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const conn = await connByStore(store.id);
  if (!conn) return { ok: false, message: "O WhatsApp desta loja não está conectado." };
  try {
    const [report, view] = await Promise.all([accountReport(conn.token, conn.wabaId, conn.phoneNumberId), storeWhatsAppView(store.id)]);
    // fala só da conta na Meta: sem chave e sem dado de cliente
    console.log(JSON.stringify({ event: "wa_health", storeId: store.id, ...report }));
    return { ok: true, diagnosis: explainReport(report, sendBlocked(view?.lastError)) };
  } catch (e) {
    console.error(JSON.stringify({ event: "wa_health_failed", storeId: store.id, error: e instanceof Error ? e.message : "erro" }));
    return { ok: false, message: e instanceof WhatsAppAuthError ? "A Meta recusou a chave desta conexão. Ela venceu ou perdeu o acesso: conecte de novo." : "A Meta não respondeu. Tente de novo daqui a pouco." };
  }
}

export type SettingsState = { ok: boolean; message?: string } | null;

export async function saveWhatsAppSettingsAction(_: SettingsState, fd: FormData): Promise<SettingsState> {
  const { store } = await requireMerchant();
  await saveWhatsAppSettings(store.id, {
    autoReply: fd.get("autoReply") === "on",
    statusUpdates: fd.get("statusUpdates") === "on",
    greeting: cleanGreeting(fd.get("greeting")),
  });
  revalidatePath("/painel/whatsapp");
  return { ok: true, message: "Pronto, salvo." };
}

export async function disconnectWhatsAppAction(): Promise<void> {
  const { store } = await requireMerchant();
  await disconnectStoreWhatsApp(store.id);
  revalidatePath("/painel/whatsapp");
}
