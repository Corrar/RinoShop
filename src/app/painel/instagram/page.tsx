import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, ArrowUpRight, Clapperboard, ClipboardPaste, ImageIcon, Plus, RefreshCw, Send, Trash2, Unplug } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { INSTAGRAM_POSTS_MAX, instagramPostUrl, isInstagramKind } from "@/lib/instagram/links";
import { instagramApiEnabled } from "@/lib/instagram/api";
import { listLinkPosts } from "@/lib/instagram/posts";
import { publicStoreHref } from "@/lib/store-live";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ActionButton } from "@/components/painel/confirm-button";
import { InstagramLinkForm } from "@/components/painel/instagram-link-form";
import { InstagramIcon } from "@/components/site/icons";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { disconnectInstagramAccount, moveInstagramLink, removeInstagramLink, syncInstagramNow } from "./actions";

export const metadata: Metadata = { title: "Instagram" };

/** recado da volta do Instagram (?instagram=…) */
const NOTICE: Record<string, { ok: boolean; text: string }> = {
  conectado: { ok: true, text: "Instagram conectado. Os posts mais recentes já aparecem na sua página." },
  "conectado-sem-posts": { ok: true, text: "Instagram conectado. Os posts ainda não vieram: tente Atualizar agora em alguns minutos." },
  cancelado: { ok: false, text: "Conexão cancelada. Nada foi alterado." },
  expirou: { ok: false, text: "A conexão demorou demais. Toque em Conectar de novo." },
  "sem-permissao": { ok: false, text: "Sem a permissão de ver os posts não dá para conectar. Tente de novo e deixe a opção marcada." },
  indisponivel: { ok: false, text: "A conexão com o Instagram ainda não está disponível. Use os links por enquanto." },
  "muitas-tentativas": { ok: false, text: "Muitas tentativas seguidas. Espere uns minutos e tente de novo." },
  erro: { ok: false, text: "Não deu para conectar. Confira se a conta é profissional (Comercial ou Criador de conteúdo) e tente de novo." },
};

/** botões do bloco do post: cabem três lado a lado até no celular pequeno */
const TILE_BTN = "size-[30px] shrink-0 !px-0 sm:size-8 [&_svg]:!size-4";

/** como pegar o link, em três toques */
const STEPS = [
  { icon: <InstagramIcon className="size-5" />, text: "Abra o post no Instagram" },
  { icon: <Send className="size-5" />, text: "Toque em Compartilhar" },
  { icon: <ClipboardPaste className="size-5" />, text: "Copie o link e cole aqui" },
];

