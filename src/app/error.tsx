"use client";

import { ErrorState } from "@/components/brand/error-state";

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <ErrorState error={error} retry={retry} />
    </div>
  );
}
