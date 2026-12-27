"use client";

/* eslint-disable @next/next/no-img-element */
import { useId, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { Sheet } from "@/components/site/store/sheet";
import { toast } from "@/components/ui/toast";
import { promptInstall, useInstallState } from "./pwa";

/** "Agora não" esconde o convite por 3 semanas */
const SNOOZE_MS = 21 * 24 * 60 * 60 * 1000;
/** guarda ATÉ quando o convite fica escondido; vencido, volta a valer 0 */
const snoozeStore = createLocalStore<number>("rs-install-snooze", 0, (v) =>
  typeof v === "number" && v > Date.now() ? v : null,
);

/**
 * Convite para instalar o Vitraa na tela inicial (como o "Baixe o app" do
 * iFood). Android/Chrome: abre o diálogo nativo. iPhone: mostra o passo a
 * passo do Safari ou do Chrome. Some quando já está instalado ou não dá para instalar.
 */
export function InstallCard({ dismissible = true, className }: { dismissible?: boolean; className?: string }) {
  const s = useInstallState();
  const snoozedUntil = useLocalStore(snoozeStore);
  const [iosOpen, setIosOpen] = useState(false);
  const titleId = useId();
  const chrome = s.ios === "chrome";

  const snoozed = dismissible && snoozedUntil > 0;
  if (s.standalone || snoozed || !(s.canPrompt || s.ios || s.installed)) return null;

  if (s.installed) {
    return (
      <div className={cn("pop-in flex items-center gap-3 rounded-[12px] bg-mint/10 p-3.5 text-[14px] text-ink", className)}>
        <AppIcon />
        <p className="min-w-0 flex-1">
          <b className="font-semibold">Pronto!</b> O Vitraa está na sua tela inicial.
        </p>
      </div>
    );
  }

  const install = async () => {
    if (s.ios) {
      setIosOpen(true);
      return;
    }
    const ok = await promptInstall();
    if (!ok) toast("Tudo bem! Dá para instalar depois pelo menu do navegador.", "info");
  };

  return (
    <>
      <div
        className={cn(
          "rise flex items-center gap-3 rounded-[20px] bg-card shadow-float p-3 shadow-[0_1px_2px_rgb(0_0_0/.04)]",
          className,
        )}
      >
        <AppIcon />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold leading-snug text-ink">Instale o app Vitraa</p>
          <p className="text-[11.5px] leading-snug text-fg-2">Abre direto da tela inicial, leve e rápido.</p>
        </div>
        <button
          type="button"
          onClick={install}
          className="press h-8 shrink-0 rounded-full bg-coral px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:brightness-95"
        >
          Instalar
        </button>
        {dismissible && (
          <button
            type="button"
            onClick={() => snoozeStore.set(Date.now() + SNOOZE_MS)}
            aria-label="Agora não"
            className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-hover hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <Sheet open={iosOpen} onClose={() => setIosOpen(false)} labelledBy={titleId} size="sm">
        <div className="px-6 pb-7 pt-4">
          <div className="flex items-center gap-3">
            <AppIcon />
            <div>
              <h2 id={titleId} className="text-[18px] font-semibold text-ink">
                Instalar no iPhone
              </h2>
              <p className="text-[13px] text-fg-2">Leva 10 segundos, pelo {chrome ? "Chrome" : "Safari"}.</p>
            </div>
          </div>
          <ol className="mt-5 grid gap-3">
            <Step n={1}>
              Toque em <ShareGlyph /> <b className="font-semibold">Compartilhar</b> {chrome ? "na barra de endereço" : "na barra do Safari"}.
            </Step>
            <Step n={2}>
              Role e toque em <AddGlyph /> <b className="font-semibold">Adicionar à Tela de Início</b>.
            </Step>
            <Step n={3}>
              Toque em <b className="font-semibold">Adicionar</b>. Pronto: o ícone do Vitraa, a etiqueta branca no vermelho, aparece junto dos seus apps.
            </Step>
          </ol>
          {chrome && <p className="mt-4 text-[13px] leading-snug text-fg-2">Se a opção não aparecer, abra o Vitraa no Safari.</p>}
          <button
            type="button"
            data-autofocus
            onClick={() => setIosOpen(false)}
            className="press mt-6 h-12 w-full rounded-full bg-coral text-[15px] font-semibold text-white"
          >
            Entendi
          </button>
        </div>
      </Sheet>
    </>
  );
}

export function AppIcon({ className }: { className?: string }) {
  return (
    <img
      src="/icons/icon-192.png?v=2"
      alt=""
      width={44}
      height={44}
      className={cn("shrink-0 shadow-[0_2px_6px_rgb(234_29_44/.25)]", className ?? "size-11 rounded-[11px]")}
    />
  );
}

export function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-[14.5px] leading-relaxed text-fg">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-coral-soft text-[12.5px] font-semibold text-coral">
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}

/** Ícone "Compartilhar" do iOS (quadrado com seta para cima) */
export function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="inline size-[18px] align-[-3px] text-sky" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}

/** Ícone "Adicionar" do iOS (quadrado com +) */
export function AddGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="inline size-[18px] align-[-3px] text-ink" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </svg>
  );
}
