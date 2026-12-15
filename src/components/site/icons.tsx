import { cn } from "@/lib/utils";

/* Ícones de marca (o lucide-react atual não traz logos de marcas) */

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn("size-4", className)} aria-hidden>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.23 8.23 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  );
}

export function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4", className)}
      aria-hidden
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.6" cy="6.4" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

const brandSvg = (className: string | undefined, children: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn("size-4", className)}
    aria-hidden
  >
    {children}
  </svg>
);

export function FacebookIcon({ className }: { className?: string }) {
  return brandSvg(
    className,
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <path d="M15.2 7.6h-1.6a2.4 2.4 0 0 0-2.4 2.4v11.5M9 13.2h5.6" />
    </>,
  );
}

export function TikTokIcon({ className }: { className?: string }) {
  return brandSvg(
    className,
    <path d="M14.2 3v11.6a3.9 3.9 0 1 1-3.9-3.9M14.2 3c.3 2.6 2.1 4.4 4.8 4.6" />,
  );
}

export function YouTubeIcon({ className }: { className?: string }) {
  return brandSvg(
    className,
    <>
      <rect x="2.5" y="5.2" width="19" height="13.6" rx="4.2" />
      <path d="m10.4 9.4 4.4 2.6-4.4 2.6Z" fill="currentColor" />
    </>,
  );
}

/** Ícone da rede pela chave gravada na loja */
export function SocialIcon({ network, className }: { network: "instagram" | "facebook" | "tiktok" | "youtube"; className?: string }) {
  if (network === "facebook") return <FacebookIcon className={className} />;
  if (network === "tiktok") return <TikTokIcon className={className} />;
  if (network === "youtube") return <YouTubeIcon className={className} />;
  return <InstagramIcon className={className} />;
}

/* ==========================================================================
   Ícones de linha da navegação (traço ~2px, pontas e cantos arredondados,
   sem preenchimento — o mesmo desenho dos ícones de referência).
   ========================================================================== */

type LineIconProps = { className?: string; strokeWidth?: number };

function Line({ className, strokeWidth = 2, children }: LineIconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-6", className)}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Casinha com porta */
export function HomeLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <path d="M3.8 10.4 12 3.9l8.2 6.5v8.4a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8v-8.4Z" />
      <path d="M9.7 20.6v-5.1a1.2 1.2 0 0 1 1.2-1.2h2.2a1.2 1.2 0 0 1 1.2 1.2v5.1" />
    </Line>
  );
}

/** Lupa */
export function SearchLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <circle cx="10.8" cy="10.8" r="6.6" />
      <path d="m15.7 15.7 4.5 4.5" />
    </Line>
  );
}

/** Ticket de cupom com "%" */
export function CouponLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <path d="M3.5 8.2V6.8c0-.9.7-1.6 1.6-1.6h13.8c.9 0 1.6.7 1.6 1.6v1.4a3.8 3.8 0 0 0 0 7.6v1.4c0 .9-.7 1.6-1.6 1.6H5.1c-.9 0-1.6-.7-1.6-1.6v-1.4a3.8 3.8 0 0 0 0-7.6Z" />
      <path d="m9.6 14.6 4.8-5.2" />
      <circle cx="9.7" cy="9.6" r=".6" fill="currentColor" />
      <circle cx="14.3" cy="14.4" r=".6" fill="currentColor" />
    </Line>
  );
}

/** Coração */
export function HeartLineIcon(p: LineIconProps & { filled?: boolean }) {
  const { filled, ...rest } = p;
  return (
    <Line {...rest}>
      <path
        d="M12 20s-7.6-4.5-8.6-9.6C2.8 7.3 4.8 4.6 7.8 4.6c1.9 0 3.3 1 4.2 2.5.9-1.5 2.3-2.5 4.2-2.5 3 0 5 2.7 4.4 5.8C19.6 15.5 12 20 12 20Z"
        fill={filled ? "currentColor" : "none"}
      />
    </Line>
  );
}

/** Comanda / recibo (pedidos) */
export function ReceiptLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <path d="M6 3.6h12v16.8l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4V3.6Z" />
      <path d="M9 8.6h6M9 12.2h6M9 15.8h3.4" />
    </Line>
  );
}

/** Pessoa (perfil) */
export function UserLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <circle cx="12" cy="8.2" r="3.9" />
      <path d="M4.6 20.2c.9-3.6 3.8-5.6 7.4-5.6s6.5 2 7.4 5.6" />
    </Line>
  );
}

/** Lojinha com toldo */
export function StoreLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <path d="M4 9.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19V9.5" />
      <path d="M3 9.2 4.6 4.4c.2-.5.6-.9 1.2-.9h12.4c.6 0 1 .4 1.2.9L21 9.2a2.9 2.9 0 0 1-5.4 1.2 2.9 2.9 0 0 1-3.6 1.4 2.9 2.9 0 0 1-3.6-1.4A2.9 2.9 0 0 1 3 9.2Z" />
      <path d="M9.5 20.5v-4.8c0-.6.4-1 1-1h3c.6 0 1 .4 1 1v4.8" />
    </Line>
  );
}

/** Moto de entrega */
export function DeliveryLineIcon(p: LineIconProps) {
  return (
    <Line {...p}>
      <circle cx="6" cy="17" r="2.6" />
      <circle cx="18" cy="17" r="2.6" />
      <path d="M8.6 17h6.8l1.4-5.4h-4.3l-2 3" />
      <path d="M14.6 6.5h2.2l2.6 8" />
      <path d="M3 11.6h6.2" />
    </Line>
  );
}
