"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { showContract } from "@/app/admin/motoboys/actions";
import { ContractView } from "@/components/motoboy/contract-view";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { reportActionFailure } from "@/lib/safe-action";

/** Contrato na tela do admin: só com caso aberto, e cada abertura fica registrada. Só leitura */
export function ContractButton({ dealId }: { dealId: string }) {
  const [doc, setDoc] = useState<{ number: number; text: string; code: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const show = () =>
    doc
      ? setOpen(true)
      : start(async () => {
          try {
            const r = await showContract(dealId);
            if (!r.ok) return void toast.error(r.message);
            setDoc(r);
            setOpen(true);
          } catch (e) {
            reportActionFailure(e);
          }
        });
  return (
    <>
      <Button type="button" variant="secondary" className="!h-11 shrink-0 !px-4" onClick={show} disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Ver contrato
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} size="lg" labelledBy={`contrato-${dealId}`}>
        <SheetHeader title={`Contrato nº ${doc?.number ?? ""}`} titleId={`contrato-${dealId}`} onClose={() => setOpen(false)} />
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          {/* o modelo que ainda é minuta diz isso na segunda linha do texto */}
          {doc && <ContractView bare text={doc.text} code={doc.code || null} draft={/^Modelo minuta/m.test(doc.text)} />}
        </div>
      </Sheet>
    </>
  );
}
