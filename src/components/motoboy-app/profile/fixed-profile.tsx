import { Motorbike } from "lucide-react";
import { card } from "@/components/motoboy/ui";
import { list, Row } from "./rows";
import { WorkStores, type WorkStore } from "./stores";

/** Entregador fixo da loja, sem cadastro na rede. `invite`: a rede está ligada */
export function FixedProfile({ name, stores, now, invite }: { name: string; stores: WorkStore[]; now: string; invite: boolean }) {
  return (
    <>
      <section className={`${card} flex items-center gap-3`}>
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-sunken text-[22px] font-bold text-fg-2" aria-hidden>
          {name.trim()[0]?.toUpperCase() ?? "?"}
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">{name}</h2>
          {stores.length > 0 && <p className="mt-0.5 text-[13px] leading-snug text-fg-2">Entregador da equipe da loja</p>}
        </div>
      </section>
      <WorkStores stores={stores} now={now} />
      {invite && (
        <div className={list}>
          <Row href="/motoboys" icon={<Motorbike />} title="Conheça a rede de motoboys" hint="Lojas da região publicam vagas por dia. O cadastro passa por conferência." />
        </div>
      )}
    </>
  );
}
