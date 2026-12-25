import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** instalar no iPhone ou liberar os avisos bloqueados */
export type NotifyHelpKind = "ios" | "denied";

export const NOTIFY_HELP_TITLE: Record<NotifyHelpKind, string> = {
  ios: "No iPhone, os avisos só chegam com o Vitraa instalado",
  denied: "Os avisos estão bloqueados neste aparelho",
};

/** `board`: quadro de pedidos; `home`: cartão do início do painel (o botão de cada um tem outro nome) */
export function notifySteps(kind: NotifyHelpKind, where: "board" | "home" = "board"): string[] {
  return kind === "ios"
    ? [
        "No Safari, toque em Compartilhar (o quadrado com a seta para cima).",
        "Escolha \u201cAdicionar à Tela de Início\u201d e confirme.",
        where === "home"
          ? "Abra o Vitraa pelo ícone novo, entre no painel da loja e toque em \u201cLigar avisos\u201d."
          : "Abra o Vitraa pelo ícone novo, entre em Pedidos e toque em \u201cAtivar avisos\u201d.",
      ]
    : [
        "Android (Chrome): toque no cadeado ao lado do endereço → Permissões → Notificações → Permitir.",
        "iPhone com o app instalado: Ajustes → Notificações → Vitraa → Permitir Notificações.",
        "Volte aqui e recarregue a página.",
      ];
}

export function NotifySteps({ kind, where, className }: { kind: NotifyHelpKind; where?: "board" | "home"; className?: string }) {
  return (
    <ol className={cn("mt-2 grid list-decimal gap-1.5 pl-5 leading-snug text-fg-2", className)}>
      {notifySteps(kind, where).map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ol>
  );
}

/** Passo a passo para receber avisos de pedido: iPhone (instalar o app) ou avisos bloqueados */
export function NotifyHelp({ kind, onClose }: { kind: NotifyHelpKind; onClose: () => void }) {
  return (
    <div role="region" aria-label="Como receber avisos de pedido" className="relative rounded-[24px] bg-card p-4 pr-12 shadow-float sm:p-5 sm:pr-14">
      <p className="text-[15px] font-semibold text-ink">{NOTIFY_HELP_TITLE[kind]}</p>
      <NotifySteps kind={kind} className="text-[13.5px]" />
      <p className="mt-2 text-[12.5px] text-fg-3">Enquanto isso, deixe esta tela aberta: o pedido novo aparece aqui sozinho.</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar"
        className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-fg-2 hover:bg-sunken"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
