"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { EllipsisVertical, X } from "lucide-react";
import { AddGlyph, ShareGlyph, Step } from "@/components/pwa/install-card";
import { promptInstall, useInstallState } from "@/components/pwa/pwa";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { Sheet } from "@/components/site/store/sheet";
import { useInAppBrowser } from "@/lib/in-app-browser";
import { cn } from "@/lib/utils";
import { RIDER_APP } from "./app";
import { useOwnLoad } from "./own-load";
import { isExample, riderTab } from "./tabs";

const DAY = 86_400_000;
/** até quando o cartão fica escondido neste aparelho; vencido, volta a 0 */
const hiddenStore = createLocalStore<number>("vt-motoboy-instalar", 0, (v) => (typeof v === "number" && v > Date.now() ? v : null));

/** Convite para instalar o Vitraa Entrega, no fim do Início (a página põe) e do Perfil (a moldura põe). Some se já é app, se não há como ou por três semanas no X */
export function InstallRider({ className }: { className?: string }) {
  const s = useInstallState();
  const own = useOwnLoad();
  const inApp = useInAppBrowser();
  const hiddenUntil = useLocalStore(hiddenStore);
  const path = usePathname();
  const tab = isExample(path) ? null : riderTab(path);
  const [open, setOpen] = useState(false);
  const titleId = useId();

  // instalado: o navegador não conta isso nas próximas visitas, então o aparelho anota
  useEffect(() => {
    if (s.installed && own) hiddenStore.set(Date.now() + 180 * DAY);
  }, [s.installed, own]);

  const prompt = s.canPrompt && own;
  const steps = s.device === "android" || Boolean(s.ios);
  if (s.standalone || s.installed || inApp || hiddenUntil > 0 || !(tab === "entregas" || tab === "perfil") || !(prompt || steps)) return null;

  return (
    <>
      <section aria-label="Instalar o app" className={cn("flex items-center gap-3 rounded-[24px] vd p-3", className)}>
        <img src={RIDER_APP.icon} alt="" width={44} height={44} className="size-11 shrink-0" />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="text-[14.5px] font-semibold text-ink">Instalar o app</p>
          <p className="text-[13px] text-fg-2">Abre direto nas suas entregas.</p>
        </div>
        <button type="button" onClick={() => (prompt ? void promptInstall() : setOpen(true))} className="press h-11 shrink-0 rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink">
          {prompt ? "Instalar" : "Como instalar"}
        </button>
        <button type="button" onClick={() => hiddenStore.set(Date.now() + 21 * DAY)} aria-label="Agora não" className="-ml-2 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-fg-3 hover:text-ink">
          <X className="size-4" />
        </button>
      </section>

      <Sheet open={open} onClose={() => setOpen(false)} labelledBy={titleId} size="sm" className="vd-janela">
        <div className="px-6 pb-7 pt-4">
          <h2 id={titleId} className="text-[18px] font-semibold text-ink">Instalar o Vitraa Entrega</h2>
          <ol className="mt-5 grid gap-3">
            {s.ios ? (
              <>
                <Step n={1}>Toque em <ShareGlyph /> <b className="font-semibold">Compartilhar</b> {s.ios === "chrome" ? "na barra de endereço" : "na barra do Safari"}.</Step>
                <Step n={2}>Role e toque em <AddGlyph /> <b className="font-semibold">Adicionar à Tela de Início</b>.</Step>
                <Step n={3}>Toque em <b className="font-semibold">Adicionar</b>.</Step>
              </>
            ) : (
              <>
                <Step n={1}>No Chrome, toque nos três pontinhos <EllipsisVertical className="inline size-[18px] align-[-3px]" aria-hidden /> no canto da tela.</Step>
                <Step n={2}>Toque em <b className="font-semibold">Instalar app</b> ou <b className="font-semibold">Adicionar à tela inicial</b>.</Step>
                <Step n={3}>Confirme. O ícone é o preto, com a moto.</Step>
              </>
            )}
          </ol>
          {!s.ios && <p className="mt-4 text-[13.5px] leading-snug text-fg-2">Já tem o app Vitraa neste celular? O Chrome pode não oferecer este segundo. Aqui no navegador funciona do mesmo jeito.</p>}
          <button type="button" data-autofocus onClick={() => setOpen(false)} className="press mt-6 h-12 w-full rounded-full bg-ink text-[15px] font-semibold text-on-ink">Entendi</button>
        </div>
      </Sheet>
    </>
  );
}
