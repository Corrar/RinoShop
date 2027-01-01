"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formToObject, invalid, type ActionResult, type ActionState } from "@/components/painel/action-state";
import { isDay } from "@/lib/agenda-blocks";
import { acceptTerms, addCustomer, clearCustomerReturn, editCustomer, removeCard, saveCard, setCustomerCalled, setCustomerReturn, termsOk } from "@/lib/clients/light";
import { requireCustomers } from "@/lib/clients/light-gate";
import { cardFormSchema, newCustomerSchema, validReturn } from "@/lib/clients/light-rules";
import { quiet } from "@/lib/clients/server";
import { orderIdSchema } from "@/lib/order-id";

/** Área Clientes: só a dona da loja. Nenhuma mensagem daqui leva nome, telefone ou o que foi anotado */
const GONE: ActionResult = { ok: false, message: "Não achei essa pessoa." };
const CLOSED: ActionResult = { ok: false, message: "As anotações não estão disponíveis agora." };
/** id que chega do aparelho: undefined = não é um id */
const readId = (v: unknown) => orderIdSchema.safeParse(v).data;
const fresh = () => revalidatePath("/painel/clientes", "layout");

/** Antes da primeira anotação, a dona confirma que só guarda o que o cliente autorizou. Devolve o pedido da confirmação, ou null */
async function askTerms(storeId: string, fd: FormData): Promise<ActionResult | null> {
  if (await quiet("ver a confirmação", () => termsOk(storeId))) return null;
  if (fd.get("terms") !== "on") return { ok: false, errors: { terms: ["Confirme para salvar."] } };
  await quiet("guardar a confirmação", () => acceptTerms(storeId));
  return null;
}

export async function saveCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store, card, open } = await requireCustomers();
  const id = readId(fd.get("id"));
  if (!id) return GONE;
  if (!open || (!card.note && !card.fields.length)) return CLOSED;
  const v = cardFormSchema(card).safeParse(formToObject(fd));
  if (!v.success) return invalid(v.error);
  const ask = await askTerms(store.id, fd);
  if (ask) return ask;
  const saved = await saveCard(store.id, id, v.data);
  if (!saved.ok) return { ok: false, message: saved.error };
  fresh();
  return { ok: true, message: "Salvo." };
}

export async function newCustomer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store, open } = await requireCustomers();
  if (!open) return CLOSED;
  const v = newCustomerSchema.safeParse(formToObject(fd));
  if (!v.success) return invalid(v.error);
  const ask = await askTerms(store.id, fd);
  if (ask) return ask;
  const saved = await addCustomer(store.id, v.data.name, v.data.phone);
  if (!saved.ok) return { ok: false, message: saved.error };
  fresh();
  return { ok: true, message: saved.known ? "Essa pessoa já estava na lista." : undefined, data: { id: saved.id } };
}

/** Corrigir nome e WhatsApp */
export async function editPerson(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store, open } = await requireCustomers();
  const id = readId(fd.get("id"));
  if (!id) return GONE;
  if (!open) return CLOSED;
  const v = newCustomerSchema.safeParse(formToObject(fd));
  if (!v.success) return invalid(v.error);
  const ask = await askTerms(store.id, fd);
  if (ask) return ask;
  const saved = await editCustomer(store.id, id, v.data.name, v.data.phone);
  if (!saved.ok) return { ok: false, message: saved.error };
  fresh();
  return { ok: true };
}

/** `day` null: tira a volta */
export async function setReturn(id: unknown, day: unknown): Promise<ActionResult> {
  const { store, today, open } = await requireCustomers();
  const clean = readId(id);
  if (!clean) return GONE;
  if (day === null) {
    if (!(await clearCustomerReturn(store.id, clean))) return GONE;
  } else {
    if (!open) return CLOSED;
    if (!isDay(day) || !validReturn(day, today)) return { ok: false, message: "Escolha um dia a partir de amanhã." };
    const r = await setCustomerReturn(store.id, clean, day, today);
    if (!r.ok) return { ok: false, message: r.error };
  }
  fresh();
  return { ok: true };
}

export async function calledCustomer(id: unknown): Promise<ActionResult> {
  const { store, today } = await requireCustomers();
  const clean = readId(id);
  if (!clean || !(await setCustomerCalled(store.id, clean, today))) return GONE;
  fresh();
  return { ok: true };
}

export async function removeCustomer(id: unknown): Promise<ActionResult> {
  const { store } = await requireCustomers();
  const clean = readId(id);
  if (!clean || !(await removeCard(store.id, clean))) return GONE;
  fresh();
  // a página da ficha não existe mais: sai dela na mesma resposta
  redirect("/painel/clientes");
}
