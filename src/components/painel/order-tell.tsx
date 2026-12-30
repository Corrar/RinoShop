import { BellOff, BellRing, Mail } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { isDaysEta } from "@/lib/made-to-order";
import type { BoardOrder } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { reachText, tellHref } from "./order-board-text";

/* Se o cliente recebe sozinho cada mudança do pedido, e o aviso a um toque para quem não recebe */

/** Cliente sem avisos e o pedido pronto. Com a entrega parada (não conseguiu, voltando) ou já na porta, "saiu para entrega" não é mais a notícia */
const needsTelling = (o: BoardOrder) => o.status === "READY" && o.reach === null && !o.handoff?.asked && o.fail?.state !== "WAITING" && o.fail?.state !== "RETURN";

/** Conversa do cliente com a mensagem de Pronto (null = não precisa, ou não há telefone) */
export const readyHref = (o: BoardOrder, storeName: string, service: boolean) => (needsTelling(o) ? tellHref(o, storeName, { service }) : null);

/** Em preparo, com tempo de ligar antes do Pronto: a conversa com a situação do pedido e o link para ativar os avisos. Sem os minutos do aceite, que já estão correndo */
export const inviteHref = (o: BoardOrder, storeName: string, service: boolean) => (o.status === "ACCEPTED" && o.reach === null && o.trackPath ? tellHref({ ...o, etaMinutes: isDaysEta(o.etaMinutes) ? o.etaMinutes : null }, storeName, { service }) : null);

/** Discreto no cartão (só o ícone, com o nome para quem ouve a tela) e por escrito no pedido aberto */
export function ReachSign({ reach, iconOnly = false, className }: Pick<BoardOrder, "reach"> & { iconOnly?: boolean; className?: string }) {
  const Icon = reach === null ? BellOff : reach === "email" ? Mail : BellRing;
  const text = reachText(reach);
  if (iconOnly)
    return (
      <span role="img" aria-label={text} title={text} className={cn("shrink-0 text-fg-3", className)}>
        <Icon className="size-4" aria-hidden />
      </span>
    );
  return (
    <p className={cn("flex items-center gap-1.5 text-[13px] text-fg-2", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden /> {text}
    </p>
  );
}

export const TellButton = ({ href, className, label = "Avisar pelo WhatsApp" }: { href: string; className?: string; label?: string }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-mint-soft px-4 text-[14px] font-semibold text-ink transition-[filter,transform] hover:brightness-95 active:scale-[.98]", className)}
  >
    <WhatsAppIcon className="size-[18px] text-mint" /> {label}
  </a>
);
