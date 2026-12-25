"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard } from "lucide-react";
import { EMBED_FOOTER, EMBED_HEADER, embedVisibleHeight, instagramEmbedUrl, instagramPostUrl } from "@/lib/instagram/links";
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
 *   Mostramos o cabeçalho (conta) e a foto; o rodapé com curtidas e comentário fica fora.
 */
export function StoreInstagram({ posts, username, profileUrl }: Props) {
  if (posts.length === 0) return null;
  const native = posts.every((p) => p.source === "API" && p.imageUrl);
  return (
    <section id="instagram" aria-labelledby="instagram-title" className="mt-8 scroll-mt-24 sm:mt-10">
      <div className="mb-2.5 flex sm:mb-3 items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="instagram-title" className="text-[16px] sm:text-[20px] font-semibold tracking-[-0.01em] text-ink">
            No Instagram
          </h2>
          {/* nos links, cada quadro já traz a conta no cabeçalho */}
          {native && username && <p className="truncate text-[12.5px] text-fg-2 sm:text-[14px]">@{username}</p>}
        </div>
        {profileUrl && (
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hit relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-[12.5px] sm:h-9 sm:px-3.5 sm:text-[13.5px] font-semibold text-on-ink transition-transform active:scale-95"
          >
            <InstagramIcon className="size-[15px] sm:size-4" />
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
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [height, setHeight] = useState<number>();

  // as fotos têm alturas diferentes: a fileira acompanha o post que está na tela, sem sobra embaixo
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      const cards = [...el.children] as HTMLElement[];
      const view = el.getBoundingClientRect();
      let tallest = 0;
      let first = -1;
      cards.forEach((card, i) => {
        const r = card.getBoundingClientRect();
        const seen = Math.min(r.right, view.right) - Math.max(r.left, view.left);
        if (seen < r.width / 2) return;
        if (first < 0) first = i;
        tallest = Math.max(tallest, card.offsetHeight);
      });
      if (first < 0) return;
      const atEnd = el.scrollLeft > 4 && el.scrollLeft >= el.scrollWidth - el.clientWidth - 4;
      setActive(atEnd ? cards.length - 1 : first);
      setHeight(tallest + 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const card of el.children) ro.observe(card);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [posts.length]);

  return (
    <>
      <Rail
        scrollerRef={scroller}
        style={{ height }}
        className="overflow-y-hidden pt-px transition-[height] duration-300 ease-out motion-reduce:transition-none"
      >
        {posts.map((p, i) => (
          <Embed key={p.id} post={p} title={username ? `Post do Instagram de @${username}` : "Post do Instagram"} position={posts.length > 1 ? `${i + 1}/${posts.length}` : null} />
        ))}
      </Rail>
      {posts.length > 1 && (
        <div aria-hidden className="mt-3 flex items-center justify-center gap-1.5">
          {posts.map((p, i) => (
            <span key={p.id} className={cn("rounded-full transition-all duration-200", i === active ? "size-2 bg-ink" : "size-1.5 bg-fg-3/50")} />
          ))}
        </div>
      )}
    </>
  );
}

/** altura de partida do quadro (post quadrado com cabeçalho e rodapé); o Instagram corrige depois */
const START_HEIGHT = EMBED_HEADER + 328 + EMBED_FOOTER;

function Embed({ post, title, position }: { post: PublicInstagramPost; title: string; position: string | null }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ total: START_HEIGHT, visible: embedVisibleHeight(START_HEIGHT, 328) });
  const [loaded, setLoaded] = useState(false);

  // o quadro do Instagram manda {"type":"MEASURE","details":{"height":N}} para a página
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const frame = ref.current;
      if (!frame || e.origin !== "https://www.instagram.com" || e.source !== frame.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      const d = data as { type?: string; details?: { height?: number } };
      const h = Math.ceil(Number(d?.details?.height));
      if (d?.type === "MEASURE" && Number.isFinite(h) && h > 200 && h < 1400) setSize({ total: h, visible: embedVisibleHeight(h, frame.clientWidth) });
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    // self-start: na fileira (flex) o cartão não estica até a altura do post mais alto (sobrava branco embaixo).
    // overflow-clip: esconde o rodapé do quadro e não deixa o foco do teclado rolar até ele
    <div
      style={{ height: size.visible }}
      className="relative w-[min(84vw,340px)] shrink-0 snap-start self-start overflow-clip rounded-[18px] bg-card ring-1 ring-line"
    >
      {!loaded && (
        <a
          href={instagramPostUrl(post.kind, post.shortcode)}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute inset-0 grid place-items-center content-center gap-2 bg-sunken text-[12.5px] sm:text-[13.5px] font-medium text-fg-2"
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
        style={{ height: size.total }}
        className={cn("relative block w-full border-0 bg-card transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
      />
      {position && loaded && (
        <span
          aria-hidden
          style={{ top: EMBED_HEADER + 10 }}
          className="pointer-events-none absolute right-2.5 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-medium tabular-nums leading-none text-white"
        >
          {position}
        </span>
      )}
    </div>
  );
}
