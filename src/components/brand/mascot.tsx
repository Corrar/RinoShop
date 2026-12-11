import Image from "next/image";
import { cn } from "@/lib/utils";
import rino from "../../../public/brand/rino.png";

/**
 * Rino, o mascote do PedeRino: o fantasminha de pelúcia cor de ferrugem.
 * Imagem com fundo transparente (public/brand/rino.png); a altura acompanha a
 * largura pela proporção original.
 */
export function Mascot({ className, title, priority }: { className?: string; title?: string; priority?: boolean }) {
  return (
    <Image
      src={rino}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      priority={priority}
      sizes="160px"
      draggable={false}
      className={cn("h-auto select-none object-contain", className)}
    />
  );
}
