import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { dark } from "../pills";

/** O alto da lista de itens: o nome da área, o "⋯" (`children`) e "+ Novo". Nada mais antes do primeiro item */
export const CatalogHead = ({ title, children, add }: { title: string; children?: ReactNode; /** `name`: o nome inteiro para o leitor de tela ("Novo serviço"). null = loja vazia ou no limite do plano */ add?: { href: string; label: string; name?: string } | null }) => (
  <header className="flex items-center gap-2.5">
    <h1 className="min-w-0 flex-1 text-[26px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[38px] sm:leading-[1.05]">{title}</h1>
    {children}
    {add && (
      <Link href={add.href} aria-label={add.name} className={cn(dark, "max-sm:h-11 max-sm:px-4")}>
        <Plus aria-hidden /> {add.label}
      </Link>
    )}
  </header>
);
