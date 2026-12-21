"use client";

import type { ComponentType, ReactNode } from "react";
import { ClipboardList, Globe, Navigation, Phone } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StoreSocialLink } from "@/lib/socials";
import { SocialIcon, WhatsAppIcon } from "./icons";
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
  /** botão principal em preto (o verde é do WhatsApp) */
  tone?: "ink";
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
  /** âncora da lista de serviços: "Pedir orçamento" vem antes de tudo (projetos e consultoria) */
  quote?: string | null;
  /** wrap = quebra linhas; scroll = uma linha rolável (celular); grid = 2 colunas */
  layout?: "wrap" | "scroll" | "grid";
  className?: string;
}) {
  const actions: Action[] = [];
  if (quote) actions.push({ key: "quote", label: "Pedir orçamento", href: quote, icon: ClipboardList, primary: true, tone: "ink" });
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
  if (!actions.length) return null;

  return (
    <div
      className={cn(
        "gap-2",
        layout === "wrap" && "flex flex-wrap",
        layout === "scroll" && "no-scrollbar flex flex-nowrap overflow-x-auto",
        layout === "grid" && "grid grid-cols-2",
        className,
      )}
    >
      {actions.map((a) => (
        <ActionLink
          key={a.key}
          action={a}
          compact={layout === "scroll"}
          onClick={() => a.type && track({ storeId, type: a.type, source, refId: a.refId })}
        >
          {a.network ? <SocialIcon network={a.network} className="size-[18px]" /> : a.icon && <a.icon className="size-[18px]" />}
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
        "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[transform,background-color,box-shadow] duration-200 active:scale-[.97]",
        action.iconOnly ? "size-10 px-0" : compact ? "h-10 px-3.5 text-[14px]" : "h-10 px-4 text-[14px]",
        action.primary && action.tone === "ink"
          ? "bg-ink font-semibold text-on-ink hover:bg-ink/90"
          : action.primary
          ? "bg-[#25D366] font-semibold text-[#06301A] hover:bg-[#1fbe5b]"
          : "bg-card text-ink shadow-float hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
      )}
    >
      {children}
    </a>
  );
}
