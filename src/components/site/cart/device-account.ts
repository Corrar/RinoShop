"use client";

import { accountChange } from "@/lib/device-account";
import { NO_PROFILE, seededCustomer, type SeedProfile } from "@/lib/address-sync";
import { addressMetaStore, clearAddress } from "@/components/site/address-store";
import { forgetAccept } from "@/components/motoboy-app/accept-store";
import { orderStore } from "@/components/motoboy-app/deliveries/order-store";
import { clearSignupDrafts } from "@/components/motoboy/signup-draft";
import { clearEnrollDrafts } from "@/components/site/enrollment/enroll-draft";
import { ownEnrollments } from "@/components/site/enrollment/my-enrollments";
import { clearQuoteDrafts } from "@/components/site/quote/quote-draft";
import { ownQuotes } from "@/components/site/quote/my-quotes";
import { RECENT_KEY } from "@/components/site/search-box";
import { clearBags, customerStore } from "./cart-storage";
import { createLocalStore } from "./local-store";
import { ownOrders } from "./my-orders";
import { clearPendingKeys } from "./order-key";

/* Aplica no aparelho as regras de lib/device-account.ts */

export const PROFILE_KEY = "rinoshop:customer-seed";
/** cada aba tem os próprios rascunhos (sessionStorage), então cada uma anota a conta que viu por último */
const TAB_KEY = "vitraa:tab-account";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** A última conta que este aparelho viu e o Perfil dela: é o que diz se ele mudou ou se a conta trocou */
const profileStore = createLocalStore<SeedProfile>(PROFILE_KEY, NO_PROFILE, (v) => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return { account: text(o.account, 40), name: text(o.name, 80), phone: text(o.phone, 20) };
});

/** Conta que o aparelho viu por último ("" = sem login) */
export const deviceAccount = () => profileStore.get().account;

/** Tudo o que a pessoa deixou no aparelho e que outra não pode ver */
function forgetPerson() {
  clearBags();
  clearAddress();
  customerStore.remove();
  clearPendingKeys();
  orderStore.remove();
  forgetAccept();
  clearQuoteDrafts();
  clearEnrollDrafts();
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage bloqueado: as buscas nem foram guardadas */
  }
}

function settleTab(account: string) {
  try {
    // outra aba pode já ter registrado a saída no aparelho
    if (accountChange(sessionStorage.getItem(TAB_KEY) ?? "", account) === "left") {
      clearQuoteDrafts();
      clearEnrollDrafts();
    }
    if (account) sessionStorage.setItem(TAB_KEY, account);
    else sessionStorage.removeItem(TAB_KEY);
  } catch {
    /* aba sem storage: o rascunho só existe na memória, e recarregar a página o apaga */
  }
}

/** Acerta o aparelho com quem o servidor diz que está na conta agora (NO_PROFILE = ninguém) */
export function settleAccount(now: SeedProfile) {
  const last = profileStore.get();
  // aparelho de antes deste registro: a conta que estava nele é a dona do endereço
  const before = last.account || addressMetaStore.get().owner;
  const left = accountChange(before, now.account) === "left";
  settleTab(now.account);
  // pedido sem conta que ainda está no aparelho quando a conta sai é dela (a sessão venceu antes do envio)
  const owner = left ? before : now.account;
  if (owner) {
    ownOrders(owner);
    ownQuotes(owner);
    ownEnrollments(owner);
  }
  if (left) forgetPerson();
  // confere sempre, e não só na troca: o que venceu também sai
  clearSignupDrafts(now.account);
  const bag = customerStore.get();
  const next = seededCustomer(bag, last, now);
  if (next !== bag) customerStore.set(next);
  if (now.account || last.account) profileStore.set(now);
}
