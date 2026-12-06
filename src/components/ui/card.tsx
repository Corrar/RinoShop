import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Superfície padrão (card escuro com hairline) */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-3xl border-[.5px] border-line-2 bg-card shadow-mat", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex items-start justify-between gap-4 p-5 pb-0 sm:p-6 sm:pb-0", className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
  return <h3 className={cn("font-display text-lg font-semibold tracking-tight", className)} {...props} />;
}

export function CardBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("p-5 sm:p-6", className)} {...props} />;
}

/** Área rebaixada dentro de um card */
export function Sunken({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-2xl bg-sunken", className)} {...props} />;
}
