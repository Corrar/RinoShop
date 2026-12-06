/* eslint-disable @next/next/no-img-element */
import { cn, initials, readableOn } from "@/lib/utils";
import { EmojiArt } from "./illustration";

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
  const style = { width: size, height: size, borderRadius: Math.round(size * 0.32) };
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={name}
        style={style}
        className={cn("shrink-0 object-cover shadow-hi ring-[.5px] ring-line-2", className)}
      />
    );
  }
  return (
    <span
      style={{ ...style, background: color, color: readableOn(color), fontSize: size * 0.36 }}
      className={cn(
        "grid shrink-0 place-items-center font-display font-bold tracking-[-0.04em] shadow-[inset_0_1px_0_rgb(255_255_255/.35)]",
        className,
      )}
      aria-label={name}
    >
      {initials(name)}
    </span>
  );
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
              background: `radial-gradient(120% 90% at 15% 10%, color-mix(in srgb, ${color} 85%, white) 0%, ${color} 38%, color-mix(in srgb, ${color} 45%, #0B0B0B) 100%)`,
            }
      }
    >
      {coverUrl ? (
        <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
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
