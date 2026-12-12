/* eslint-disable @next/next/no-img-element */
import { emojiAssetKey } from "@/lib/emoji-assets";
import { cn } from "@/lib/utils";

/**
 * Emoji renderizado como ilustração 3D (mesma arte em iPhone, Android e
 * desktop). Tem 1em de lado, então segue o font-size de quem o envolve;
 * sem arte 3D disponível, cai no emoji do sistema.
 */
export function Emoji({
  char,
  label,
  className,
  eager = false,
}: {
  char: string;
  label?: string;
  className?: string;
  /** carrega já (topo da página); o padrão é sob demanda, sem pré-carregar dezenas de arquivos */
  eager?: boolean;
}) {
  const key = emojiAssetKey(char);
  if (!key) {
    return (
      <span role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={className}>
        {char}
      </span>
    );
  }
  return (
    <img
      src={`/emoji/${key}.webp`}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      draggable={false}
      decoding="async"
      loading={eager ? undefined : "lazy"}
      className={cn("inline-block size-[1em] max-w-none select-none object-contain align-[-0.125em]", className)}
    />
  )
}
