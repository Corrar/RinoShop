"use client";

import { useSyncExternalStore } from "react";
import { storedKeys } from "@/components/site/cart/local-store";
import { newKey } from "@/components/site/cart/order-key";
import { parsePlanDraft, type PlanDraft } from "./lesson-wish";
import { EMPTY_ENROLL, enrollPayload, type EnrollDraft, type EnrollTarget, type EnrollValues } from "./enroll-form";

/* Rascunho e chave de envio da matrícula, por curso, guardados na aba (sessionStorage). Quem já tem a matrícula guarda as
   aulas pelo id dela ("aulas:<id>") */

const DRAFT = "vitraa:enroll-draft:";
const KEY = "vitraa:enroll-key:";

function read(name: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(name) ?? "null");
  } catch {
    return null;
  }
}
function write(name: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(name);
    else sessionStorage.setItem(name, JSON.stringify(value));
  } catch {
    /* aba sem storage: fica só na memória */
  }
}

/* ------------------------------ rascunho ------------------------------ */

const drafts = new Map<string, EnrollDraft>();
const listeners = new Set<() => void>();

const typed = (v: unknown) => (typeof v === "string" ? v : null);

export function getEnrollDraft(productId: string): EnrollDraft {
  const known = drafts.get(productId);
  if (known) return known;
  const v = read(DRAFT + productId) as Partial<EnrollDraft> | null;
  const draft = v && typeof v === "object" ? { studentName: typed(v.studentName), guardianName: typed(v.guardianName), minor: v.minor === true, note: typed(v.note) ?? "", plan: parsePlanDraft(v.plan) } : EMPTY_ENROLL;
  drafts.set(productId, draft);
  return draft;
}

/** null = apaga (pedido enviado) */
export function setEnrollDraft(productId: string, patch: Partial<EnrollDraft> | null) {
  const next = patch ? { ...getEnrollDraft(productId), ...patch } : EMPTY_ENROLL;
  drafts.set(productId, next);
  write(DRAFT + productId, patch ? next : null);
  listeners.forEach((l) => l());
}

/** Só as aulas: o nome e o recado ficam como estão */
export const setPlanDraft = (id: string, patch: Partial<PlanDraft>) => setEnrollDraft(id, { plan: { ...getEnrollDraft(id).plan, ...patch } });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useEnrollDraft = (productId: string) => useSyncExternalStore(subscribe, () => getEnrollDraft(productId), () => EMPTY_ENROLL);

/* ------------------------------ chave de envio ------------------------------ */

type Sent = { key: string; mark: string };
/** matrícula e aula experimental do mesmo curso são pedidos diferentes */
const keyName = (t: Pick<EnrollTarget, "productId" | "trial">) => (t.trial ? `${t.productId}:aula` : t.productId);
const keys = new Map<string, Sent>();

/**
 * A chave vale para este conteúdo: enviar de novo o mesmo pedido (a resposta se perdeu) devolve o que já chegou,
 * em vez de criar outro. Mudou o aluno ou a turma, é outro pedido.
 */
export function enrollSendKey(target: EnrollTarget, values: EnrollValues): string {
  const mark = JSON.stringify(enrollPayload(target, values, ""));
  const name = keyName(target);
  const saved = keys.get(name) ?? (read(KEY + name) as Partial<Sent> | null);
  // gravada errado, o servidor recusaria todos os envios
  if (saved?.mark === mark && typeof saved.key === "string" && /^[\w-]{16,64}$/.test(saved.key)) return saved.key;
  const sent = { key: newKey(), mark };
  keys.set(name, sent);
  write(KEY + name, sent);
  return sent.key;
}
export const dropEnrollKey = (target: Pick<EnrollTarget, "productId" | "trial">) => dropKey(keyName(target));
function dropKey(name: string) {
  keys.delete(name);
  write(KEY + name, null);
}

/** A conta saiu desta aba: rascunhos e chaves de todos os cursos saem junto */
export function clearEnrollDrafts() {
  const ids = (prefix: string) => storedKeys(prefix, () => sessionStorage).map((k) => k.slice(prefix.length));
  new Set([...drafts.keys(), ...ids(DRAFT)]).forEach((id) => setEnrollDraft(id, null));
  new Set([...keys.keys(), ...ids(KEY)]).forEach(dropKey);
}
