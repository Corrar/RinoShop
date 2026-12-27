import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Empty, inkButton, PageHead } from "@/components/motoboy/ui";

/** Combinado ou vaga que não existe para esta pessoa: fica no app, sem a moldura do site */
export default function RiderJobMissing() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PageHead title="Trabalhos" />
      <Empty icon={<CalendarDays />} title="Não achamos este trabalho. A vaga pode ter saído do ar.">
        <Link href="/motoboy/trabalhos" className={inkButton}>
          Ver meus trabalhos
        </Link>
      </Empty>
    </div>
  );
}
