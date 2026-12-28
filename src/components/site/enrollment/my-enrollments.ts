"use client";

import { createLocalStore } from "@/components/site/cart/local-store";
import { STORE_ZONES, type StoreZone } from "@/lib/store-zone";

/* Matrículas e aulas experimentais pedidas neste aparelho (quem pediu sem conta acompanha por aqui, em Pedidos) */

export type LocalEnrollment = {
  id: string;
  token: string;
  kind: "ENROLL" | "TRIAL";
  storeName: string;
  courseName: string;
  createdAt: number;
  /** ligado a uma conta (vazio = pedido sem login) */
  account?: string;
  /** pedido sem login por quem depois entrou nesta conta: neste aparelho, só ela vê */
  owner?: string;
  /** cor da loja, para o logo sem foto */
  brandColor?: string;
  /** fuso da cidade da loja */
  tz?: StoreZone;
};

const MAX = 20;
const texts = ["id", "token", "storeName", "courseName"] as const;

export const myEnrollmentsStore = createLocalStore<LocalEnrollment[]>("vitraa:enrollments", [], (v) => {
  if (!Array.isArray(v)) return null;
  return v
    .filter((e): e is LocalEnrollment => !!e && typeof e === "object" && texts.every((k) => typeof e[k] === "string") && (e.kind === "ENROLL" || e.kind === "TRIAL") && typeof e.createdAt === "number")
    .map((e) => ({ ...e, brandColor: typeof e.brandColor === "string" ? e.brandColor : undefined, tz: e.tz && STORE_ZONES.includes(e.tz) ? e.tz : undefined }))
    .slice(0, MAX);
});

/** linked: o que o servidor gravou. A conta da página não serve: a sessão pode ter vencido */
export function rememberEnrollment({ linked, accountId, ...input }: Omit<LocalEnrollment, "createdAt" | "account" | "owner"> & { linked: boolean; accountId: string | null }) {
  const e: LocalEnrollment = { ...input, ...(linked ? { account: accountId ?? "conta" } : {}), createdAt: Date.now() };
  myEnrollmentsStore.set((prev) => [e, ...prev.filter((x) => x.id !== e.id)].slice(0, MAX));
}

/** O que foi pedido sem conta neste aparelho passa a ser de quem entrou nele */
export function ownEnrollments(account: string) {
  const loose = (e: LocalEnrollment) => !e.account && !e.owner;
  if (myEnrollmentsStore.get().some(loose)) myEnrollmentsStore.set((prev) => prev.map((e) => (loose(e) ? { ...e, owner: account } : e)));
}