export default async function InstagramPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ store }, sp] = await Promise.all([requireMerchant(), props.searchParams]);
  const apiOn = instagramApiEnabled();
  const [links, connection] = await Promise.all([
    listLinkPosts(store.id),
    apiOn ? db.instagramConnection.findUnique({ where: { storeId: store.id }, select: { username: true, lastSyncAt: true, lastError: true } }) : null,
  ]);
  const notice = typeof sp.instagram === "string" ? NOTICE[sp.instagram] : undefined;
  const full = links.length >= INSTAGRAM_POSTS_MAX;
  const publicHref = publicStoreHref(store, "#instagram");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Loja"
        title="Instagram"
        description="Mostre seus melhores posts na sua página do Vitraa. Quem chega pela vitrine vê o seu dia a dia e já pode seguir você."
      >
        {publicHref && (
          <ButtonLink href={publicHref} variant="ghost" target="_blank" className="w-full sm:w-auto">
            Ver na minha página
            <ArrowUpRight />
          </ButtonLink>
        )}
      </BigHeader>

      {notice && (
        <p role="status" className={cn("rounded-[18px] px-4 py-3 text-[14.5px] font-medium", notice.ok ? "bg-mint/10 text-mint" : "bg-sunken text-fg")}>
          {sp.instagram === "conectado" && store.status !== "ACTIVE" ? "Instagram conectado. Os posts aparecem na sua página quando a loja estiver no ar." : notice.text}
        </p>
      )}

      {apiOn && (
        <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-6")} aria-labelledby="ig-conta">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[linear-gradient(45deg,#f9a825,#e1306c_45%,#833ab4)] text-white">
              <InstagramIcon className="size-6" />
            </span>
            <div className="min-w-0">
              <h2 id="ig-conta" className="text-[17px] font-semibold text-ink">
                {connection ? `Conectado como @${connection.username}` : "Conectar sua conta"}
              </h2>
              <p className="mt-0.5 text-[14px] leading-snug text-fg-2">
                {connection
                  ? connection.lastSyncAt
                    ? `Os ${INSTAGRAM_POSTS_MAX} posts mais recentes aparecem sozinhos na sua página. Última atualização: ${connection.lastSyncAt.toLocaleString("pt-BR", { timeZone: storeZone(store.state), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.`
                    : "Buscando os seus posts…"
                  : `Os ${INSTAGRAM_POSTS_MAX} posts mais recentes aparecem sozinhos, sem colar link. Precisa ser conta profissional (Comercial ou Criador de conteúdo).`}
              </p>
              {connection?.lastError && <p className="mt-2 text-[14px] font-medium text-danger">{connection.lastError}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {connection ? (
              <>
                <ActionButton action={syncInstagramNow} variant="secondary" size="md" title="Atualizar agora">
                  <RefreshCw />
                  Atualizar agora
                </ActionButton>
                {connection.lastError && (
                  <a href="/api/instagram/conectar" className={buttonClass("ink")}>
                    Conectar de novo
                  </a>
                )}
                <ActionButton
                  action={disconnectInstagramAccount}
                  confirm="Desconectar o Instagram? Os posts da conta saem da sua página (os links colados abaixo voltam a aparecer)."
                  variant="ghost"
                  size="md"
                  title="Desconectar"
                >
                  <Unplug />
                  Desconectar
                </ActionButton>
              </>
            ) : (
              // link comum (não do Next): a resposta manda o navegador para o Instagram
              <a href="/api/instagram/conectar" className={buttonClass("ink")}>
                <InstagramIcon className="size-[18px]" />
                Conectar Instagram
              </a>
            )}
          </div>
        </section>
      )}

      <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8")} aria-labelledby="ig-links">
        {/* esquerda: como fazer e o campo */}
        <div className="grid content-start gap-5">
          <div>
            <h2 id="ig-links" className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
              {apiOn ? "Ou escolha os posts pelo link" : "Escolha os posts pelo link"}
            </h2>
            <p className="mt-1 text-[14px] leading-snug text-fg-2">
              {connection
                ? "Com a conta conectada, a sua página mostra os posts mais recentes. Estes links ficam guardados e voltam se você desconectar."
                : `Até ${INSTAGRAM_POSTS_MAX} posts ou Reels. Aparecem na sua página do jeito que estão no Instagram.`}
            </p>
          </div>

          <ol className="grid grid-cols-3 gap-2" aria-label="Como pegar o link">
            {STEPS.map((st, i) => (
              <li key={st.text} className="grid justify-items-center gap-2 rounded-[18px] bg-bg px-2 pb-3 pt-3.5 text-center">
                <span className="relative grid size-11 place-items-center rounded-full bg-card text-ink shadow-[0_2px_8px_rgb(30_28_24/.08)]">
                  {st.icon}
                  <b className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-ink text-[11px] font-bold text-on-ink">{i + 1}</b>
                </span>
                <span className="text-[12.5px] font-medium leading-tight text-fg sm:text-[13.5px]">{st.text}</span>
              </li>
            ))}
          </ol>

          <InstagramLinkForm disabled={full} />
        </div>

        {/* direita: as vagas, na ordem da página */}
        <div className="grid content-start gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[15px] font-semibold text-ink">Na sua página</h3>
            <span className="text-[13px] font-medium text-fg-2">
              {links.length} de {INSTAGRAM_POSTS_MAX}
            </span>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:gap-2.5 md:grid-cols-6 lg:grid-cols-3">
            {Array.from({ length: INSTAGRAM_POSTS_MAX }, (_, i) => {
              const p = links[i];
              if (!p)
                return (
                  <li key={`vaga-${i}`}>
                    <label
                      htmlFor={full ? undefined : "ig-link"}
                      className="grid aspect-[3/4] cursor-pointer place-items-center content-center gap-1.5 rounded-[18px] border-2 border-dashed border-line text-fg-3 transition-colors hover:border-fg-3 hover:text-fg-2"
                    >
                      <Plus className="size-5" />
                      <span className="text-[12px] font-medium sm:text-[12.5px]">Vaga {i + 1}</span>
                    </label>
                  </li>
                );
              const kind = isInstagramKind(p.kind) ? p.kind : "p";
              const label = kind === "reel" ? "Reels" : "Post";
              const name = `${label.toLowerCase()} ${i + 1}`;
              return (
                <li key={p.id} className="theme-light relative grid aspect-[3/4] grid-rows-[1fr_auto] overflow-hidden rounded-[18px] bg-[linear-gradient(160deg,#fde7d3,#f9d3e3_55%,#e5dafc)]">
                  <a
                    href={instagramPostUrl(kind, p.shortcode)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Abrir no Instagram"
                    className="grid min-h-0 place-items-center content-center gap-1 overflow-hidden pt-5 text-ink sm:gap-1.5 sm:pt-6"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-card/70 sm:size-11">
                      {kind === "reel" ? <Clapperboard className="size-[18px] sm:size-5" /> : <ImageIcon className="size-[18px] sm:size-5" />}
                    </span>
                    <span className="text-[12.5px] font-semibold sm:text-[13.5px]">{label}</span>
                  </a>
                  <b className="pointer-events-none absolute left-2.5 top-2 text-[13px] font-bold text-ink/70">{i + 1}</b>
                  <ActionButton
                    action={removeInstagramLink.bind(null, p.id)}
                    confirm="Tirar este post da sua página? Ele continua no seu Instagram."
                    title={`Tirar ${name}`}
                    size="xs"
                    className={cn(TILE_BTN, "absolute right-1 top-1 rounded-full bg-card/70 hover:bg-card")}
                  >
                    <Trash2 />
                  </ActionButton>
                  <div className="flex items-center justify-between bg-card/60 px-0.5 py-0.5 backdrop-blur-sm sm:px-1 sm:py-1">
                    <ActionButton action={moveInstagramLink.bind(null, p.id, "up")} title={`Mover ${name} para antes`} size="xs" className={cn(TILE_BTN, i === 0 && "invisible")}>
                      <ArrowLeft />
                    </ActionButton>
                    <ActionButton
                      action={moveInstagramLink.bind(null, p.id, "down")}
                      title={`Mover ${name} para depois`}
                      size="xs"
                      className={cn(TILE_BTN, i === links.length - 1 && "invisible")}
                    >
                      <ArrowRight />
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-[13px] leading-snug text-fg-2">
            {full
              ? `Todas as ${INSTAGRAM_POSTS_MAX} vagas ocupadas. Tire um post para colocar outro.`
              : "A ordem daqui é a ordem da sua página. Use as setas para trocar de lugar."}
          </p>
        </div>
      </section>
    </div>
  );
}
