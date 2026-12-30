"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClients } from "@/lib/clients/gate";
import { cancelReport, createReport } from "@/lib/clients/report";
import { reportInputSchema, type ReportInput } from "@/lib/clients/report-data";
import { reportMessage } from "@/lib/clients/report-text";
import { getClient } from "@/lib/clients/server";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { whatsappLink } from "@/lib/utils";

const idSchema = z.string().min(1).max(64);
const page = (clientId: string) => `/painel/pacientes/${clientId}/relatorio`;

export type MadeReport = { ok: true; url: string; whatsapp: string } | { ok: false; message: string };

export async function makeReport(clientId: string, input: ReportInput): Promise<MadeReport> {
  const { store } = await requireClients();
  const id = idSchema.safeParse(clientId);
  const data = reportInputSchema.safeParse(input);
  if (!id.success) return { ok: false, message: "Não achei essa ficha." };
  if (!data.success) return { ok: false, message: data.error.issues[0].message };
  const turn = await rateLimit(`report-make:${store.id}`, 60, 3600);
  if (!turn.ok) return { ok: false, message: `Muitos relatórios seguidos. Tente de novo ${waitText(turn.retryAfterSec)}.` };
  const [client, made] = await Promise.all([getClient(store.id, id.data), createReport(store.id, id.data, data.data)]);
  if (!client || !made.ok) return { ok: false, message: made.ok ? "Não achei essa ficha." : made.error };
  const url = `${siteUrl()}/relatorio/${made.id}?t=${made.token}`;
  // criança sem número próprio: quem recebe é o responsável
  const { guardian } = client.data;
  const to = !client.phone && guardian?.phone ? guardian : client;
  const text = reportMessage(to.name, url);
  revalidatePath(page(id.data));
  // sem telefone na ficha, o WhatsApp abre e ela escolhe a conversa
  return { ok: true, url, whatsapp: whatsappLink(to.phone, text) ?? `https://wa.me/?text=${encodeURIComponent(text)}` };
}

export async function stopReport(clientId: string, reportId: string): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireClients();
  const ids = z.tuple([idSchema, idSchema]).safeParse([clientId, reportId]);
  if (!ids.success) return { ok: false, message: "Não achei esse link." };
  const done = await cancelReport(store.id, ...ids.data);
  revalidatePath(page(ids.data[0]));
  return done ? { ok: true, message: "Link cancelado." } : { ok: false, message: "Esse link já não valia mais." };
}
