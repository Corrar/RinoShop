"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { NO_PROFILE } from "@/lib/address-sync";
import { pageAccountWrong, SESSION_CHECK_MS } from "@/lib/device-account";
import { phoneDigits } from "@/lib/utils";
import { savedCopy, useSavedCopy } from "@/components/pwa/saved-copy-store";
import { tellServiceWorker } from "@/components/pwa/service-worker";
import { useAccountId } from "@/components/site/account-context";
import { deviceAccount, PROFILE_KEY, settleAccount } from "./device-account";

/** (18) 99999-0000, sem o 55 do país */
function formatPhone(digits: string | null) {
  const d = phoneDigits(digits);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

type Person = { account: string | null; name: string; phone: string | null };

/** Anota no aparelho de quem é a conta, antes da pintura: depois do Sair a tela não chega a mostrar a sacola de quem saiu */
function useSettledAccount({ account, name, phone }: Person) {
  const copyAt = useSavedCopy();
  useLayoutEffect(() => {
    // cópia guardada: o nome e o WhatsApp são os da última visita e trocariam o que a pessoa digitou depois
    if (savedCopy() !== null) return;
    settleAccount(account ? { account, name: name.slice(0, 80), phone: formatPhone(phone).slice(0, 20) } : NO_PROFILE);
  }, [account, name, phone, copyAt]);
  // as páginas guardadas para abrir sem internet são de uma conta só: saiu ou trocou, somem
  useEffect(() => tellServiceWorker({ type: "vitraa:conta", account: account ?? "" }), [account]);
}

/**
 * Para as telas fora do site (painel, admin, equipe). O lojista entra direto no painel e sai de lá: sem isto o
 * aparelho não saberia que ele passou, e o que ele fez sem login ficaria para a próxima conta.
 */
export function DeviceAccount({ user }: { user: { id: string; name: string; phone: string | null } | null }) {
  useSettledAccount({ account: user?.id ?? null, name: user?.name ?? "", phone: user?.phone ?? null });
  return null;
}

/**
 * O aparelho x a conta (vale também sem login): nome e WhatsApp do checkout iguais aos do Perfil, e, quando a conta
 * sai ou troca, tudo o que é dela some do aparelho. O que a pessoa digitou na sacola fica até ela mudar no Perfil.
 */
export function CustomerSeed({ name, phone }: { name: string; phone: string | null }) {
  const account = useAccountId();
  const pathname = usePathname();
  const checkedAt = useRef(0);

  useSettledAccount({ account, name, phone });

  // outra aba saiu, entrou ou trocou de conta. O navegador só avisa as outras abas, e a parada no celular nem recebe
  // o aviso: confere também ao voltar para ela
  useEffect(() => {
    checkedAt.current = Date.now();
    const compare = () => {
      // sem internet, recarregar só levaria à tela de "sem conexão"; confere de novo na próxima volta
      if (navigator.onLine !== false && pageAccountWrong(account, deviceAccount())) window.location.reload();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === PROFILE_KEY || e.key === null) compare();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", compare);
    document.addEventListener("visibilitychange", compare);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", compare);
      document.removeEventListener("visibilitychange", compare);
    };
  }, [account]);

  // a sessão pode acabar com a página aberta (venceu, "Sair de todos" em outro aparelho, conta excluída), e trocar de
  // tela não refaz esta moldura: pergunta ao servidor de tempos em tempos, na troca de tela e na volta ao app
  useEffect(() => {
    if (!account) return;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - checkedAt.current < SESSION_CHECK_MS) return;
      checkedAt.current = Date.now();
      try {
        const r = await fetch("/api/sessao", { cache: "no-store" });
        if (!r.ok) return;
        const now = (await r.json()) as { account: string | null };
        if (now.account !== account) window.location.reload();
      } catch {
        /* sem rede: tenta na próxima */
      }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [account, pathname]);

  return null;
}
