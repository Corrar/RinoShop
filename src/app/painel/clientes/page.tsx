import type { Metadata } from "next";
import { Plus, UsersRound } from "lucide-react";
import { CustomersList } from "@/components/painel/customers/customers-list";
import { BigHeader, Segmented, SURFACE } from "@/components/painel/surface";
import { ButtonLink } from "@/components/ui/button";
import { makesSweets } from "@/lib/client-card";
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
      <BigHeader eyebrow={orders ? "Encomendas" : "Atendimentos"} title={people.many}>
        {open && (
          <ButtonLink href={`${LIST}/novo`} variant="ink" size="lg" className="w-full sm:w-auto">
            <Plus className="size-[18px]" aria-hidden />
            Novo {people.one.toLowerCase()}
          </ButtonLink>
        )}
      </BigHeader>
      {all.length > 0 && (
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
        <CustomersList key={back ? "voltar" : "todos"} rows={rows} call={back ? { link: callLink(store, orders), orders } : null} one={people.one.toLowerCase()} today={today} />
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
