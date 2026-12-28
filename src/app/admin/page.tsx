import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Plus } from "lucide-react";
import { Mascot } from "@/components/brand/mascot";
import { MoneyCard } from "@/components/admin/home/money-card";
import { MovementCard } from "@/components/admin/home/movement-card";
import { StoresCard } from "@/components/admin/home/stores-card";
import { TodoCard } from "@/components/admin/home/todo-card";
import { greeting, homePeriod, todoItems, weekMood } from "@/lib/admin-home";
import { getAdminHome } from "@/lib/queries/admin-home";
import { requireAdmin } from "@/lib/auth";

// página do mesmo segmento do layout: o template do admin não se aplica a ela
export const metadata: Metadata = { title: { absolute: "Início · Admin Vitraa" } };

/**
 * Início do admin: o que resolver agora, o movimento do app, as lojas e, por último, o dinheiro.
 * Frases e contas em src/lib/admin-home.ts.
 */
export default async function AdminHomePage({ searchParams }: PageProps<"/admin">) {
  // antes das consultas: o layout não roda de novo na navegação de cliente
  const user = await requireAdmin();
  const params = await searchParams;
  const now = new Date();
  const home = await getAdminHome(homePeriod(params.periodo), now);
  const mood = weekMood(home.movement);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
      <header className="flex items-center gap-3 pl-1">
        <Mascot className="w-9 shrink-0 lg:w-11" sizes="44px" priority />
        <div className="min-w-0 flex-1">
          <h1 className="text-[23px] font-bold leading-[1.1] tracking-[-0.03em] text-ink [overflow-wrap:anywhere] max-[359px]:text-[20px] lg:text-[28px]">
            {greeting(now)}, {user.name.split(" ")[0]}
          </h1>
          {mood && <p className="mt-0.5 text-[14px] leading-snug text-fg-2">{mood}</p>}
        </div>
        <Link
          href="/admin/lojas/nova"
          aria-label="Cadastrar loja"
          className="glass glass-flat inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full pl-3.5 pr-4 text-[14px] font-semibold text-ink transition-transform active:scale-95 max-[389px]:w-11 max-[389px]:px-0"
        >
          <Plus className="size-[18px]" strokeWidth={2.2} aria-hidden />
          <span className="max-[389px]:hidden">Loja</span>
        </Link>
      </header>

      {/* duas pilhas no computador; a ordem do HTML é a do celular */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:gap-5">
          <Rise d={0}>
            <TodoCard items={todoItems(home.todo)} />
          </Rise>
          <Rise d={1}>
            <MovementCard movement={home.movement} period={home.period} />
          </Rise>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:gap-5">
          <Rise d={2}>
            <StoresCard stores={home.stores} />
          </Rise>
          <Rise d={3}>
            <MoneyCard money={home.money} />
          </Rise>
        </div>
      </div>
    </div>
  );
}

const Rise = ({ d, children }: { d: number; children: ReactNode }) => (
  <div className="rise min-w-0" style={{ "--d": d } as CSSProperties}>
    {children}
  </div>
);
