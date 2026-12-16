import { cn } from "@/lib/utils";

/* Estrela de 12 pontas (raio 11 nas pontas, 8,7 nos vales); o contorno redondo arredonda as pontas */
const ROSETTE = "M12 1L14.25 3.6L17.5 2.47L18.15 5.85L21.53 6.5L20.4 9.75L23 12L20.4 14.25L21.53 17.5L18.15 18.15L17.5 21.53L14.25 20.4L12 23L9.75 20.4L6.5 21.53L5.85 18.15L2.47 17.5L3.6 14.25L1 12L3.6 9.75L2.47 6.5L5.85 5.85L6.5 2.47L9.75 3.6Z";

/**
 * Selo de loja verificada no padrão que o público já reconhece das redes (roseta azul com
 * check branco). Só aparece em loja com CNPJ ativo conferido e dono do próprio negócio.
 */
export function VerifiedBadge({ className, title = "Loja verificada" }: { className?: string; title?: string | null }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role={title ? "img" : undefined}
      aria-label={title ?? undefined}
      aria-hidden={title ? undefined : true}
      className={cn("size-4 shrink-0", className)}
    >
      <path d={ROSETTE} fill="#0095F6" stroke="#0095F6" strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M8.7 12.3l2.3 2.3 4.6-4.9" fill="none" stroke="#fff" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
