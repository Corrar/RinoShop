"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClients } from "@/lib/clients/gate";
import { bookPlan, keepBooked, rebook, setPlanEnded, setPlanVisits, startPlan, undoBooked } from "@/lib/clients/plan";
import { bookedText, type Slotted } from "@/lib/clients/plan-rules";
import { CONSULT, monthlyKit } from "@/lib/monthly";
import { readId } from "@/lib/nutrition/save";
import { visitsBookedLater } from "@/lib/pack-reminder";
import { packOf } from "@/lib/trade-packs";

/** O acompanhamento por mês na ficha (lib/clients/plan.ts): começar, renovar, mudar, marcar as próximas e encerrar */
type Failed = { ok: false; message: string };
const GONE: Failed = { ok: false, message: "Não achei esse acompanhamento. Atualize a página." };
const CHANGED: Failed = { ok: false, message: "Estas consultas já mudaram. Confira na agenda." };

const bookedSchema = z.array(z.object({ id: z.string().min(1).max(64), slot: z.string().regex(/^\d{4}-\d{2}-\d{2}\|\d{2}:\d{2}$/) })).min(1).max(400);

type Shop = Awaited<ReturnType<typeof requireClients>>["store"];
const kitOfStore = (store: Shop) => monthlyKit(packOf({ ...store, categorySlug: store.category.slug })?.id);
function changed() {
  revalidatePath("/painel/pacientes", "layout");
  revalidatePath("/painel/agenda");
}

/** `renews`: o acompanhamento que estava na tela; null = nenhum */
export async function startMonthly(clientId: unknown, months: unknown, renews: unknown = null): Promise<{ ok: true; id: string } | Failed> {
  const { store } = await requireClients();
  const id = readId(clientId);
  if (!id || typeof months !== "number") return { ok: false, message: "Escolha 1, 3, 6 ou 12 meses." };
  const old = renews === null ? null : readId(renews);
  if (renews !== null && !old) return GONE;
  const r = await startPlan(store.id, id, months, kitOfStore(store), old);
  if (!r.ok) return { ok: false, message: r.error };
  changed();
  return r;
}

export async function endMonthly(planId: unknown, ended: unknown): Promise<{ ok: true } | Failed> {
  const { store } = await requireClients();
  const id = readId(planId);
  if (!id || typeof ended !== "boolean") return GONE;
  const r = await setPlanEnded(store.id, id, ended);
  if (!r.ok) return { ok: false, message: r.error };
  changed();
  return { ok: true };
}

/** `visits`: do período inteiro; null = sem número combinado */
export async function setMonthlyVisits(planId: unknown, visits: unknown): Promise<{ ok: true; was: number | null } | Failed> {
  const { store } = await requireClients();
  const id = readId(planId);
  if (!id) return GONE;
  const r = await setPlanVisits(store.id, id, visits === null ? null : typeof visits === "number" ? visits : 0);
  if (!r.ok) return { ok: false, message: r.error };
  changed();
  return r;
}

export async function bookMonthly(planId: unknown): Promise<{ ok: true; text: string; booked: Slotted[] } | Failed> {
  const { store } = await requireClients();
  const id = readId(planId);
  if (!id) return GONE;
  const r = await bookPlan(store.id, id);
  if (!r.ok) return { ok: false, message: r.error };
  visitsBookedLater(r.booked.map((b) => b.id));
  changed();
  return { ok: true, text: bookedText(r, kitOfStore(store)?.word ?? CONSULT), booked: r.booked.map(({ id, slot }) => ({ id, slot })) };
}

async function withBooked(planId: unknown, booked: unknown, run: (storeId: string, planId: string, booked: Slotted[]) => Promise<number>): Promise<{ count: number; of: number }> {
  const { store } = await requireClients();
  const id = readId(planId);
  const list = bookedSchema.safeParse(booked).data;
  if (!id || !list) return { count: 0, of: 0 };
  const count = await run(store.id, id, list);
  changed();
  return { count, of: list.length };
}

/** Desmarca as que "Marcar as próximas" marcou ou as que sobraram de um pacote encerrado */
export async function unbookMonthly(planId: unknown, booked: unknown): Promise<{ ok: true; count: number } | Failed> {
  const { count } = await withBooked(planId, booked, undoBooked);
  return count ? { ok: true, count } : CHANGED;
}

export async function rebookMonthly(planId: unknown, booked: unknown): Promise<{ ok: true } | Failed> {
  const { count, of } = await withBooked(planId, booked, rebook);
  if (count) visitsBookedLater(bookedSchema.parse(booked).map((b) => b.id));
  if (!of) return CHANGED;
  if (!count) return { ok: false, message: of === 1 ? "Não deu para voltar: o horário já foi ocupado." : "Não deu para voltar: os horários já foram ocupados." };
  return count === of ? { ok: true } : { ok: false, message: `${count} de ${of} ${count === 1 ? "voltou" : "voltaram"}. O horário ${of - count === 1 ? "da outra" : "das outras"} já foi ocupado.` };
}

/** O pacote acabou, mas as consultas ficam */
export async function keepMonthly(planId: unknown, booked: unknown): Promise<{ ok: true } | Failed> {
  return (await withBooked(planId, booked, keepBooked)).count ? { ok: true } : CHANGED;
}
