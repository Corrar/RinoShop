"use client";

import { usePathname } from "next/navigation";

/** Esconde o conteúdo nas rotas indicadas (e nas sub-rotas delas). */
export function HideOn({ paths, children }: { paths: string[]; children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const hidden = paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return hidden ? null : <>{children}</>;
}
