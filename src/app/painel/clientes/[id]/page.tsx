import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Back } from "@/components/painel/clients/back";
import { CustomerSheet } from "@/components/painel/customers/customer-sheet";
import { cameOf, makesSweets } from "@/lib/client-card";
import { getCustomer, termsOk } from "@/lib/clients/light";
import { requireCustomers } from "@/lib/clients/light-gate";
import { callLink } from "@/lib/clients/light-link";
import { callMessage } from "@/lib/clients/light-rules";
import { orderIdSchema } from "@/lib/order-id";

// sem o nome da pessoa: o título fica no histórico do navegador
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await requireCustomers()).people.one });

export default async function CustomerPage({ params }: PageProps<"/painel/clientes/[id]">) {
  const { store, card, people, today, open } = await requireCustomers();
  const id = orderIdSchema.safeParse((await params).id).data;
  const person = id ? await getCustomer(store.id, id, card.services) : null;
  if (!person) notFound();
  const orders = makesSweets(store);
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      <Back href="/painel/clientes" label={people.many} />
      <CustomerSheet person={person} one={people.one.toLowerCase()} fields={card.fields} note={card.note} came={cameOf(store)} open={open} ask={!(await termsOk(store.id))} message={person.due ? callMessage(person, callLink(store, orders), orders) : undefined} today={today} />
    </div>
  );
}
