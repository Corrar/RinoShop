"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClients } from "@/lib/clients/gate";
import { cancelIntake, createIntake, seeIntake, applyAnswers } from "@/lib/clients/intake";
import { careOf, intakeMessage } from "@/lib/clients/intake-text";
import { getClient } from "@/lib/clients/server";
import { slotDay } from "@/lib/preferred-slot";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";
import { whatsappLink } from "@/lib/utils";

const idSchema = z.string().min(1).max(64);
const idsSchema = z.tuple([idSchema, idSchema]);
const sheet = (clientId: string) => `/painel/pacientes/${clientId}`;

export type AskedIntake = { ok: true; url: string; whatsapp: string } | { ok: false; message: string };

/** "Pedir para preencher": o link e a mensagem pronta. Quem envia é ela */
export async function askIntake(clientId: string): Promise<AskedIntake> {
  const { store } = await requireClients();
  const id = idSchema.safeParse(clientId).data;
  const client = id ? await getClient(store.id, id) : null;
  if (!client) return { ok: false, message: "Não achei essa ficha." };
  const turn = await rateLimit(`intake-make:${store.id}`, 60, 3600);
  if (!turn.ok) return { ok: false, message: `Muitos links seguidos. Tente de novo ${waitText(turn.retryAfterSec)}.` };
  const made = await createIntake(store.id, client.id);
  if (!made.ok) return { ok: false, message: made.error };
  const url = `${siteUrl()}/ficha/${made.id}?t=${made.token}`;
  // criança sem número próprio: quem recebe é o responsável
  const { guardian } = client.data;
  const to = !client.phone && guardian?.phone ? guardian : client;
  const of = careOf(client, client.data, slotDay(new Date(), 0, storeZone(store.state)));
  // o número na ficha da criança costuma ser de quem cuida dela: sem o nome de quem lê, para não chamar a mãe de Teo
  const text = intakeMessage(of !== null && to === client ? "" : to.name, url, of);
  revalidatePath(sheet(client.id));
  // sem telefone na ficha, o WhatsApp abre e ela escolhe a conversa
  return { ok: true, url, whatsapp: whatsappLink(to.phone, text) ?? `https://wa.me/?text=${encodeURIComponent(text)}` };
}

export async function stopIntake(clientId: string, linkId: string): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireClients();
  const ids = idsSchema.safeParse([clientId, linkId]);
  if (!ids.success) return { ok: false, message: "Não achei esse link." };
  const done = await cancelIntake(store.id, ...ids.data);
  revalidatePath(sheet(ids.data[0]));
  return done ? { ok: true, message: "Link cancelado." } : { ok: false, message: "Esse link já não valia mais." };
}

/** "Usar na ficha": as respostas que ficaram guardadas à parte */
export async function applyIntake(clientId: string, linkId: string): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireClients();
  const ids = idsSchema.safeParse([clientId, linkId]);
  if (!ids.success) return { ok: false, message: "Atualize a página." };
  const done = await applyAnswers(store.id, ...ids.data);
  revalidatePath("/painel/pacientes", "layout");
  return done.ok ? { ok: true, message: "Pronto. Está na ficha." } : { ok: false, message: done.error };
}

/** Ela viu as respostas: o cartão encolhe */
export async function sawIntake(clientId: string, linkId: string): Promise<{ ok: boolean; message?: string }> {
  const { store } = await requireClients();
  const ids = idsSchema.safeParse([clientId, linkId]);
  const done = ids.success && (await seeIntake(store.id, ...ids.data));
  if (ids.success) revalidatePath(sheet(ids.data[0]));
  return done ? { ok: true } : { ok: false, message: "Atualize a página." };
}
