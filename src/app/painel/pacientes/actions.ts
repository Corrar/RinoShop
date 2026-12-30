"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { invalid, formToObject, type ActionResult, type ActionState } from "@/components/painel/action-state";
import { syncPlan } from "@/lib/clients/auto-link";
import { clientFormSchema, startSchema } from "@/lib/clients/forms";
import { clientsDoor, requireClients } from "@/lib/clients/gate";
import { waitingAnswers } from "@/lib/clients/intake";
import { quiet, removeEmptyClient, saveClient, setArchived } from "@/lib/clients/server";
import { db } from "@/lib/db";
import { orderIdSchema } from "@/lib/order-id";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { tradeOf } from "@/lib/trade-kits";
import { linkOrder } from "@/lib/visits";

const LIST = "/painel/pacientes";
const GONE: ActionResult = { ok: false, message: "Não achei essa ficha." };
/** id que chega do aparelho: undefined = não é um id */
const readId = (v: unknown) => orderIdSchema.safeParse(v).data;

export async function startClients(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await clientsDoor();
  const v = startSchema(!store.clientsTermsAt).safeParse(formToObject(fd));
  if (!v.success) return invalid(v.error);
  // reconhecida só pelo nome: fica gravada, para o painel não mudar no dia em que o nome mudar
  const trade = store.trade ?? tradeOf({ ...store, categorySlug: store.category.slug });
  await quiet("guardar os dados da profissional", () => db.store.update({ where: { id: store.id }, data: { ...v.data, trade, clientsTermsAt: store.clientsTermsAt ?? new Date() } }));
  revalidatePath("/painel", "layout");
  redirect(LIST);
}

export async function saveClientForm(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireClients();
  const v = clientFormSchema(slotDay(new Date(), 0, storeZone(store.state))).safeParse(formToObject(fd));
  if (!v.success) return invalid(v.error);
  const id = readId(fd.get("id"));
  if (fd.has("id") && !id) return GONE;
  const saved = await saveClient(store.id, v.data, id, String(fd.get("blank") ?? "").split(","));
  if (!saved.ok) return { ok: false, message: saved.error };
  const orderId = id ? undefined : readId(fd.get("pedido"));
  // a ficha já está salva: sem a ligação, a agenda continua oferecendo ligar
  // o telefone do pedido já veio no campo: se ela apagou, é porque não é o desta pessoa
  if (orderId && (await linkOrder(store.id, orderId, saved.id, false)).ok) await syncPlan(store.id, orderId);
  revalidatePath(LIST, "layout");
  // quem sai é a tela, depois de soltar o Voltar do celular
  return { ok: true, data: { id: saved.id } };
}

export async function archiveClient(id: string, archived: boolean): Promise<ActionResult> {
  const { store } = await requireClients();
  const clean = readId(id);
  if (!clean || !(await setArchived(store.id, clean, archived === true))) return GONE;
  revalidatePath(LIST, "layout");
  return { ok: true, message: archived ? "Ficha arquivada." : "Ficha de volta à lista." };
}

export async function removeClient(id: string): Promise<ActionResult> {
  const { store } = await requireClients();
  const clean = readId(id);
  if (!clean) return GONE;
  // apagar a ficha leva as consultas dela junto: não pode sumir uma que está na agenda
  const visits = await quiet("ver as consultas", () => db.storeVisit.count({ where: { storeId: store.id, clientId: clean, status: { not: "CANCELLED" } } }));
  const gone = !visits && (await removeEmptyClient(store.id, clean));
  if (!gone && !visits && (await waitingAnswers(store.id, clean))) return { ok: false, message: "Aqui há respostas de uma consulta ainda sem ficha. Na agenda, diga de quem é a consulta." };
  if (!gone) return { ok: false, message: "Esta ficha tem histórico. Você pode arquivar." };
  revalidatePath(LIST, "layout");
  redirect(LIST);
}
