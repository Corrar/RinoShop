import Link from "next/link";
import { cn } from "@/lib/utils";

/** Marca RinoShop: mascote "rino" em coral com chifre */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className ?? "size-7"} aria-hidden>
      <rect x="2" y="6" width="26" height="22" rx="9" fill="#E9452F" />
      <path d="M21 7.5 25.5 1.8c.5-.6 1.4-.2 1.3.6L26 10" fill="#E9452F" />
      <path d="M8 6.5 6.6 3.3c-.3-.7.4-1.3 1-.9L11 5" fill="#E9452F" />
      <circle cx="11.5" cy="16" r="2.6" fill="#fff" />
      <circle cx="19.5" cy="16" r="2.6" fill="#fff" />
      <circle cx="12" cy="16.4" r="1.25" fill="#0B0B0B" />
      <circle cx="20" cy="16.4" r="1.25" fill="#0B0B0B" />
      <rect x="12" y="21.5" width="7" height="2" rx="1" fill="#0B0B0B" opacity=".55" />
    </svg>
  );
}

export function Logo({ href = "/", className, suffix }: { href?: string; className?: string; suffix?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2", className)} aria-label="RinoShop — início">
      <LogoMark className="size-[26px]" />
      <span className="text-[20px] font-bold leading-none tracking-[-0.035em] text-ink">
        rinoshop
        {suffix && <span className="ml-1.5 text-[11px] font-semibold not-italic tracking-normal text-fg-2">{suffix}</span>}
      </span>
    </Link>
  );
}
