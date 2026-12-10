import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, Lock, LogOut, Shield, Smartphone, Star, Store, UserRound } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { date, relative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { logout } from "@/app/(auth)/actions";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Emoji } from "@/components/brand/emoji";
import { Avatar } from "@/components/site/user-menu";
import { InstallCard } from "@/components/pwa/install-card";
import { AccountForm, PasswordForm } from "./profile-forms";

export const metadata: Metadata = { title: "Meu perfil" };

const ROLE: Record<string, { label: string; cls: string } | undefined> = {
  MERCHANT: { label: "Lojista", cls: "bg-[#F3ECFD] text-lavender" },
  ADMIN: { label: "Admin", cls: "bg-coral-soft text-coral" },
};

/* --------------------------------- linhas --------------------------------- */

const rowBase =
  "flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-sunken active:bg-raised";

function RowIcon({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "coral" }) {
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[20px]",
        tone === "coral" ? "bg-coral-soft text-coral" : "bg-sunken text-ink",
      )}
    >
      {children}
    </span>
  );
}

function RowText({ title, hint, danger }: { title: string; hint?: string; danger?: boolean }) {
  return (
    <span className="grid min-w-0 flex-1 leading-tight">
      <span className={cn("text-[15px] font-medium", danger ? "text-coral" : "text-ink")}>{title}</span>
      {hint && <span className="mt-0.5 truncate text-[13px] text-fg-2">{hint}</span>}
    </span>
  );
}

