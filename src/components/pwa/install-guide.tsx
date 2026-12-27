"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Download, EllipsisVertical, MonitorDown, Smartphone } from "lucide-react";
import { useInAppBrowser } from "@/lib/in-app-browser";
import { cn } from "@/lib/utils";
import { copyText } from "@/components/site/copy-code-button";
import { toast } from "@/components/ui/toast";
import { AddGlyph, ShareGlyph, Step } from "./install-card";
import { promptInstall, useInstallState, type InstallState } from "./pwa";

type Device = "android" | "ios" | "desktop";

const TABS: { id: Device; label: string; icon: ReactNode }[] = [
  { id: "android", label: "Android", icon: <Smartphone /> },
  { id: "ios", label: "iPhone", icon: <Smartphone /> },
  { id: "desktop", label: "Computador", icon: <MonitorDown /> },
];

/** Leva até o passo a passo e destaca a aba do aparelho */
function showGuide(device: Device) {
  const el = document.getElementById("como-instalar");
  if (!el) return;
  window.dispatchEvent(new CustomEvent("rs-install-guide", { detail: device }));
  el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function deviceOf(s: InstallState): Device {
  return s.device === "unknown" ? "android" : s.device;
}

/**
 * Botão principal da página "Baixe o app": abre o diálogo nativo quando o
 * navegador permite (Chrome/Edge/Android) e, nos outros casos, leva ao passo
 * a passo do aparelho da pessoa.
 */
export function InstallButton({ className }: { className?: string }) {
  const s = useInstallState();
  const base =
    "press inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[15.5px] font-semibold transition-colors [&_svg]:size-5";

  if (s.standalone || s.installed) {
    return (
      <p className={cn(base, "pointer-events-none bg-mint/12 text-ink", className)} role="status">
        <Check className="text-mint" strokeWidth={2.6} />
        {s.standalone ? "Você já está usando o app" : "Instalado! Procure a etiqueta branca no vermelho"}
      </p>
    );
  }

  const click = async () => {
    if (s.canPrompt) {
      const ok = await promptInstall();
      if (!ok) toast("Tudo bem! Dá para instalar depois pelo menu do navegador.", "info");
      return;
    }
    showGuide(deviceOf(s));
  };

  return (
    <button type="button" onClick={click} className={cn(base, "bg-coral text-white hover:brightness-95", className)}>
      <Download strokeWidth={2.2} />
      {s.canPrompt ? "Instalar o app" : s.device === "unknown" ? "Baixar o app" : "Ver como instalar"}
    </button>
  );
}

/** Aberta dentro do Instagram ou do Facebook: dali não dá para instalar, só no navegador do aparelho */
export function InAppInstallNote({ className }: { className?: string }) {
  const app = useInAppBrowser();
  const { device } = useInstallState();
  const [copied, setCopied] = useState(false);
  if (!app) return null;

  const copy = async () => {
    const link = `${window.location.origin}/baixar`;
    if (!(await copyText(link))) {
      toast.error(`Não deu para copiar. O endereço é ${link}`);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section aria-labelledby="abrir-no-navegador" className={cn("rounded-[20px] bg-amber-soft p-4 sm:p-5", className)}>
      <h2 id="abrir-no-navegador" className="text-[16px] font-semibold text-ink">
        Abra no navegador para instalar
      </h2>
      <p className="mt-1 text-[14px] leading-snug text-fg">
        Você está vendo o Vitraa dentro do {app}, e por aqui não dá para instalar. Toque nos três pontinhos no canto da tela e escolha a opção de abrir no
        navegador. Se preferir, copie o link e cole no {device === "ios" ? "Safari" : "Chrome"}.
      </p>
      <button
        type="button"
        onClick={copy}
        className="press mt-3 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink"
      >
        {copied ? <Check className="size-[18px]" strokeWidth={2.4} /> : <Copy className="size-[18px]" strokeWidth={2} />}
        <span aria-live="polite">{copied ? "Link copiado" : "Copiar link"}</span>
      </button>
    </section>
  );
}

/** Abas Android / iPhone / Computador com o passo a passo de cada um */
export function InstallGuide() {
  const s = useInstallState();
  const [picked, setPicked] = useState<Device | null>(null);
  const tab = picked ?? deviceOf(s);

  // o botão do topo pede uma aba específica
  useEffect(() => {
    const on = (e: Event) => setPicked((e as CustomEvent<Device>).detail);
    window.addEventListener("rs-install-guide", on);
    return () => window.removeEventListener("rs-install-guide", on);
  }, []);

  return (
    <div>
      <div role="tablist" aria-label="Seu aparelho" className="grid w-full grid-cols-3 rounded-full bg-sunken p-1 sm:inline-grid sm:w-auto">
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={on}
              aria-controls={`painel-${t.id}`}
              onClick={() => setPicked(t.id)}
              className={cn(
                "inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[14px] font-medium transition-[background-color,color,box-shadow] sm:px-5 max-[379px]:[&_svg]:hidden [&_svg]:size-4 [&_svg]:shrink-0",
                on ? "bg-card text-ink shadow-[0_1px_3px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
              )}
            >
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        key={tab}
        role="tabpanel"
        id={`painel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="fade-in mt-5 rounded-[20px] bg-card shadow-float p-5 sm:p-6"
      >
        {tab === "android" && (
          <>
            <Lead>No Chrome do Android, leva 5 segundos.</Lead>
            <ol className="mt-4 grid gap-3.5">
              <Step n={1}>
                Abra <b className="font-semibold">Vitraa</b> no <b className="font-semibold">Chrome</b>.
              </Step>
              <Step n={2}>
                {/* sem o convite do navegador, o botão de cima só traz até aqui: vale o caminho pelo menu */}
                {s.canPrompt ? (
                  <>
                    Toque em <b className="font-semibold">Instalar o app</b> aqui em cima, ou no menu{" "}
                  </>
                ) : (
                  "No menu "
                )}
                <EllipsisVertical className="inline size-[18px] align-[-3px]" aria-label="três pontinhos" /> toque em{" "}
                <b className="font-semibold">Instalar app</b> (ou &ldquo;Adicionar à tela inicial&rdquo;).
              </Step>
              <Step n={3}>
                Confirme em <b className="font-semibold">Instalar</b>. O ícone, a etiqueta branca no vermelho, aparece junto dos seus apps.
              </Step>
            </ol>
          </>
        )}
        {tab === "ios" && (
          <>
            <Lead>No iPhone e no iPad, instale pelo Safari (ou pelo Chrome, no iOS 16.4 ou mais novo).</Lead>
            <ol className="mt-4 grid gap-3.5">
              <Step n={1}>
                Abra <b className="font-semibold">Vitraa</b> no <b className="font-semibold">Safari</b>.
              </Step>
              <Step n={2}>
                Toque em <ShareGlyph /> <b className="font-semibold">Compartilhar</b> na barra do Safari.
              </Step>
              <Step n={3}>
                Role e toque em <AddGlyph /> <b className="font-semibold">Adicionar à Tela de Início</b>, depois em{" "}
                <b className="font-semibold">Adicionar</b>.
              </Step>
            </ol>
            {s.device === "ios" && s.ios !== "safari" && (
              <p className="mt-4 rounded-[10px] bg-amber/15 px-3.5 py-2.5 text-[13.5px] text-ink">
                No Chrome do iPhone também dá: toque em <ShareGlyph /> Compartilhar, na barra de endereço, e em{" "}
                <b className="font-semibold">Adicionar à Tela de Início</b>. Em outro navegador, abra o Vitraa no Safari.
              </p>
            )}
            <p className="mt-4 text-[13.5px] leading-snug text-fg-2">
              No iPhone, os avisos do pedido só chegam com o app instalado, no iOS 16.4 ou mais novo. Depois de instalar, abra o Vitraa pelo ícone, entre
              na sua conta e ligue os avisos na tela do pedido.
            </p>
          </>
        )}
        {tab === "desktop" && (
          <>
            <Lead>No Chrome ou no Edge do computador, o Vitraa vira um app de janela própria.</Lead>
            <ol className="mt-4 grid gap-3.5">
              <Step n={1}>
                {s.canPrompt ? (
                  <>
                    Clique em <b className="font-semibold">Instalar o app</b> aqui em cima, ou no ícone{" "}
                    <MonitorDown className="inline size-[18px] align-[-3px]" aria-label="instalar" /> no canto direito da barra
                    de endereço.
                  </>
                ) : (
                  // sem o convite do navegador (Firefox, Safari ou Chrome ainda carregando): só o caminho pelo menu
                  <>
                    No Chrome ou no Edge, abra o menu <b className="font-semibold">⋮</b> e escolha{" "}
                    <b className="font-semibold">Instalar Vitraa</b> (às vezes dentro de “Transmitir, salvar e compartilhar”).
                    No Safari do Mac, use <b className="font-semibold">Arquivo › Adicionar ao Dock</b>.
                  </>
                )}
              </Step>
              <Step n={2}>
                Confirme em <b className="font-semibold">Instalar</b>.
              </Step>
              <Step n={3}>
                Pronto: abra pelo menu Iniciar, pelo Dock ou fixe na barra de tarefas.
              </Step>
            </ol>
            <p className="mt-4 text-[13.5px] text-fg-2">
              Prefere no celular? Aponte a câmera para o QR code e instale por lá.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="text-[15px] font-medium text-ink">{children}</p>;
}
