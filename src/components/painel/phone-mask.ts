import { phoneDigits } from "@/lib/utils";

/** "(18) 99876-5432" enquanto a pessoa digita ou cola; o +55 dos contatos sai, senão virava o DDD e o fim do número sumia */
export function maskPhone(v: string) {
  const d = phoneDigits(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