/** Linha que abre um painel (sem JS: <details>) */
function PanelRow({
  id,
  icon,
  title,
  hint,
  open,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  hint?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details id={id} open={open} className="group scroll-mt-24">
      <summary className={cn(rowBase, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
        <RowIcon>{icon}</RowIcon>
        <RowText title={title} hint={hint} />
        <ChevronRight className="size-5 shrink-0 text-fg-3 transition-transform duration-200 group-open:rotate-90" />
      </summary>
      <div className="px-4 pb-5 pt-1 sm:pl-[70px]">{children}</div>
    </details>
  );
}

function LinkRow({ href, icon, title, hint }: { href: string; icon: ReactNode; title: string; hint?: string }) {
  return (
    <Link href={href} className={rowBase}>
      <RowIcon>{icon}</RowIcon>
      <RowText title={title} hint={hint} />
      <ChevronRight className="size-5 shrink-0 text-fg-3" />
    </Link>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2 px-1 text-[13px] font-medium text-fg-2">{title}</h2>
      <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float">{children}</div>
    </section>
  );
}

/* ---------------------------------- página --------------------------------- */

export default async function ProfilePage(props: PageProps<"/perfil">) {
  const user = await requireUser(undefined, "/perfil");
  const sp = await props.searchParams;
  const secao = typeof sp.secao === "string" ? sp.secao : null;

  const [favorites, reviewCount, orderCount, reviews] = await Promise.all([
    db.favorite.count({ where: { userId: user.id } }),
    db.review.count({ where: { userId: user.id } }),
    db.order.count({ where: { userId: user.id } }),
    db.review.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        rating: true,
        comment: true,
        reply: true,
        createdAt: true,
        store: { select: { name: true, slug: true, logoUrl: true, brandColor: true } },
      },
    }),
  ]);

  const role = ROLE[user.role];
  const isMerchant = user.role === "MERCHANT";
  const isAdmin = user.role === "ADMIN";

  const shortcuts: { href: string; emoji: string; label: string }[] = [
    { href: "/favoritos", emoji: "❤️", label: "Favoritos" },
    { href: "/cupons", emoji: "🎟️", label: "Cupons" },
    { href: "/pedidos", emoji: "🧾", label: "Pedidos" },
    isAdmin
      ? { href: "/admin", emoji: "💼", label: "Admin" }
      : isMerchant
        ? { href: "/painel", emoji: "🏪", label: "Minha loja" }
        : { href: "/cadastro/empresa", emoji: "🏪", label: "Minha loja" },
  ];

  const stats = [
    { n: favorites, label: favorites === 1 ? "favorita" : "favoritas", href: "/favoritos" },
    { n: reviewCount, label: reviewCount === 1 ? "avaliação" : "avaliações", href: "/perfil?secao=avaliacoes#avaliacoes" },
    { n: orderCount, label: orderCount === 1 ? "pedido" : "pedidos", href: "/pedidos" },
  ];

  return (
    <div className="mx-auto max-w-[760px] px-4 pb-10 sm:px-6">
      {/* cabeçalho: avatar, nome, e-mail, desde quando */}
      <header className="flex items-center gap-4 pt-5 md:pt-10">
        <Avatar name={user.name} className="size-[72px] text-[30px] font-bold md:size-20 md:text-[34px]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="truncate text-[22px] font-bold leading-tight text-ink md:text-[26px]">{user.name}</h1>
            {role && (
              <span className={cn("rounded-[4px] px-1.5 py-[3px] text-[12px] font-semibold leading-none", role.cls)}>
                {role.label}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[14px] text-fg-2">{user.email}</p>
          <p className="mt-0.5 text-[12.5px] text-fg-3">
            No RinoShop desde {date(user.createdAt, { month: "long", year: "numeric" })}
          </p>
        </div>
      </header>

      {/* números */}
      <div className="mt-6 grid grid-cols-3 divide-x divide-line rounded-[20px] bg-card py-3.5 shadow-float">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="grid justify-items-center px-2 text-center transition-opacity active:opacity-70">
            <b className="text-[20px] font-bold leading-tight text-ink tabular-nums">{s.n}</b>
            <span className="text-[12.5px] text-fg-2">{s.label}</span>
          </Link>
        ))}
      </div>

      {/* atalhos com ícones 3D */}
      <nav aria-label="Atalhos" className="mt-4 grid grid-cols-4 gap-2 sm:gap-3">
        {shortcuts.map((s) => (
          <Link
            key={s.href}
            href={s.href}
            className="group flex aspect-square flex-col items-center justify-center gap-1.5 rounded-[20px] bg-card px-1 shadow-float transition-[box-shadow,transform] duration-200 hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)] active:scale-95 motion-reduce:active:scale-100 sm:aspect-auto sm:h-[108px]"
          >
            <Emoji char={s.emoji} className="text-[32px] drop-shadow-[0_6px_6px_rgb(0_0_0/.12)] transition-transform duration-300 ease-spring group-hover:-rotate-6 group-hover:scale-110 sm:text-[38px]" />
            <span className="text-[12px] font-medium text-ink sm:text-[13px]">{s.label}</span>
          </Link>
        ))}
      </nav>

      {/* instalar o app (some se já estiver instalado ou o navegador não permitir) */}
      <InstallCard dismissible={false} className="mt-4" />

      <Group title="Conta">
        <PanelRow
          id="dados"
          icon={<UserRound />}
          title="Dados da conta"
          hint="Nome, e-mail e WhatsApp"
          open={secao === "dados"}
        >
          <AccountForm name={user.name} email={user.email} phone={user.phone} />
        </PanelRow>
        <PanelRow id="senha" icon={<Lock />} title="Senha e segurança" hint="Altere sua senha de acesso" open={secao === "senha"}>
          <PasswordForm />
        </PanelRow>
        <PanelRow
          id="avaliacoes"
          icon={<Star />}
          title="Minhas avaliações"
          hint={reviewCount ? `${reviewCount} ${reviewCount === 1 ? "avaliação" : "avaliações"} de lojas` : "Você ainda não avaliou lojas"}
          open={secao === "avaliacoes"}
        >
          {reviews.length === 0 ? (
            <p className="rounded-[14px] bg-sunken px-4 py-5 text-center text-[14px] text-fg-2">
              Depois de comprar, conte como foi na página da loja — sua avaliação ajuda a cidade toda.
            </p>
          ) : (
            <ul className="grid gap-3">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-[10px] border border-line-2 p-3.5">
                  <Link href={`/loja/${r.store.slug}#avaliacoes`} className="flex items-center gap-2.5">
                    <StoreLogo name={r.store.name} logoUrl={r.store.logoUrl} color={r.store.brandColor} size={32} />
                    <span className="grid min-w-0 flex-1 leading-tight">
                      <b className="truncate text-[14px] font-medium text-ink">{r.store.name}</b>
                      <span className="text-[12px] text-fg-3">{relative(r.createdAt)}</span>
                    </span>
                    <span className="flex shrink-0 gap-px" aria-label={`${r.rating} de 5 estrelas`}>
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Star
                          key={i}
                          className={cn("size-4", i <= r.rating ? "fill-amber text-amber" : "fill-raised text-raised")}
                          strokeWidth={0}
                        />
                      ))}
                    </span>
                  </Link>
                  {r.comment && <p className="mt-2 text-[14px] leading-relaxed text-fg">{r.comment}</p>}
                  {r.reply && (
                    <p className="mt-2 rounded-[14px] bg-sunken px-3 py-2 text-[13px] text-fg-2">
                      <b className="font-medium text-ink">Resposta da loja:</b> {r.reply}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </PanelRow>
      </Group>

      {(isMerchant || isAdmin) && (
        <Group title="Negócios">
          {isMerchant && <LinkRow href="/painel" icon={<Store />} title="Minha loja" hint="Vitrine, cupons, destaques e resultados" />}
          {isAdmin && <LinkRow href="/admin" icon={<Shield />} title="Painel admin" hint="Caixa, lojas, planos e destaques" />}
        </Group>
      )}

      <Group title="App">
        <LinkRow href="/baixar" icon={<Smartphone />} title="Baixe o app" hint="Instale no celular ou no computador" />
      </Group>

      <Group title="Sessão">
        <form action={logout}>
          <button type="submit" className={rowBase}>
            <RowIcon tone="coral">
              <LogOut />
            </RowIcon>
            <RowText title="Sair da conta" hint={user.email} danger />
          </button>
        </form>
      </Group>

      <p className="mt-8 text-center text-[12px] text-fg-3">RinoShop · o comércio de Rinópolis num só lugar</p>
    </div>
  );
}
