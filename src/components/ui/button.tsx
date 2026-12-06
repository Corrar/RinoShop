import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "coral" | "danger" | "outline";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap select-none " +
  "transition-[transform,background-color,color,opacity,box-shadow] duration-200 ease-spring " +
  "hover:-translate-y-px active:scale-[.97] disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-fg text-ink shadow-key hover:bg-white",
  secondary: "bg-sunken text-fg shadow-hi hover:bg-raised",
  ghost: "text-fg-2 hover:text-fg hover:bg-hover",
  coral: "bg-coral text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_12px_24px_-12px_rgb(238_86_65/.8)] hover:brightness-110",
  danger: "bg-danger/15 text-danger hover:bg-danger/25",
  outline: "border-[.5px] border-line-2 text-fg hover:bg-hover",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-[13px]",
  md: "h-10 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
  icon: "h-10 w-10 p-0",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; className?: string; children?: ReactNode };

export function Button({ variant, size, className, ...props }: Common & ComponentProps<"button">) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: Common & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
