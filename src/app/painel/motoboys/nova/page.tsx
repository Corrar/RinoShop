import type { Metadata } from "next";
import Link from "next/link";
import { Bike } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { lastJobForm, storeEntry, storeRiders } from "@/lib/courier/queries-store";
import { isDayKey } from "@/lib/courier/rules";
import { localDayKey } from "@/lib/dates";
import { storeZone } from "@/lib/store-zone";
import { Back } from "@/components/painel/courier/back";
import { JobForm } from "@/components/painel/courier/job-form";
import { Empty, pillInk } from "@/components/painel/courier/ui";
import { BigHeader } from "@/components/painel/surface";

export const metadata: Metadata = { title: "Chamar motoboy" };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** ?para=<motoboy>: convite direto. ?agora=1&dia=&de=&ate=: dia que ficou sem motoboy, já preenchido */
export default async function NovaVagaPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { store } = await requireMerchant();
  const sp = await props.searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const now = new Date();
  const tz = storeZone(store.state);
  const entry = await storeEntry(store.id, now);
  const page = "mx-auto grid w-full max-w-[640px] grid-cols-[minmax(0,1fr)] gap-5";
  if (!entry.canHire)
    return (
      <div className={page}>
        <Back href="/painel/motoboys" />
        <Empty icon={<Bike />} title={entry.message ?? "Sua loja ainda não pode chamar motoboy."}>
          <Link href="/painel/motoboys" className={pillInk}>Voltar para Motoboys</Link>
        </Empty>
      </div>
    );
  const para = one("para");
  const [last, riders] = await Promise.all([lastJobForm(store.id), para ? storeRiders(store.id, now) : null]);
  const found = riders?.groups.flatMap((g) => g.riders).find((r) => r.id === para);
  if (para && !found)
    return (
      <div className={page}>
        <Back href="/painel/motoboys?aba=motoboys" />
        <Empty icon={<Bike />} title="Este motoboy não está disponível agora.">
          <Link href="/painel/motoboys?aba=motoboys" className={pillInk}>Ver a lista</Link>
        </Empty>
      </div>
    );
  const day = one("dia"), from = one("de"), to = one("ate");
  return (
    <div className={page}>
      <Back href={found ? `/painel/motoboys/${found.id}` : "/painel/motoboys"} label={found ? found.name : undefined} />
      <BigHeader eyebrow="Motoboys" title={found ? `Convidar ${found.name}` : "Chamar motoboy"} />
      <JobForm
        now={now.toISOString()}
        tz={tz}
        city={store.city}
        last={last.form}
        storeBike={last.storeBike}
        rider={found ? { id: found.id, name: found.name, hasBike: found.hasBike } : null}
        start={{
          urgent: !found && one("agora") === "1",
          day: day && isDayKey(day) && day >= localDayKey(now, tz) ? day : null,
          from: from && HHMM.test(from) ? from : null,
          to: to && HHMM.test(to) ? to : null,
        }}
      />
    </div>
  );
}
