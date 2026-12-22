"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard } from "lucide-react";
import { instagramEmbedUrl, instagramPostUrl } from "@/lib/instagram/links";
import type { PublicInstagramPost } from "@/lib/instagram/posts";
import { InstagramIcon } from "@/components/site/icons";
import { Rail } from "@/components/site/rail";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";

type Props = { posts: PublicInstagramPost[]; username: string | null; profileUrl: string | null };

/**
 * Seção "No Instagram" da página da loja.
 * - Conta conectada (opção 2): grade de fotos como o perfil do Instagram, com as nossas cópias das fotos.
 * - Links colados (opção 1): fileira com o quadro oficial do Instagram de cada post. O quadro só
 *   carrega quando chega perto da tela (loading="lazy") e avisa a altura certa por mensagem.
 */
export function StoreInstagram({ posts, username, profileUrl }: Props) {
  if (posts.length === 0) return null;
  const native = posts.every((p) => p.source === "API" && p.imageUrl);
  return (
    <section id="instagram" aria-labelledby="instagram-title" className="mt-10 scroll-mt-24">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="instagram-title" className="text-[20px] font-semibold tracking-[-0.01em] text-ink">
            No Instagram
          </h2>
          {username && <p className="truncate text-[14px] text-fg-2">@{username}</p>}
        </div>
        {profileUrl && (
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13.5px] font-semibold text-on-ink transition-transform active:scale-95"
          >
            <InstagramIcon className="size-4" />
            Seguir
          </a>
        )}
      </div>
      {native ? <Grid posts={posts} /> : <Embeds posts={posts} username={username} />}
    </section>
  );
}

function Grid({ posts }: { posts: PublicInstagramPost[] }) {
  return (
    <ul className="grid grid-cols-3 gap-1 overflow-hidden rounded-[18px] sm:gap-1.5">
      {posts.map((p) => (
        <li key={p.id} className="relative aspect-[4/5] bg-sunken">
          <a
            href={instagramPostUrl(p.kind, p.shortcode)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={p.caption ? `Ver no Instagram: ${p.caption.slice(0, 80)}` : "Ver post no Instagram"}
            className="group block size-full"
          >
            <UploadedImage src={p.imageUrl!} alt="" sizes="(min-width: 768px) 240px, 33vw" className="object-cover transition-opacity group-hover:opacity-90" />
            {p.kind === "reel" && (
              <Clapperboard aria-hidden className="absolute right-2 top-2 size-[18px] text-white drop-shadow-[0_1px_3px_rgb(0_0_0/.5)]" />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Embeds({ posts, username }: { posts: PublicInstagramPost[]; username: string | null }) {
  return (
    <Rail>
      {posts.map((p) => (
        <Embed key={p.id} post={p} title={username ? `Post do Instagram de @${username}` : "Post do Instagram"} />
      ))}
    </Rail>
  );
}

/** altura de partida do quadro (post quadrado com cabeçalho e rodapé); o Instagram corrige depois */
const START_HEIGHT = 520;

function Embed({ post, title }: { post: PublicInstagramPost; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(START_HEIGHT);
  const [loaded, setLoaded] = useState(false);

  // o quadro do Instagram manda {"type":"MEASURE","details":{"height":N}} para a página
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== "https://www.instagram.com" || e.source !== ref.current?.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const d = data as { type?: string; details?: { height?: number } };
      const h = Number(d?.details?.height);
      if (d?.type === "MEASURE" && Number.isFinite(h) && h > 200 && h < 1400) setHeight(Math.ceil(h));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    // self-start: na fileira (flex) o cartão não estica até a altura do post mais alto (sobrava branco embaixo)
    <div className="relative w-[min(84vw,340px)] shrink-0 snap-start self-start overflow-hidden rounded-[18px] bg-card ring-1 ring-line">
      {!loaded && (
        <a
          href={instagramPostUrl(post.kind, post.shortcode)}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute inset-0 grid place-items-center content-center gap-2 bg-sunken text-[13.5px] font-medium text-fg-2"
        >
          <InstagramIcon className="size-7 text-fg-3" />
          Carregando post…
        </a>
      )}
      <iframe
        ref={ref}
        src={instagramEmbedUrl(post.kind, post.shortcode)}
        title={title}
        loading="lazy"
        scrolling="no"
        // o quadro não precisa de nada da nossa página: sem formulários nem navegação no topo
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => setLoaded(true)}
        style={{ height }}
        className={cn("relative block w-full border-0 bg-card transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
