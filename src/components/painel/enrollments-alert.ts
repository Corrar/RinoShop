"use client";

import { toast } from "@/components/ui/toast";
import { enrollPanelUrl } from "@/lib/enrollment";
import type { EnrollmentDesk } from "@/lib/enrollments";
import { raiseSeen, seedSeen, seenNumber } from "./order-seen";
import { notify, playChime } from "./order-sound";

/* Aviso de matrícula nova com o painel aberto: toca uma vez só, como o de orçamento (quotes-alert.ts) */

type Dated = { createdAt: string };
const keyOf = (slug: string) => `${slug}:matricula`;
const at = (e: Dated | null | undefined) => (e ? Date.parse(e.createdAt) || 0 : 0);

/** ponto de partida vindo do servidor: o que já estava esperando não toca */
export const seedEnrollments = (slug: string, newest: Dated | null) => seedSeen(keyOf(slug), at(newest));
/** a lista na tela conta como vista */
export const raiseEnrollments = (slug: string, list: readonly Dated[]) => raiseSeen(keyOf(slug), list.map(at));

/** Toca e avisa se esta é mais nova que a última vista nesta aba */
export function announceEnrollment(slug: string, newest: EnrollmentDesk["newestEnrollment"], team?: string): boolean {
  if (!newest || at(newest) <= seenNumber(keyOf(slug))) return false;
  raiseEnrollments(slug, [newest]);
  playChime();
  const url = team ? enrollPanelUrl(newest.id).replace("/painel/pedidos", `/equipe/${team}`) : enrollPanelUrl(newest.id);
  toast.success("Pedido de matrícula novo!", { href: url, label: "Responder" });
  // a mesma tag do push (enrollment-notify.ts): os dois avisos viram um
  if (document.visibilityState !== "visible") void notify("Pedido de matrícula novo", "Toque para ver e responder.", url, `mat-${newest.id}`);
  return true;
}
