"use client";

import { ErrorState } from "@/components/brand/error-state";

export default function PainelError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} homeHref="/painel" homeLabel="Voltar ao painel" />;
}
