"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { isOptimizable } from "@/lib/images";
import { cn } from "@/lib/utils";

export { isOptimizable };

/**
 * Foto enviada pelo lojista. Com `fill` ocupa o pai (que precisa ser relative);
 * sem `fill`, usa `size` (quadrado). `sizes` diz a largura na tela para escolher o arquivo.
 *
 * Se o arquivo não carrega (apagado, link quebrado, rede), mostra `fallback` no lugar
 * do ícone de imagem quebrada do navegador: as iniciais no logo, o emoji no produto.
 * Sem fallback, some e deixa aparecer o fundo do pai.
 */
export function UploadedImage({
  src,
  alt,
  className,
  style,
  sizes,
  size,
  priority = false,
  fallback,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  sizes?: string;
  size?: number;
  priority?: boolean;
  fallback?: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  const fail = () => setBroken(src);

  // o erro pode acontecer antes do React assumir a página (HTML do servidor): confere ao montar
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(src);
  }, [src]);

  if (broken === src) {
    if (fallback !== undefined) return <>{fallback}</>;
    return size == null ? null : <span aria-hidden style={{ ...style, width: size, height: size }} className={cn("block bg-sunken", className)} />;
  }

  const fill = size == null;
  if (isOptimizable(src))
    return (
      <Image
        ref={ref}
        src={src}
        alt={alt}
        className={className}
        style={style}
        onError={fail}
        {...(fill ? { fill: true, sizes: sizes ?? "100vw" } : { width: size, height: size, sizes: sizes ?? `${size}px` })}
        priority={priority}
      />
    );
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      style={style}
      width={size}
      height={size}
      loading={priority ? undefined : "lazy"}
      decoding="async"
      onError={fail}
      className={cn(fill && "absolute inset-0 size-full", className)}
    />
  );
}
