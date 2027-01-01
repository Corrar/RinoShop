"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, LayoutGrid, Menu, Plus, X } from "lucide-react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { lockPage } from "@/lib/page-lock";
import { cn, initials } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";

/** número de aviso: o vermelho mais escuro, para o branco pequeno ficar legível */
const BADGE = "bg-[#c8371f] grid place-items-center rounded-full font-bold tabular-nums leading-none text-white";

export type ShellNavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  /** marca ativo apenas quando o caminho é exatamente igual */
  exact?: boolean;
  badge?: string | number;
  /** estado curto à direita: "Desligada", "1 ativo" */
  note?: string;
  /** frase curta do que tem ali (dica no computador) */
  hint?: string;
};

/** `look`: "grid" = a grade do alto do Mais; "later" = recolhido atrás do título. Sem ele, linhas baixas */
export type ShellNavGroup = { title?: string; look?: "grid" | "later"; items: ShellNavItem[] };

export type ShellAction = {
  href: string;
  label: string;
  icon: ReactNode;
  /** abre em outra aba (ex.: ver a loja no app) */
  external?: boolean;
};

/**
 * Layout de painel (referência fivebot): barra lateral cinza à esquerda,
 * conteúdo em um "palco" arredondado. No celular: topo com a identidade, barra
 * inferior no estilo PicPay (botão central elevado para criar) e o "Mais" como
 * folha que sobe de baixo: a grade do que mais se usa e o resto em linhas baixas.
 */
