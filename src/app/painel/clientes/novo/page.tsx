import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Back } from "@/components/painel/clients/back";
import { NewCustomer } from "@/components/painel/customers/new-customer";
import { termsOk } from "@/lib/clients/light";
import { requireCustomers } from "@/lib/clients/light-gate";
import { phoneDigits } from "@/lib/utils";

export const generateMetadata = async (): Promise<Metadata> => ({ title: `Novo ${(await requireCustomers()).people.one.toLowerCase()}` });

export default async function NewCustomerPage() {
  const { store, people, open } = await requireCustomers();
  if (!open) redirect("/painel/clientes");
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <Back href="/painel/clientes" label={people.many} />
      <h1 className="text-[26px] font-bold tracking-[-0.03em] text-ink">Novo {people.one.toLowerCase()}</h1>
      <NewCustomer one={people.one.toLowerCase()} ask={!(await termsOk(store.id))} ddd={phoneDigits(store.whatsapp).slice(0, 2) || undefined} />
    </div>
  );
}
