"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { applyItemFix, keepItem } from "@/app/painel/produtos/check-actions";
import { ItemArt } from "@/components/site/item-art";
import { answeredLook } from "@/lib/item-check/live";
import type { ItemCheckView } from "@/lib/item-check/server";
import { completeFix, type ItemAnswers } from "@/lib/item-check/types";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { SURFACE } from "../surface";
import { Asks } from "./asks";
import { BeforeAfter } from "./look";
import { toast } from "@/components/ui/toast";

/** Um item a conferir: o motivo, como é e como fica, o que falta responder e os dois caminhos */
export function CheckCard({ item, emoji, answers, onAnswers, onDone, onStale }: { item: ItemCheckView; emoji: string; answers: ItemAnswers; onAnswers: (a: ItemAnswers) => void; onDone: (how: "fixed" | "kept") => void; /** o item mudou em outra tela */ onStale: () => void }) {
  const { verdict } = item;
  const uid = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"fix" | "keep" | null>(null);
  const field = (key: string) => `${uid}${key}`;

  const fail = (found: Record<string, string>) => {
    setErrors(found);
    const first = verdict.asks.find((a) => found[a.key]);
    if (first) document.getElementById(field(first.key))?.focus();
  };
  async function run(how: "fix" | "keep") {
    if (busy) return;
    if (how === "fix") {
      if (verdict.care) return;
      const ready = completeFix(verdict.fix, verdict.asks, answers);
      if (!ready.ok) return fail(ready.errors);
    }
    setBusy(how);
    try {
      const r = how === "fix" ? await applyItemFix(item.id, item.digest, answers) : await keepItem(item.id, item.digest);
      if (r.ok) return onDone(how === "fix" ? "fixed" : "kept");
      if (r.errors) fail(r.errors);
      else {
        toast.error(r.message);
        onStale();
      }
    } catch (e) {
      reportActionFailure(e);
    }
    setBusy(null);
  }

  return (
    <li className={cn(SURFACE, "p-4 sm:p-6")}>
      <form
        noValidate
        aria-labelledby={field("nome")}
        className="grid grid-cols-[minmax(0,1fr)] gap-3.5 sm:gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run("fix");
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
          <div className="flex items-center gap-3">
            <ItemArt name={item.name} imageUrl={item.imageUrl} emoji={emoji} rounded="rounded-[14px]" className="size-12" />
            <h2 id={field("nome")} className="min-w-0 flex-1 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">
              {item.name}
            </h2>
            <Link href={`/painel/produtos/${item.id}`} aria-label={`Abrir o cadastro de ${item.name}`} title="Abrir o cadastro" className="-mr-1.5 grid size-11 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-hover hover:text-ink">
              <Pencil className="size-[18px]" />
            </Link>
          </div>
          <p className="text-pretty text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{verdict.reason}</p>
        </div>

        <BeforeAfter before={item.before} after={answeredLook(item.after, verdict, answers)} />
        {verdict.care && (
          <p className="rounded-[18px] bg-amber-soft p-3.5 text-pretty text-[13.5px] leading-snug text-ink">
            {verdict.care} Confira os preços no cadastro antes de ligar.
          </p>
        )}
        {item.loses && <p className="text-pretty text-[13.5px] leading-snug text-fg-2">{item.loses}</p>}

        {verdict.asks.length > 0 && (
          <div className="grid max-w-[520px] grid-cols-[minmax(0,1fr)] gap-3.5">
            <Asks
              verdict={verdict}
              answers={answers}
              errors={errors}
              idOf={field}
              onChange={(key, v) => {
                onAnswers({ ...answers, [key]: v });
                if (errors[key]) setErrors((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)));
              }}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {verdict.care ? (
            <Link href={`/painel/produtos/${item.id}`} className={cn(dark, "min-w-[136px] flex-1 sm:flex-none")}>
              Abrir o item
            </Link>
          ) : (
            <button type="submit" disabled={busy != null} className={cn(dark, "min-w-[136px] flex-1 sm:flex-none")}>
              {busy === "fix" && <Loader2 className="animate-spin" />} {busy === "fix" ? "Arrumando" : "Arrumar"}
            </button>
          )}
          <button type="button" onClick={() => void run("keep")} disabled={busy != null} className="inline-flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-2 text-[15px] font-semibold text-fg-2 transition-colors hover:text-ink disabled:opacity-35 sm:flex-none sm:px-4">
            {busy === "keep" && <Loader2 className="size-[18px] animate-spin" />} Está certo assim
          </button>
        </div>
      </form>
    </li>
  );
}
