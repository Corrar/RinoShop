import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "coral" | "danger" | "outline" | "ink";
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none " +
  "transition-[transform,background-color,color,opacity,box-shadow,filter] duration-150 " +
  "active:scale-[.98] disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-coral text-white hover:brightness-95",
  secondary: "bg-sunken text-ink hover:bg-raised",
  ghost: "text-fg-2 hover:text-fg hover:bg-hover",
  coral: "bg-coral text-white hover:brightness-95",
  danger: "bg-danger/10 text-danger-deep hover:bg-danger/15",
  outline: "bg-card text-ink shadow-float hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
  ink: "bg-ink text-on-ink hover:bg-ink/90",
};

const sizes: Record<ButtonSize, string> = {
  xs: "h-7 px-3 text-[12.5px] font-semibold",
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
