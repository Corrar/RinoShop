import type { Metadata } from "next";
import { Back } from "@/components/painel/clients/back";
import { StartForm } from "@/components/painel/clients/start-form";
import { BigHeader } from "@/components/painel/surface";
import { councilParts } from "@/lib/clients/forms";
import { clientsDoor } from "@/lib/clients/gate";

export const metadata: Metadata = { title: "Pacientes" };

export default async function StartPage() {
  const { user, store, kit } = await clientsDoor();
  const accepted = store.clientsTermsAt !== null;
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-5">
      {accepted && <Back href="/painel/pacientes" label={kit.people.many} />}
      <BigHeader eyebrow={kit.people.many} title={accepted ? "Nome e CRN" : "Vamos começar"} description={accepted ? "Saem no relatório do paciente." : "Seu nome e CRN saem no relatório do paciente."} />
      <StartForm proName={store.proName ?? user.name} {...councilParts(store.councilId)} accepted={accepted} />
    </div>
  );
}
