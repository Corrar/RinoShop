"use client";

import { useTransition, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { runAction } from "@/lib/safe-action";

/** Botão de assinar um plano: escuro no cartão claro, branco no cartão escuro */
export function SubscribeButton({
  action,
  onDark,
  children,
}: {
  action: () => Promise<unknown>;
  onDark?: boolean;
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(async () => void (await runAction(action)))}
      className={cn(
        "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-[transform,opacity] active:scale-[.98] disabled:opacity-60",
        onDark ? "bg-white text-ink" : "bg-ink text-on-ink",
      )}
    >
      {pending ? <Loader2 className="size-[18px] animate-spin" /> : children}
    </button>
  );
}
