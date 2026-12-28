"use client";

import { useState, useTransition } from "react";
import { Loader2, Stethoscope } from "lucide-react";
import { checkWhatsApp, type CheckResult } from "@/app/painel/whatsapp/actions";
import { Button, buttonClass } from "@/components/ui/button";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

const TONE = { ok: "bg-mint", warn: "bg-amber", bad: "bg-danger" };

/** Diagnóstico: mostra onde está a trava (número, conta, portfólio ou app) segundo a Meta */
export function WhatsAppCheck() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<CheckResult | null>(null);
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p className="min-w-0 flex-1 basis-56 text-[14px] leading-snug text-fg-2">O robô não responde? Veja o que a Meta diz desta conta agora.</p>
        <Button
          type="button"
          variant="outline"
          size="md"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await runAction(checkWhatsApp);
              if (r) setResult(r);
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <Stethoscope />}
          {pending ? "Verificando…" : "Verificar com a Meta"}
        </Button>
      </div>
      <div role="status">
        {result && !result.ok && <p className="text-[14px] text-danger">{result.message}</p>}
        {result?.ok && (
          <div className="grid gap-3 rounded-[18px] bg-bg p-4">
            <div>
              <p className="text-[16px] font-semibold text-ink">{result.diagnosis.title}</p>
              <p className="mt-1 text-[14px] leading-snug text-fg-2">{result.diagnosis.next}</p>
              {result.diagnosis.link && (
                <a href={result.diagnosis.link.href} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md", "mt-3 w-full sm:w-auto")}>
                  {result.diagnosis.link.label}
                </a>
              )}
            </div>
            {result.diagnosis.lines.length > 0 && (
              <ul className="grid gap-2.5 border-t border-line pt-3">
                {result.diagnosis.lines.map((l) => (
                  <li key={l.label} className="grid gap-0.5 text-[14px] leading-snug">
                    <span className="flex items-center gap-2">
                      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE[l.tone])} />
                      <span className="min-w-0 flex-1 text-ink">{l.label}</span>
                      <span className="shrink-0 font-semibold text-ink">{l.state}</span>
                    </span>
                    {l.detail && <span className="pl-4 text-[13px] text-fg-2 [overflow-wrap:anywhere]">{l.detail}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
