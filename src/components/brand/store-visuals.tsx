/* eslint-disable @next/next/no-img-element */
import { cn, initials, readableOn } from "@/lib/utils";
import { EmojiArt } from "./illustration";
import { UploadedImage } from "@/components/ui/uploaded-image";

/** Logo da loja: imagem ou iniciais sobre a cor da marca */
export function StoreLogo({
  name,
  logoUrl,
  color = "#EE5641",
  size = 44,
  className,
}: {
  name: string;
  logoUrl?: string | null;
  color?: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, borderRadius: "9999px" };
  const mark = (
    <span
      style={{ ...style, background: color, color: readableOn(color), fontSize: size * 0.36 }}
      className={cn(
        "grid shrink-0 place-items-center font-bold tracking-[-0.03em] ring-1 ring-black/5",
        className,
      )}
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
  if (logoUrl) {
    return (
      <UploadedImage
        src={logoUrl}
        alt={name}
        size={size}
        style={style}
        className={cn("shrink-0 bg-white object-cover ring-1 ring-line-2", className)}
        fallback={mark}
      />
    );
  }
  return mark;
}

/** Capa/fachada da loja: imagem ou gradiente gerado a partir da cor da marca */
export function StoreCover({
  coverUrl,
  color = "#EE5641",
  emoji,
  className,
  children,
}: {
  coverUrl?: string | null;
  color?: string;
  /** ilustração exibida quando não há foto de capa (ex.: categoryEmoji) */
  emoji?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("relative overflow-hidden bg-sunken [container-type:size]", className)}
      style={
        coverUrl
          ? undefined
          : {
              background: `radial-gradient(120% 90% at 15% 10%, color-mix(in srgb, ${color} 55%, white) 0%, ${color} 60%, color-mix(in srgb, ${color} 80%, #1a1a1a) 100%)`,
            }
      }
    >
      {coverUrl ? (
        <UploadedImage src={coverUrl} alt="" sizes="(min-width: 1024px) 900px, 100vw" className="object-cover" />
      ) : (
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage: "radial-gradient(rgb(255 255 255 / .55) 1px, transparent 1.4px)",
            backgroundSize: "18px 18px",
            maskImage: "linear-gradient(120deg, #000, transparent 70%)",
          }}
        />
      )}
      {!coverUrl && emoji && (
        <EmojiArt
          emoji={emoji}
          className="absolute -bottom-[12%] right-[4%] rotate-[-12deg] opacity-95"
          style={{ fontSize: "min(140px, 80cqh)" }}
        />
      )}
      {children}
    </div>
  );
}
