import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Download, IdCard, Plus, UsersRound } from "lucide-react";
import { Back } from "@/components/painel/clients/back";
import { CallAll } from "@/components/painel/clients/call-queue";
import { ClientsList } from "@/components/painel/clients/clients-list";
import { BigHeader, Segmented, SURFACE } from "@/components/painel/surface";
import { ButtonLink } from "@/components/ui/button";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { requireClients } from "@/lib/clients/gate";
import { callQueue, toReturn } from "@/lib/clients/queue";
import { listClients } from "@/lib/clients/server";
import { slotDay } from "@/lib/preferred-slot";
import { siteUrl } from "@/lib/site";
import { publicStoreHref } from "@/lib/store-live";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pacientes" };

const LIST = "/painel/pacientes";
const foot = "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-[14px] font-medium text-fg-2 hover:bg-hover hover:text-ink [&_svg]:size-4";

export default async function ClientsPage({ searchParams }: PageProps<"/painel/pacientes">) {
  const { store, kit } = await requireClients();
  const { filtro } = await searchParams;
  const now = new Date();
  const today = slotDay(now, 0, storeZone(store.state));
  const archived = filtro === "arquivados";
  const back = filtro === "voltar";
  const [active, returning, old] = await Promise.all([listClients(store.id), toReturn(store.id, today, now), listClients(store.id, { archived: true })]);

  if (archived)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Back href={LIST} label={kit.people.many} />
        <h1 className="text-[26px] font-bold tracking-[-0.03em] text-ink">Arquivados</h1>
        {old.length ? <ClientsList rows={old} due={[]} today={today} /> : <Empty title="Nada no arquivo" text="As fichas que você arquivar ficam aqui." />}
      </div>
    );

  // em "Todos", quem está com o acompanhamento acabando também mostra
  const plans = new Map(returning.map((r) => [r.id, r.plan]));
  const rows = back ? returning : active.map((r) => ({ ...r, plan: plans.get(r.id) }));
  const people = back ? await callQueue(store.id, returning) : [];
  // o link só vai na mensagem se por ele der para marcar
  const shop = timeBookingOn(parseBooking(store.booking), store.openingHours) ? publicStoreHref(store) : null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <BigHeader eyebrow="Atendimentos" title={kit.people.many}>
        <ButtonLink href={`${LIST}/novo`} variant="ink" size="lg" className="w-full sm:w-auto">
          <Plus className="size-[18px]" aria-hidden />
          Novo {kit.people.one.toLowerCase()}
        </ButtonLink>
      </BigHeader>

      {active.length > 0 && (
        <Segmented
          label="Filtrar pacientes"
          fill
          items={[
            { label: "Todos", href: LIST, active: !back },
            { label: "Para voltar", href: `${LIST}?filtro=voltar`, active: back, count: returning.length },
          ]}
        />
      )}
      {/* fica com a fila vazia: a folha aberta não some no meio do caminho */}
      {back && <CallAll people={people} link={shop && siteUrl() + shop} today={today} />}
      {rows.length ? (
        // a chave limpa a busca ao trocar de aba
        <ClientsList key={back ? "voltar" : "todos"} rows={rows} due={returning.map((r) => r.id)} today={today} />
      ) : back ? (
        <Empty title="Ninguém para chamar agora" text="Quem já está na hora de voltar aparece aqui." />
      ) : (
        <Empty title="Sua primeira ficha" text="Só o nome já basta para começar." />
      )}

      <nav aria-label="Mais opções" className="flex flex-wrap justify-center gap-x-1">
        {old.length > 0 && (
          <Link href={`${LIST}?filtro=arquivados`} className={foot}>
            <Archive aria-hidden />
            Arquivados ({old.length})
          </Link>
        )}
        {active.length + old.length > 0 && (
          <a href={`${LIST}/baixar`} download className={foot}>
            <Download aria-hidden />
            Baixar todas as fichas
          </a>
        )}
        <Link href={`${LIST}/comecar`} className={foot}>
          <IdCard aria-hidden />
          Nome e CRN
        </Link>
      </nav>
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
