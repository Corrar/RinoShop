"use client";

import { ErrorState } from "@/components/brand/error-state";

export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} homeHref="/admin" homeLabel="Voltar ao admin" />;
}
