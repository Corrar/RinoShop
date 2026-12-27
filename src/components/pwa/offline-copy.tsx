"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { pageToSave, WARM_EVERY_MS, WARM_KEY, warmPaths } from "@/lib/saved-copy";
import { useAccountId } from "@/components/site/account-context";
import { useCity } from "@/components/site/city-context";
import { useInstallState } from "./pwa";
import { savedCopy, useSavedCopy } from "./saved-copy-store";
import { tellServiceWorker } from "./service-worker";

/** a página já terminou de abrir e a pessoa ficou nela */
const SETTLE_MS = 3_000;

const saveData = () => Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
const canSave = () => navigator.onLine !== false && !document.hidden && savedCopy() === null;

/** fotos que esta tela mostrou antes de o service worker estar no ar */
const shownImages = () =>
  [...document.images].filter((i) => i.complete && i.naturalWidth > 0 && i.currentSrc.startsWith(`${location.origin}/_next/image`)).map((i) => i.currentSrc.slice(location.origin.length));

/**
 * Pede ao service worker para guardar no aparelho a página aberta (a troca de tela dentro do app não passa por ele
 * como página) e, no app instalado ou com conta, as telas principais uma vez por dia.
 *
 * A marca diz ao service worker de quem é a página e que ela pode ser guardada: só as telas do cliente têm.
 */
export function OfflineCopy() {
  const account = useAccountId() ?? "";
  const city = useCity().slug;
  const pathname = usePathname();
  const copyAt = useSavedCopy();
  const { standalone } = useInstallState();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (canSave()) tellServiceWorker({ type: "vitraa:guardar", paths: [pageToSave(pathname, location.search)], account, city, images: saveData() ? [] : shownImages() });
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [pathname, city, account, copyAt]);

  useEffect(() => {
    if (!standalone && !account) return;
    const timer = window.setTimeout(() => {
      if (!canSave() || saveData()) return;
      const key = `${account}|${city}`;
      try {
        const [who, at] = (localStorage.getItem(WARM_KEY) ?? "").split("@");
        if (who === key && Date.now() - Number(at) < WARM_EVERY_MS) return;
      } catch {
        return; // sem onde anotar, pediria tudo a cada tela
      }
      // só anota se deu certo: a rede pode cair no meio, ou o service worker ainda ser o anterior
      tellServiceWorker({ type: "vitraa:guardar", paths: warmPaths(Boolean(account)), account, city }, (all) => {
        try {
          if (all) localStorage.setItem(WARM_KEY, `${key}@${Date.now()}`);
        } catch {
          /* fica para a próxima */
        }
      });
    }, SETTLE_MS * 2);
    return () => window.clearTimeout(timer);
  }, [standalone, account, city, copyAt]);

  return <span hidden data-vitraa-conta={account} data-vitraa-cidade={city} />;
}

/** O pedido (ou orçamento) mudou com a tela aberta: a cópia guardada tem de contar a situação nova */
export function useSaveOnChange(version: string) {
  const account = useAccountId() ?? "";
  const city = useCity().slug;
  const saved = useRef(version);
  useEffect(() => {
    if (saved.current === version) return;
    saved.current = version;
    if (canSave()) tellServiceWorker({ type: "vitraa:guardar", paths: [pageToSave(location.pathname, location.search)], account, city, again: true });
  }, [version, account, city]);
}
