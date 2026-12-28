"use client";

import { ErrorState } from "@/components/brand/error-state";

export default function RiderError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} homeHref="/motoboy/entregas" homeLabel="Voltar às entregas" />;
}
