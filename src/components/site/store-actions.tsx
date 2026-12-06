"use client";

import type { ComponentType, ReactNode } from "react";
import { Globe, Navigation, Phone } from "lucide-react";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { InstagramIcon, WhatsAppIcon } from "./icons";
import { track, type TrackPayload } from "./track";

type Action = {
  key: string;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  type?: TrackPayload["type"];
  primary?: boolean;
  external?: boolean;
};

/** Botões de contato: registram o clique (/api/track) e seguem o link */
export function StoreActions({
  storeId,
  source,
  whatsapp,
  phone,
  maps,
  instagram,
  website,
  layout = "wrap",
  className,
}: {
  storeId: string;
  source: EventSource;
  whatsapp?: string | null;
  phone?: string | null;
  maps?: string | null;
  instagram?: string | null;
  website?: string | null;
  /** wrap = quebra linhas; scroll = uma linha rolável (celular); grid = 2 colunas */
  layout?: "wrap" | "scroll" | "grid";
  className?: string;
}) {
  const actions: Action[] = [];
  if (whatsapp) actions.push({ key: "wa", label: "WhatsApp", href: whatsapp, icon: WhatsAppIcon, type: "WHATSAPP_CLICK", primary: true, external: true });
  if (phone) actions.push({ key: "tel", label: "Ligar", href: phone, icon: Phone, type: "PHONE_CLICK" });
  if (maps) actions.push({ key: "map", label: "Como chegar", href: maps, icon: Navigation, type: "MAP_CLICK", external: true });
  if (instagram) actions.push({ key: "ig", label: "Instagram", href: instagram, icon: InstagramIcon, type: "INSTAGRAM_CLICK", external: true });
  if (website) actions.push({ key: "web", label: "Site", href: website, icon: Globe, external: true });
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
          onClick={() => a.type && track({ storeId, type: a.type, source })}
        >
          <a.icon className="size-[18px]" />
          {a.label}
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
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[transform,background-color,filter] duration-200 ease-spring hover:-translate-y-px active:scale-[.97]",
        compact ? "h-10 px-3.5 text-[13.5px]" : "h-11 px-4 text-[14px] sm:px-5",
        action.primary
          ? "bg-[#25D366] text-[#06210F] shadow-[inset_0_1px_0_rgb(255_255_255/.4),0_12px_24px_-12px_rgb(37_211_102/.7)] hover:brightness-105"
          : "border-[.5px] border-line-2 bg-sunken text-fg shadow-hi hover:bg-raised",
      )}
    >
      {children}
    </a>
  );
}
