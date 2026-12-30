import { ChevronLeft } from "lucide-react";
import { BackLink } from "@/components/ui/back-link";

export const Back = ({ href, label }: { href: string; label: string }) => (
  <BackLink href={href} exact className="-ml-2 -mb-2 inline-flex min-h-11 items-center gap-1 justify-self-start rounded-full pl-1 pr-3 text-[14.5px] font-medium text-fg-2 hover:text-ink">
    <ChevronLeft className="size-5" aria-hidden />
    {label}
  </BackLink>
);
