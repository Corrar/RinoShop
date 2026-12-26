"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, LayoutGrid, Menu, Plus, X } from "lucide-react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { holdBack, isNavigationClick, linkOverSheet, releaseSheetEntry } from "@/lib/sheet-history";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";

export type ShellNavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  /** marca ativo apenas quando o caminho é exatamente igual */
  exact?: boolean;
  badge?: string | number;
  /** frase curta do que tem ali (folha "Mais" do celular e dica no computador) */
  hint?: string;
};

export type ShellNavGroup = { title?: string; items: ShellNavItem[] };

/**
 * Layout de painel (referência fivebot): barra lateral cinza à esquerda,
 * conteúdo em um "palco" arredondado. No celular vira barra superior + gaveta.
 */
export type ShellAction = {
  href: string;
  label: string;
  description?: string;
  icon: ReactNode;
  /** abre em outra aba (ex.: ver a loja no app) */
  external?: boolean;
};

/**
 * Layout de painel (referência fivebot): barra lateral cinza à esquerda,
 * conteúdo em um "palco" arredondado. No celular: topo com a identidade, barra
 * inferior no estilo PicPay (botão central elevado para criar) e o "Mais" como
 * folha que sobe de baixo, com tudo em blocos fáceis de tocar.
 */
export function AppShell({
  groups,
  footer,
  logoSuffix,
  logoHref = "/",
  top,
  tabs,
  create,
  mobileTop,
  moreTitle = "Menu",
  leave,
  hero,
  children,
}: {
  groups: ShellNavGroup[];
  footer?: ReactNode;
  logoSuffix?: string;
  logoHref?: string;
  /** bloco logo abaixo da marca (ex.: cartão da loja com o status) — sidebar e gaveta */
  top?: ReactNode;
  /** abas fixas no rodapé do celular (depois delas vem "Mais", que abre o menu completo) */
  tabs?: ShellNavItem[];
  /** botão central da barra do celular: atalhos para criar (novo produto, cupom…) */
  create?: { label: string; title: string; items: ShellAction[] };
  /** topo do celular no lugar da marca (ex.: logo e status da loja) */
  mobileTop?: ReactNode;
  /** título da folha "Mais" do celular */
  moreTitle?: string;
  /** saída do painel para o app: primeiro cartão da folha "Mais" do celular */
  leave?: ShellAction;
  /** foto larga atrás do topo da primeira página (o endereço de `logoHref`), com o texto claro por cima */
  hero?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ at: string; kind: "more" | "create" } | null>(null);
  // trocou de página: a folha fecha de vez. Só comparar o endereço a deixava guardada, e ela abria
  // sozinha na volta para a página em que tinha sido aberta
  if (sheet && sheet.at !== pathname) setSheet(null);
  const openKind = sheet?.at === pathname ? sheet.kind : null;
  const open = openKind === "more";
  const creating = openKind === "create";
  const toggle = (kind: "more" | "create") => setSheet(openKind === kind ? null : { at: pathname, kind });
  const close = () => setSheet(null);

  const onHero = Boolean(hero) && pathname === logoHref;
  // rolou: o topo do celular vira vidro (e, na página com foto, o texto volta a ser escuro)
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 12);
    const first = setTimeout(read, 0);
    window.addEventListener("scroll", read, { passive: true });
    return () => {
      clearTimeout(first);
      window.removeEventListener("scroll", read);
    };
  }, []);

  // com uma folha aberta: o Voltar do Android fecha a folha em vez de sair da página, o link desta
  // mesma página só fecha, e a página nova entra no lugar da folha no histórico
  const root = useRef<HTMLDivElement>(null);
  const entry = useRef(0);
  const leaving = useRef(false);
  const sheetOpen = openKind != null;
  useEffect(() => {
    if (!sheetOpen) {
      // fechou pelo X, no fundo ou no Esc (o Voltar e a troca de página já tiraram a entrada)
      if (entry.current) releaseSheetEntry(window.history, entry.current, { navigating: leaving.current });
      entry.current = 0;
      leaving.current = false;
      return;
    }
    const stop = holdBack(entry, () => setSheet(null));
    const box = root.current;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (!a || !isNavigationClick(e, a, window.location.origin)) return;
      e.preventDefault(); // o <Link> respeita e não navega: a troca é por aqui
      const { closes, go } = linkOverSheet(a.href, window.location);
      if (go) {
        leaving.current = true;
        router.replace(go);
      }
      if (closes) setSheet(null);
    };
    // no bloco, e não no onClickCapture do React (que ouve no documento): a pergunta de
    // "alterações não salvas" vem antes
    box?.addEventListener("click", onClick, true);
    return () => {
      stop();
      box?.removeEventListener("click", onClick, true);
    };
  }, [sheetOpen, router]);

  const drawerRef = useRef<HTMLElement>(null);
  const createRef = useRef<HTMLElement>(null);
  const locksPage = Boolean(tabs);
  // folha aberta: foco no primeiro item, Esc fecha e devolve o foco para quem abriu; a página não rola por trás
  useEffect(() => {
    if (!openKind) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = openKind === "create" ? createRef.current : drawerRef.current;
    panel?.querySelector<HTMLElement>("a[href], button")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet(null);
    };
    document.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = html.style.overflow;
    if (locksPage) html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
      opener?.focus?.({ preventScroll: true });
    };
  }, [openKind, locksPage]);
  const isActive = (it: ShellNavItem) =>
    it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");

  // "Mais" ganha um pontinho quando algo fora das abas pede atenção (avaliação, pagamento…)
  const tabHrefs = new Set(tabs?.map((t) => t.href));
  const moreAlert = groups.some((g) => g.items.some((it) => !tabHrefs.has(it.href) && it.badge != null && it.badge !== 0));

  const nav = (
    <nav className="grid gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid gap-0.5">
          {g.title && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-[.09em] text-fg-3">{g.title}</div>}
          {g.items.map((it) => {
            const active = isActive(it);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? "page" : undefined}
                title={it.hint}
                className={cn(
                  "group flex h-10 items-center gap-3 rounded-[12px] px-3 text-[14px] transition-colors [&_svg]:size-[18px] [&_svg]:shrink-0",
                  active ? "bg-card font-semibold text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)]" : "text-fg hover:bg-hover hover:text-ink",
                )}
              >
                <span className={cn(active ? "text-brand" : "text-fg-2 group-hover:text-ink")}>{it.icon}</span>
                <span className="truncate">{it.label}</span>
                {it.badge != null && it.badge !== 0 && (
                  <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold tabular-nums leading-none text-white">
                    {it.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  /* celular com abas: o "Mais" lista o que não está na barra de baixo, em cartões
     agrupados, cada item com uma frase curta do que tem ali */
  const moreGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((it) => !tabHrefs.has(it.href)) }))
    .filter((g) => g.items.length > 0);
  const tiles = (
    <nav className="grid gap-5" aria-label="Menu completo">
      {moreGroups.map((g, gi) => (
        <section key={gi} className="grid gap-2">
          {g.title && <h3 className="px-1 text-[12px] font-semibold uppercase tracking-[.08em] text-fg-3">{g.title}</h3>}
          <ul className="overflow-hidden rounded-[22px] bg-card shadow-[0_1px_2px_rgb(0_0_0/.05)]">
            {g.items.map((it, i) => {
              const active = isActive(it);
              const alert = it.badge != null && it.badge !== 0;
              return (
                <li key={it.href} className={cn(i > 0 && "border-t border-line")}>
                  <Link
                    href={it.href}
                    aria-current={active ? "page" : undefined}
                    className="flex min-h-[68px] items-center gap-3.5 px-4 py-3 transition-colors active:bg-hover [&_svg]:size-[20px]"
                  >
                    <span
                      className={cn(
                        "grid size-11 shrink-0 place-items-center rounded-full",
                        active ? "bg-ink text-on-ink" : alert ? "bg-brand/10 text-brand" : "bg-sunken text-ink",
                      )}
                    >
                      {it.icon}
                    </span>
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <b className="truncate text-[15px] font-semibold leading-tight text-ink">{it.label}</b>
                      {it.hint && <small className="text-[12.5px] leading-snug text-fg-2">{it.hint}</small>}
                    </span>
                    {alert ? (
                      <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-brand px-2 text-[12px] font-bold tabular-nums leading-none text-white">
                        {it.badge}
                      </span>
                    ) : (
                      <ChevronRight className="!size-[18px] shrink-0 text-fg-3" aria-hidden />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );

  // a gota de vidro anda entre as abas; com o "Criar" aberto, nenhuma está escolhida
  const activeTab = open ? "mais" : creating ? null : (tabs?.find(isActive)?.href ?? null);
  const { track: barTrack, pill: barPill, lens: barLens, handlers: barHandlers } = useGlassPill<HTMLDivElement>(activeTab);

  // barra: metade das abas à esquerda do botão central, o resto e "Mais" à direita
  const all = tabs ?? [];
  const leftCount = create ? Math.ceil((all.length + 1) / 2) : all.length;
  const tabLink = (it: ShellNavItem) => {
    const active = activeTab === it.href;
    return (
      <Link
        key={it.href}
        href={it.href}
        draggable={false}
        data-glass={it.href}
        data-on={active}
        aria-current={active ? "page" : undefined}
        className={cn(
          TAB,
        )}
      >
        <TabIcon badge={it.badge}>
          {it.icon}
        </TabIcon>
        <span className="truncate">{it.label}</span>
      </Link>
    );
  };

  return (
    <div ref={root} className="relative isolate min-h-dvh bg-bg">
      {onHero && <div className="absolute inset-x-0 top-0 -z-10 lg:left-[240px]">{hero}</div>}
      <a
        href="#conteudo"
        className="sr-only z-[60] rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-on-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Pular para o conteúdo
      </a>
      {/* topo mobile */}
      <div
        className={cn(
          "sticky top-0 z-40 flex h-14 items-center justify-between gap-3 px-4 transition-[background-color,box-shadow] duration-200 lg:hidden",
          scrolled
            ? "glass-bar"
            : onHero
              ? "on-photo"
              : "bg-bg",
        )}
      >
        {tabs && mobileTop ? mobileTop : <Logo href={logoHref} suffix={logoSuffix} />}
        <button
          onClick={() => toggle("more")}
          className={cn("grid size-10 place-items-center rounded-full text-fg-2 hover:bg-hover", tabs && "hidden")}
          aria-label="Abrir menu"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {/* gaveta mobile: sempre montada, desliza para dentro e para fora (fechada fica inerte).
          Com abas, vira uma folha que sobe de baixo (o "Mais") */}
      <div className={cn("fixed inset-0 z-[45] lg:hidden", !open && "pointer-events-none")} inert={!open} aria-hidden={!open}>
        <div
          onClick={close}
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity duration-200 ease-out",
            open ? "opacity-100" : "opacity-0",
          )}
        />
        {tabs ? (
          <aside
            ref={drawerRef}
            aria-label="Menu"
            className={cn(
              "absolute inset-x-0 bottom-0 flex max-h-[calc(100dvh-56px)] flex-col gap-5 overflow-y-auto overscroll-contain rounded-t-[28px] bg-bg px-4 pt-2",
              "pb-[calc(88px+env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgb(0_0_0/.14)]",
              "transition-transform duration-[320ms] ease-[cubic-bezier(.22,1,.36,1)]",
              open ? "translate-y-0" : "translate-y-full shadow-none",
            )}
          >
            <span aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-line-2" />
            {/* a loja já aparece no topo da tela: aqui só o título */}
            {mobileTop ? (
              <div className="-mb-1 flex items-center justify-between gap-3 px-1">
                <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">{moreTitle}</h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Fechar menu"
                  className="grid size-10 place-items-center rounded-full bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)] active:scale-95"
                >
                  <X className="size-[18px]" />
                </button>
              </div>
            ) : (
              top
            )}
            {leave && (
              <Link
                href={leave.href}
                className="flex min-h-[68px] shrink-0 items-center gap-3.5 rounded-[22px] bg-ink px-4 py-3 text-on-ink transition-transform active:scale-[.98] [&_svg]:size-[20px]"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-on-ink/15">{leave.icon}</span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <b className="text-[15px] font-semibold leading-tight">{leave.label}</b>
                  {leave.description && <small className="text-[12.5px] leading-snug opacity-75">{leave.description}</small>}
                </span>
                <ChevronRight className="!size-[18px] shrink-0 opacity-70" aria-hidden />
              </Link>
            )}
            {tiles}
            {/* conta e ajuda no mesmo cartão branco dos grupos acima */}
            {footer && (
              <section className="grid gap-2">
                <h3 className="px-1 text-[12px] font-semibold uppercase tracking-[.08em] text-fg-3">Conta</h3>
                <div className="rounded-[22px] bg-card px-2 py-2 shadow-[0_1px_2px_rgb(0_0_0/.05)] [&>div]:border-t-0 [&>div]:pt-0">{footer}</div>
              </section>
            )}
          </aside>
        ) : (
          <aside
            ref={drawerRef}
            aria-label="Menu"
            className={cn(
              "absolute inset-y-0 left-0 flex w-[280px] flex-col gap-6 overflow-y-auto bg-side px-3 pb-4 pt-20 shadow-[8px_0_24px_rgb(0_0_0/.08)]",
              "transition-transform duration-[260ms] ease-[cubic-bezier(.22,1,.36,1)]",
              open ? "translate-x-0" : "-translate-x-full shadow-none",
            )}
          >
            {top}
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </aside>
        )}
      </div>

      {/* folha "Criar" do botão central */}
      {tabs && create && (
        <div className={cn("fixed inset-0 z-[45] lg:hidden", !creating && "pointer-events-none")} inert={!creating} aria-hidden={!creating}>
          <div
            onClick={close}
            className={cn("absolute inset-0 bg-black/40 transition-opacity duration-200 ease-out", creating ? "opacity-100" : "opacity-0")}
          />
          <section
            ref={createRef}
            aria-label={create.title}
            className={cn(
              "absolute inset-x-0 bottom-0 grid gap-4 rounded-t-[28px] bg-bg px-4 pt-2",
              "pb-[calc(96px+env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgb(0_0_0/.14)]",
              "transition-transform duration-[320ms] ease-[cubic-bezier(.22,1,.36,1)]",
              creating ? "translate-y-0" : "translate-y-full shadow-none",
            )}
          >
            <span aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-line-2" />
            <h2 className="px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">{create.title}</h2>
            <ul className="grid grid-cols-2 gap-2.5">
              {create.items.map((a) => (
                <li key={a.href}>
                  <Link
                    href={a.href}
                    target={a.external ? "_blank" : undefined}
                    onClick={close}
                    className="flex h-full flex-col gap-3 rounded-[22px] bg-card p-4 shadow-[0_1px_2px_rgb(0_0_0/.05)] transition-transform active:scale-[.97] [&_svg]:size-[20px]"
                  >
                    <span className="grid size-11 place-items-center rounded-full bg-brand/10 text-brand">{a.icon}</span>
                    <span className="grid gap-0.5">
                      <b className="text-[15px] font-semibold leading-tight text-ink">{a.label}</b>
                      {a.description && <small className="text-[12.5px] leading-snug text-fg-2">{a.description}</small>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* com uma folha aberta, o Tab não vai para a página de trás */}
      <div className="flex min-h-dvh overflow-clip" inert={openKind != null}>
        {/* sidebar desktop */}
        <aside className="hidden w-[240px] shrink-0 bg-side lg:block">
          <div className="sticky top-0 flex max-h-dvh flex-col gap-6 overflow-y-auto px-3 py-5 [scrollbar-width:thin]">
            <div className="px-2">
              <Logo href={logoHref} suffix={logoSuffix} compact />
            </div>
            {top}
            {nav}
            {footer && <div className="mt-auto">{footer}</div>}
          </div>
        </aside>

        <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 overflow-x-clip outline-none">
          <div
            className={cn(
              "mx-auto w-full max-w-[1180px] px-4 pt-4 sm:px-6 sm:pt-6 lg:px-10 lg:py-10",
              tabs ? "pb-[calc(96px+env(safe-area-inset-bottom))]" : "pb-6",
            )}
          >
            {children}
          </div>
        </main>
      </div>

      {tabs && (
        // barra flutuante: cartão arredondado solto da borda, com o botão de criar no meio
        <nav
          className="pointer-events-none fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(10px,env(safe-area-inset-bottom))] lg:hidden"
          aria-label="Navegação do painel"
        >
          <div className="glass pointer-events-auto mx-auto h-[66px] max-w-[520px] rounded-full">
            <div ref={barTrack} className="glass-track flex h-full items-stretch gap-0.5 rounded-full p-1" {...barHandlers}>
              <GlassPill pill={barPill} lens={barLens} />
              {all.slice(0, leftCount).map(tabLink)}
              {create && (
                <div className="relative z-10 flex flex-1 items-center justify-center">
                  <button
                    type="button"
                    onClick={() => toggle("create")}
                    aria-expanded={creating}
                    aria-label={creating ? "Fechar atalhos" : `${create.label}: ${create.title}`}
                    title={create.label}
                    className={cn(
                      "grid size-[50px] place-items-center rounded-full transition-[transform,background-color] duration-200 active:scale-95",
                      creating ? "bg-ink text-on-ink" : "bg-brand text-white shadow-[0_8px_16px_-6px_rgb(235_59_37/.55)]",
                    )}
                  >
                    <Plus className={cn("size-6 transition-transform duration-300 ease-[cubic-bezier(.34,1.56,.64,1)]", creating && "rotate-45")} strokeWidth={2.5} />
                  </button>
                </div>
              )}
              {all.slice(leftCount).map(tabLink)}
              <button
                type="button"
                onClick={() => toggle("more")}
                data-glass="mais"
                data-on={open}
                aria-expanded={open}
                aria-label={moreAlert ? "Mais (há itens pedindo atenção)" : "Mais"}
                className={cn(
                  TAB,
                )}
              >
                <TabIcon dot={moreAlert && !open}>
                  {open ? <X /> : <LayoutGrid />}
                </TabIcon>
                Mais
              </button>
            </div>
          </div>
        </nav>
      )}
    </div>
  );
}

/** aba da barra do celular: a pílula de vidro cobre o ícone e o nome */
const TAB =
  "relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-full text-[11px] font-semibold leading-none text-ink [&_svg]:size-[22px] [&_svg]:transition-colors [&[data-on=true]_svg]:text-[var(--glass-accent)]";

/** Ícone de uma aba da barra do celular, com contador ou ponto quando algo pede atenção */
function TabIcon({ badge, dot, children }: { badge?: string | number; dot?: boolean; children: ReactNode }) {
  return (
    <span className="relative grid h-[28px] w-[44px] place-items-center">
      {children}
      {badge != null && badge !== 0 && (
        <span className="absolute -right-1 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[10.5px] font-bold tabular-nums leading-none text-white ring-2 ring-card">
          {badge}
        </span>
      )}
      {dot && <span aria-hidden className="absolute right-1.5 top-0 size-2.5 rounded-full bg-brand ring-2 ring-card" />}
    </span>
  );
}

/** Rodapé com o usuário (nome + atalho da conta) e, opcional, uma ação à direita (ex.: sair) */
export function ShellUser({
  name,
  subtitle,
  href,
  trailing,
}: {
  name: string;
  subtitle: string;
  href?: string;
  trailing?: ReactNode;
}) {
  const content = (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold text-on-ink">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="grid min-w-0 leading-tight">
        <b className="truncate text-[13px] font-semibold text-ink">{name}</b>
        <small className="truncate text-[11.5px] text-fg-2">{subtitle}</small>
      </span>
    </>
  );
  const box = "flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] px-2 py-2 transition-colors";
  return (
    <div className="flex items-center gap-1">
      {href ? (
        <Link href={href} className={cn(box, "hover:bg-hover")}>
          {content}
        </Link>
      ) : (
        <div className={box}>{content}</div>
      )}
      {trailing}
    </div>
  );
}
