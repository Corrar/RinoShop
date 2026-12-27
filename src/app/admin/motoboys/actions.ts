"use server";

import { z } from "zod";
import type { ActionState } from "@/components/admin/action-state";
import { requireAdmin } from "@/lib/auth";
import { closeCase, liftUnpaid } from "@/lib/courier/cases";
import { allowStore, correctMember, decideProfile, reopenProfile, undoApproval, type Sheet } from "@/lib/courier/check";
import { openContract, openCpf } from "@/lib/courier/queries-admin";
import type { Result } from "@/lib/courier/types";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { fail, formObject, idSchema, invalid } from "../_lib/action-utils";

/**
 * Ações do dono do Vitraa na rede de motoboys. As regras estão nos serviços (check.ts e cases.ts); aqui se confere
 * quem chama e o formato do que chegou. Nenhuma ação fecha, muda ou assina contrato: isso é só da loja e do motoboy.
 */

/** o que os serviços devolvem, no formato dos formulários do admin. `code` não vai para a tela */
const answer = (r: Result): ActionState => (r.ok ? { ok: true, message: r.message ?? "Pronto." } : { ok: false, message: r.message, errors: r.errors });

/** a fila, a pessoa, o caso e o número do menu */
const refresh = () => revalidatePath("/admin", "layout");

const mark = z.enum(["MATCH", "NO", "UNABLE"]).optional();
const decisionSchema = z.object({
  profileId: z.string().min(1).max(60),
  // obrigatório: sem saber o que o dono viu, a decisão poderia valer para outro envio
  seen: z.string().min(1).max(40),
  action: z.enum(["APPROVE", "FIX", "REJECT"]),
  sheet: z.object({ cpf: mark, cnh: mark, face: mark, phone: mark, catA: mark, ear: mark, plate: mark, course: mark, redPlate: mark, inspection: mark }),
  cnhExpires: z.string().max(10).optional(),
  catADeclared: z.boolean().optional(),
  reason: z.string().max(400).optional(),
  badFiles: z.array(z.enum(["CNH", "CNH_BACK", "SELFIE", "PHOTO", "PHOTO_NEW", "COURSE", "BIKE_DOC"])).max(7).optional(),
});
export type DecisionInput = z.input<typeof decisionSchema>;

/** Aprovar, pedir correção ou recusar o que está na fila */
export async function decideCourier(input: DecisionInput): Promise<ActionState> {
  const me = await requireAdmin();
  const p = decisionSchema.safeParse(input);
  if (!p.success) return fail("Não deu para ler a conferência. Abra a página de novo.");
  // marca que não veio conta como "Não consegui" (check.ts)
  const r = await decideProfile(me.id, { ...p.data, sheet: p.data.sheet as Sheet }, new Date());
  if (r.ok) refresh();
  return answer(r);
}

const correctSchema = idSchema.extend({ fullName: z.string().default(""), publicName: z.string().default(""), cpf: z.string().default(""), birth: z.string().default(""), reason: z.string().default("") });

/** Nome, nome nas lojas, CPF ou nascimento de quem já está na rede. Campo vazio = não muda */
export async function correctCourier(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = correctSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, reason, ...f } = p.data;
  const data = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined]));
  const r = await correctMember(me.id, id, data, reason, new Date());
  if (r.ok) refresh();
  return answer(r);
}

const SHORT = "Escreva o motivo, com pelo menos 10 letras.";
const reopenSchema = idSchema.extend({ caseId: z.string().min(1), reason: z.string().trim().min(10, SHORT).max(300, "Até 300 letras.") });

/** Nova análise aceita de quem não foi aprovado: o cadastro volta para a pessoa e o pedido dela é encerrado */
export async function reopenCourier(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = reopenSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, caseId, reason } = p.data;
  if (!(await db.courierCase.count({ where: { id: caseId, profileId: id, kind: "APPEAL", status: { not: "CLOSED" } } }))) return fail("Este pedido já foi respondido. Abra de novo.");
  const r = await reopenProfile(me.id, id, reason, new Date());
  if (!r.ok) return answer(r);
  await closeCase(me.id, caseId, { resolution: reason, remove: false }, new Date());
  refresh();
  return answer(r);
}

const undoSchema = idSchema.extend({ to: z.enum(["CHECK", "OUT"]), reason: z.string().max(400).default("") });

/** Desfaz o que o agente aprovou: volta para a conferência, com uma pessoa, ou sai da rede com um motivo da lista */
export async function undoCourier(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = undoSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, to, reason } = p.data;
  const r = await undoApproval(me.id, id, { to, reason }, new Date());
  if (r.ok) refresh();
  return answer(r);
}

const settleSchema = idSchema.extend({ decision: z.enum(["CLOSE", "REMOVE", "RESTORE"]), resolution: z.string().trim().min(10, SHORT).max(500, "Até 500 letras.") });

/** Encerra o caso, tira da rede (antes do prazo da defesa, só pausa e chama a pessoa) ou devolve quem saiu */
export async function settleCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = settleSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const { id, decision, resolution } = p.data;
  const r = await closeCase(me.id, id, { resolution, remove: decision === "REMOVE", restore: decision === "RESTORE" }, new Date());
  if (r.ok) refresh();
  return answer(r);
}

const storeSchema = idSchema.extend({ on: z.enum(["true", "false"]) });

/** Libera a loja que pediu entrada, ou tira a que já estava liberada */
export async function setCourierStore(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = storeSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const r = await allowStore(me.id, p.data.id, p.data.on === "true");
  if (r.ok) refresh();
  return answer(r);
}

/** Trava de pagamento: as queixas até agora deixam de contar */
export async function liftStoreLock(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const r = await liftUnpaid(me.id, p.data.id, new Date());
  if (r.ok) refresh();
  return answer(r);
}

export type Shown<T> = ({ ok: true } & T) | { ok: false; message: string };
const text = (v: unknown) => (typeof v === "string" ? v : "");

/** O CPF aparece quando o dono toca, e fica registrado. Não vai para o endereço, o log nem o HTML da página */
export async function showCpf(profileId: string): Promise<Shown<{ cpf: string }>> {
  const me = await requireAdmin();
  const r = await openCpf(me.id, text(profileId), new Date());
  return r.ok ? { ok: true, cpf: r.cpf } : { ok: false, message: r.message };
}

/** Contrato, só com caso aberto que o envolva, e fica registrado */
export async function showContract(dealId: string): Promise<Shown<{ number: number; text: string; code: string }>> {
  const me = await requireAdmin();
  const r = await openContract(me.id, text(dealId), new Date());
  return r.ok ? { ok: true, number: r.number, text: r.text, code: r.code } : { ok: false, message: r.message };
}
