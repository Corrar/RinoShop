"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { connectTestWhatsApp } from "@/app/painel/whatsapp/actions";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button } from "@/components/ui/button";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

/** Fase de teste: um toque liga o número de teste da Meta (as chaves ficam no servidor) */
export function WhatsAppTestConnect({ label = "Conectar número de teste" }: { label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="ink"
        size="lg"
        disabled={pending}
        className="w-full sm:w-auto"
        onClick={() =>
          start(async () => {
            const r = await runAction(connectTestWhatsApp);
            if (!r) return;
            setResult(r);
            if (r.ok) router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <WhatsAppIcon className="size-[18px]" />}
        {pending ? "Conectando…" : label}
      </Button>
      <p role="status" className={cn("min-h-5 text-[13.5px]", result?.ok ? "text-mint" : "text-danger")}>
        {result?.message ?? ""}
      </p>
    </div>
  );
}