export function AppShell({
  groups,
  footer,
  phoneFooter,
  logoSuffix,
  logoHref = "/",
  top,
  tabs,
  create,
  mobileTop,
  moreTitle = "Menu",
  hero,
  children,
}: {
  groups: ShellNavGroup[];
  footer?: ReactNode;
  /** fim da folha "Mais" do celular, quando é diferente do rodapé do computador */
  phoneFooter?: ReactNode;
  logoSuffix?: string;
  logoHref?: string;
  /** bloco logo abaixo da marca (ex.: cartão da loja com o status) — sidebar e gaveta */
  top?: ReactNode;
  /** abas fixas no rodapé do celular (depois delas vem "Mais", que abre o menu completo) */
  tabs?: ShellNavItem[];
  /** botão central da barra do celular: atalhos para criar (novo produto, cupom…) */
  create?: { label: string; title: string; items: ShellAction[]; /** linha discreta embaixo das ações */ help?: ShellAction };
  /** topo do celular no lugar da marca (ex.: logo e status da loja) */
  mobileTop?: ReactNode;
  /** título da folha "Mais" do celular */
  moreTitle?: string;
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
  useBackToClose(openKind != null, close, { links: { box: root, visit: (to) => router.replace(to) } });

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
    const unlock = locksPage ? lockPage() : undefined;
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock?.();
      opener?.focus?.({ preventScroll: true });
    };
  }, [openKind, locksPage]);
  const isActive = (it: ShellNavItem) =>
    it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");

  // "Mais" ganha um pontinho quando algo fora das abas pede atenção (avaliação, pagamento…)
  const tabHrefs = new Set(tabs?.map((t) => t.href));
  const moreAlert = groups.some((g) => g.items.some((it) => !tabHrefs.has(it.href) && it.badge != null && it.badge !== 0));

  // "Ver tudo": recolhido, menos quando a página aberta mora ali
  const [later, setLater] = useState(false);
  const laterOpen = (g: ShellNavGroup) => g.look !== "later" || later || g.items.some(isActive);
  const laterButton = (g: ShellNavGroup, className: string) => (
    <button type="button" onClick={() => setLater(!laterOpen(g))} aria-expanded={laterOpen(g)} className={className}>
      <ChevronDown className={cn("text-fg-3 transition-transform duration-200", laterOpen(g) && "rotate-180")} aria-hidden />
      <span>{g.title}</span>
      <span className="ml-auto pl-3 text-[13px] font-normal tabular-nums text-fg-2" aria-hidden>{g.items.length}</span>
    </button>
  );
  const alerts = (it: ShellNavItem) => it.badge != null && it.badge !== 0;
  /** à direita do nome: o número que pede atenção ou o estado curto */
  const tail = (it: ShellNavItem) =>
    alerts(it) ? (
      <span className={cn(BADGE, "ml-auto h-5 min-w-5 shrink-0 px-1.5 text-[11px]")}>{it.badge}</span>
    ) : it.note ? (
      <span className="ml-auto shrink-0 pl-2 text-[12.5px] font-normal text-fg-2">{it.note}</span>
    ) : null;

  const nav = (
    <nav className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {groups.map((g, gi) => (
        <div key={gi} className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
          {g.look === "later"
            ? laterButton(g, "flex h-10 items-center gap-3 rounded-[12px] px-3 text-left text-[14px] text-fg transition-colors hover:bg-hover hover:text-ink [&_svg]:size-[18px]")
            : g.title && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-[.09em] text-fg-3">{g.title}</div>}
          {laterOpen(g) && g.items.map((it) => {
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
                {tail(it)}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  /* celular com abas: o "Mais" lista o que não está na barra de baixo */
  const moreGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((it) => !tabHrefs.has(it.href)) }))
    .filter((g) => g.items.length > 0);
  const CARD = "overflow-hidden rounded-[20px] bg-card shadow-[0_1px_2px_rgb(0_0_0/.05)]";
  const tiles = (
    <nav className="grid gap-4" aria-label="Menu completo">
      {moreGroups.map((g, gi) =>
        g.look === "grid" ? (
          <ul key={gi} className="grid grid-cols-3 gap-2">
            {g.items.map((it) => {
              const active = isActive(it);
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    aria-current={active ? "page" : undefined}
                    className="relative flex h-[78px] flex-col items-center justify-center gap-1.5 rounded-[20px] bg-card px-1 text-ink shadow-[0_1px_2px_rgb(0_0_0/.05)] transition-transform active:scale-[.97] [&_svg]:size-[22px]"
                  >
                    <span className={cn(active && "text-brand")} aria-hidden>{it.icon}</span>
                    <span className="max-w-full truncate text-[12.5px] font-semibold leading-[1.3]">{it.label}</span>
                    {alerts(it) && <span className={cn(BADGE, "absolute right-2 top-2 h-5 min-w-5 px-1.5 text-[11px]")}>{it.badge}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <section key={gi} className="grid gap-1.5">
            {g.look !== "later" && g.title && <h3 className="px-1 text-[13px] font-medium text-fg-2">{g.title}</h3>}
            <div className={CARD}>
              {g.look === "later" && laterButton(g, "flex h-[46px] w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-ink active:bg-hover [&_svg]:size-[19px]")}
              {laterOpen(g) && (
                <ul>
                  {g.items.map((it, i) => {
                    const active = isActive(it);
                    return (
                      <li key={it.href} className={cn((i > 0 || g.look === "later") && "border-t border-line")}>
                        <Link
                          href={it.href}
                          aria-current={active ? "page" : undefined}
                          className="flex h-[46px] items-center gap-3 px-4 text-[15px] font-medium text-ink transition-colors active:bg-hover [&_svg]:size-[19px]"
                        >
                          <span className={cn("shrink-0", active ? "text-brand" : "text-fg-2")} aria-hidden>{it.icon}</span>
                          <span className="truncate">{it.label}</span>
                          {tail(it)}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        ),
      )}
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
        onClick={(e) => {
          // sem mudar o endereço: o # criava uma parada a mais no Voltar
          e.preventDefault();
          document.getElementById("conteudo")?.focus();
        }}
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
          className={cn("grid size-11 place-items-center rounded-full text-fg-2 hover:bg-hover", tabs && "hidden")}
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
              "absolute inset-x-0 bottom-0 flex max-h-[calc(100dvh-56px)] flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-[28px] bg-bg px-4 pt-2",
              "pb-[calc(88px+env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgb(0_0_0/.14)]",
              "transition-transform duration-[320ms] ease-[cubic-bezier(.22,1,.36,1)]",
              open ? "translate-y-0" : "translate-y-full shadow-none",
            )}
          >
            <span aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-line-2" />
            {/* a loja já aparece no topo da tela: aqui só o título */}
            {mobileTop ? (
              <div className="-my-1 flex items-center justify-between gap-3 px-1">
                <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">{moreTitle}</h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Fechar menu"
                  className="grid size-11 place-items-center rounded-full bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)] active:scale-95"
                >
                  <X className="size-[18px]" />
                </button>
              </div>
            ) : (
              top
            )}
            {tiles}
            {/* conta, ajuda e sair: discretos, no fim */}
            {(phoneFooter ?? footer) && (
              <section aria-label="Conta" className={cn(CARD, "shrink-0 p-2 [&>div]:border-t-0 [&>div]:pt-0")}>{phoneFooter ?? footer}</section>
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
            role="dialog"
            aria-modal={creating || undefined}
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
            {/* a mais usada primeiro; número ímpar: ela ocupa a linha toda */}
            <ul className="grid grid-cols-2 gap-2">
              {create.items.map((a, i) => {
                const wide = i === 0 && create.items.length % 2 === 1;
                return (
                  <li key={a.href} className={cn(wide && "col-span-2")}>
                    <Link
                      href={a.href}
                      target={a.external ? "_blank" : undefined}
                      onClick={close}
                      className="flex h-[60px] items-center gap-3 rounded-[20px] bg-card px-4 shadow-[0_1px_2px_rgb(0_0_0/.05)] transition-transform active:scale-[.97] [&_svg]:size-[21px]"
                    >
                      <span className={cn("shrink-0", i === 0 ? "text-brand" : "text-fg-2")} aria-hidden>{a.icon}</span>
                      <b className="text-[14.5px] font-semibold leading-tight text-ink">{a.label}</b>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {create.help && (
              <Link href={create.help.href} onClick={close} className="-my-1.5 flex h-11 items-center justify-center gap-2 text-[13.5px] font-medium text-fg-2 [&_svg]:size-4">
                <span aria-hidden>{create.help.icon}</span>
                {create.help.label}
              </Link>
            )}
            {/* o botão de fechar da barra fica fora da janela: o leitor de tela precisa de um aqui dentro */}
            <button type="button" onClick={close} className="sr-only">
              Fechar
            </button>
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
          data-abas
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
        <span className={cn(BADGE, "absolute -right-1 -top-1.5 h-[18px] min-w-[18px] px-1 text-[10.5px] ring-2 ring-card")}>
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
        {initials(name)[0]}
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
