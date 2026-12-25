"use client";

import type { ComponentType, ReactNode } from "react";
import { Globe, Navigation, Phone } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StoreSocialLink } from "@/lib/socials";
import { SocialIcon, WhatsAppIcon } from "./icons";
import { QuoteButton } from "./quote/quote-button";
import { track, type TrackPayload } from "./track";

type Action = {
  key: string;
  label: string;
  href: string;
  icon?: ComponentType<{ className?: string }>;
  /** rede social: usa o ícone da marca */
  network?: StoreSocialLink["key"];
  type?: TrackPayload["type"];
  primary?: boolean;
  external?: boolean;
  /** só o ícone na tela (o nome vai para leitores de tela e para o title) */
  iconOnly?: boolean;
  refId?: string;
};

/** Botões de contato: registram o clique (/api/track) e seguem o link */
export function StoreActions({
  storeId,
  source,
  whatsapp,
  phone,
  maps,
  socials = [],
  website,
  quote,
  layout = "wrap",
  className,
}: {
  storeId: string;
  source: EventSource;
  whatsapp?: string | null;
  phone?: string | null;
  maps?: string | null;
  socials?: StoreSocialLink[];
  website?: string | null;
  /** a loja recebe pedido de orçamento: o botão vem antes de tudo (só na página da loja, que tem a folha) */
  quote?: boolean;
  /** wrap = quebra linhas; scroll = uma linha rolável (celular); grid = 2 colunas */
  layout?: "wrap" | "scroll" | "grid";
  className?: string;
}) {
  const actions: Action[] = [];
  if (whatsapp) actions.push({ key: "wa", label: "WhatsApp", href: whatsapp, icon: WhatsAppIcon, type: "WHATSAPP_CLICK", primary: true, external: true });
  if (phone) actions.push({ key: "tel", label: "Ligar", href: phone, icon: Phone, type: "PHONE_CLICK" });
  if (maps) actions.push({ key: "map", label: "Como chegar", href: maps, icon: Navigation, type: "MAP_CLICK", external: true });
  // cliques nas redes entram como INSTAGRAM_CLICK, com a rede no refId
  for (const s of socials)
    actions.push({
      key: s.key,
      label: `${s.name} ${s.label}`,
      href: s.href,
      network: s.key,
      type: "INSTAGRAM_CLICK",
      refId: s.key,
      external: true,
      iconOnly: true,
    });
  if (website) actions.push({ key: "web", label: "Site", href: website, icon: Globe, external: true, iconOnly: true });
  if (!actions.length && !quote) return null;

  return (
    <div
      className={cn(
        "gap-2",
        layout === "wrap" && "flex flex-wrap items-center",
        layout === "scroll" && "no-scrollbar flex flex-nowrap items-center overflow-x-auto",
        layout === "grid" && "grid grid-cols-2",
        className,
      )}
    >
      {quote && <QuoteButton className="h-9 px-3.5 text-[13px] sm:h-11 sm:px-4 sm:text-[14px]" />}
      {actions.map((a) => (
        <ActionLink
          key={a.key}
          action={a}
          compact={layout === "scroll"}
          onClick={() => a.type && track({ storeId, type: a.type, source, refId: a.refId })}
        >
          {a.network ? <SocialIcon network={a.network} className="size-[17px] sm:size-[18px]" /> : a.icon && <a.icon className="size-4 sm:size-[18px]" />}
          {/* redes e site: só o ícone (universal), o nome fica para leitores de tela */}
          <span className={a.iconOnly ? "sr-only" : undefined}>{a.label}</span>
        </ActionLink>
      ))}
    </div>
  );
}

function ActionLink({
  action,
  onClick,
  compact,
  children,
}: {
  action: Action;
  onClick: () => void;
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={action.href}
      onClick={onClick}
      target={action.external ? "_blank" : undefined}
      rel={action.external ? "noopener noreferrer" : undefined}
      title={action.iconOnly ? action.label : undefined}
      className={cn(
        "hit relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full sm:gap-2 font-medium whitespace-nowrap transition-[transform,background-color,box-shadow] duration-200 active:scale-[.97]",
        action.iconOnly ? "size-9 px-0 sm:size-10" : cn("h-9 px-3.5 text-[13px] sm:h-10 sm:text-[14px]", !compact && "sm:px-4"),
        action.primary
          ? "bg-[#25D366] font-semibold text-[#06301A] hover:bg-[#1fbe5b]"
          : "bg-card text-ink shadow-float hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
      )}
    >
      {children}
    </a>
  );
}
