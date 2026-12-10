import { useId } from "react";

/** Pino de localização nas cores do Google Maps (azul, vermelho, amarelo, verde) */
export function MapsPin({ className }: { className?: string }) {
  // ids do React podem ter caracteres que quebram o url(#…)
  const id = `mp${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 24 34" className={className ?? "h-[18px] w-auto"} aria-hidden>
      <defs>
        <clipPath id={id}>
          <path d="M12 0C5.37 0 0 5.2 0 11.62c0 3.06 1.2 5.62 3.1 8.1L12 34l8.9-14.28c1.9-2.48 3.1-5.04 3.1-8.1C24 5.2 18.63 0 12 0Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <path d="M12 11.6 4 0H0v19Z" fill="#1A73E8" />
        <path d="M12 11.6 4 0h20v6Z" fill="#EA4335" />
        <path d="M12 11.6 24 6v28h-6Z" fill="#FBBC04" />
        <path d="M12 11.6 18 34H0V19Z" fill="#34A853" />
      </g>
      <circle cx="12" cy="11.6" r="4.2" fill="#fff" />
    </svg>
  );
}
