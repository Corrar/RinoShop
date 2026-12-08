"use client";

import { useEffect, useState } from "react";
import { RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Tentar de novo" + recarrega sozinho quando a conexão volta */
export function RetryButton() {
  const [trying, setTrying] = useState(false);

  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        setTrying(true);
        window.location.reload();
      }}
      className="press mt-6 inline-flex h-12 items-center gap-2 rounded-[8px] bg-coral px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#d01a27]"
    >
      <RotateCw className={cn("size-[18px]", trying && "animate-spin")} strokeWidth={2.2} />
      Tentar de novo
    </button>
  );
}
