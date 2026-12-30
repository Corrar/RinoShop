import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/misc";

/** O alto das telas de uma peça (nova, editar, várias fotos): "‹ Peças" e o título */
export const PieceHead = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
    <Link href="/painel/produtos" className="-my-3 inline-flex min-h-11 items-center gap-1 justify-self-start pr-3 text-[13.5px] font-medium text-fg-2 hover:text-ink">
      <ChevronLeft className="size-4" /> Peças
    </Link>
    <PageHeader title={title} />
    {children}
  </div>
);
