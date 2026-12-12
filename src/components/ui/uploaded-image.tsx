/* eslint-disable @next/next/no-img-element */
import Image from "next/image";
import { isOptimizable } from "@/lib/images";
import { cn } from "@/lib/utils";

export { isOptimizable };

/**
 * Foto enviada pelo lojista. Com `fill` ocupa o pai (que precisa ser relative);
 * sem `fill`, usa `size` (quadrado). `sizes` diz a largura na tela para escolher o arquivo.
 */
export function UploadedImage({
  src,
  alt,
  className,
  style,
  sizes,
  size,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  sizes?: string;
  size?: number;
  priority?: boolean;
}) {
  const fill = size == null;
  if (isOptimizable(src))
    return (
      <Image
        src={src}
        alt={alt}
        className={className}
        style={style}
        {...(fill ? { fill: true, sizes: sizes ?? "100vw" } : { width: size, height: size, sizes: sizes ?? `${size}px` })}
        priority={priority}
      />
    );
  return (
    <img
      src={src}
      alt={alt}
      style={style}
      width={size}
      height={size}
      loading={priority ? undefined : "lazy"}
      decoding="async"
      className={cn(fill && "absolute inset-0 size-full", className)}
    />
  );
}
