import { ArrowLeft } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";

/** Voltar no alto das telas de dentro */
export function Back({ href, label = "Motoboys" }: { href: string; label?: string }) {
  return (
    <BackLink href={href} className="-mb-2 inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[14px] font-semibold text-ink print:hidden">
      <ArrowLeft className="size-4" /> {label}
    </BackLink>
  );
}
