"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { reportJobAction } from "@/app/(site)/motoboys/actions";
import { ReportSheet } from "./deal-actions";
import { textButton } from "./ui";

/** Vaga estranha: conta para o Vitraa sem sair da página */
export function ReportJob({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${textButton} justify-self-center text-fg-2!`}>
        <Flag className="size-3.5" aria-hidden /> Denunciar esta vaga
      </button>
      <ReportSheet open={open} onClose={() => setOpen(false)} send={(reason, details) => reportJobAction(code, reason, details)} />
    </>
  );
}
