import type { Metadata } from "next";
import Link from "next/link";
import { Plus, UsersRound } from "lucide-react";
import { CustomersList } from "@/components/painel/customers/customers-list";
import { Segmented, SURFACE } from "@/components/painel/surface";
import { cameOf, makesSweets } from "@/lib/client-card";
import { listCustomers } from "@/lib/clients/light";
import { requireCustomers } from "@/lib/clients/light-gate";
import { callLink } from "@/lib/clients/light-link";
import { dueFirst } from "@/lib/clients/light-rules";
import { cn } from "@/lib/utils";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await requireCustomers()).people.many });

const LIST = "/painel/clientes";

export default async function CustomersPage({ searchParams }: PageProps<"/painel/clientes">) {
  const { store, people, today, open } = await requireCustomers();
  const back = (await searchParams).filtro === "voltar";
  const all = await listCustomers(store.id);
  const due = dueFirst(all);
  const rows = back ? due : all;
  const orders = makesSweets(store);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[38px] sm:leading-[1.05]">{people.many}</h1>
        {open && (
          <Link href={`${LIST}/novo`} aria-label={`Novo ${people.one.toLowerCase()}`} className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-transform active:scale-95">
            <Plus className="size-5" aria-hidden />
          </Link>
        )}
      </header>
      {/* ninguém para chamar: a aba não aparece */}
      {(due.length > 0 || back) && (
        <Segmented
          label={`Filtrar ${people.many.toLowerCase()}`}
          fill
          items={[
            { label: "Todos", href: LIST, active: !back },
            { label: "Para voltar", href: `${LIST}?filtro=voltar`, active: back, count: due.length },
          ]}
        />
      )}
      {rows.length ? (
        // a chave limpa a busca ao trocar de aba
        <CustomersList key={back ? "voltar" : "todos"} rows={rows} call={back ? { link: callLink(store, orders), orders } : null} one={people.one.toLowerCase()} came={cameOf(store)} today={today} />
      ) : back ? (
        <Empty title="Ninguém para chamar agora" text="Marque quando a pessoa volta. No dia, ela aparece aqui." />
      ) : (
        <Empty title="Sua lista começa aqui" text="Quem pedir pelo app entra sozinho." />
      )}
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <section className={cn(SURFACE, "grid justify-items-center gap-1 px-6 py-12 text-center")}>
      <span className="mb-3 grid size-14 place-items-center rounded-full bg-sunken text-ink">
        <UsersRound className="size-6" strokeWidth={1.8} aria-hidden />
      </span>
      <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      <p className="max-w-[320px] text-[14.5px] leading-snug text-fg-2">{text}</p>
    </section>
  );
}
